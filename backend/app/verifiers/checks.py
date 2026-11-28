"""Pure verification logic for each verifier node. No I/O: reference data is passed in.

Each check receives only the minimum data it needs (data-minimization, spec §10.2):
- identity:   supplier credential + submitting NTN
- invoice:    confirmed invoice fields + FBR registry lookup
- buyer_ack:  signed buyer acknowledgment + buyer registry
- duplicate:  commitment, opaque pair key, amount, date (no names, no documents)
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import date

from app.crypto.eip712 import recover_buyer_ack_signer, recover_credential_signer
from app.domain.commitment import sha256_hex32
from app.domain.models import MatchOutcome, ResultCode
from app.domain.normalize import NormalizationError, normalize_fbr_number, normalize_ntn


@dataclass
class CheckResult:
    result: ResultCode
    reason_codes: list[str] = field(default_factory=list)
    details: dict = field(default_factory=dict)
    evidence: dict = field(default_factory=dict)

    @property
    def evidence_hash(self) -> str:
        return sha256_hex32(json.dumps(self.evidence, sort_keys=True, separators=(",", ":")).encode())


# ───────────────────────────── Identity ─────────────────────────────
def check_identity(payload: dict, trusted_issuers: set[str], revoked: set[str], now: int) -> CheckResult:
    cred = payload.get("credential") or {}
    sig = payload.get("credential_signature", "")
    evidence = {"credential_id": cred.get("credential_id"), "issuer_sig": sig[:20]}
    reasons: list[str] = []
    try:
        issuer = recover_credential_signer(cred, sig).lower()
    except Exception:
        return CheckResult(ResultCode.FAIL, ["CREDENTIAL_SIGNATURE_INVALID"], evidence=evidence)
    evidence["issuer"] = issuer
    if issuer not in trusted_issuers:
        reasons.append("ISSUER_NOT_TRUSTED")
    if cred.get("credential_id") in revoked:
        reasons.append("CREDENTIAL_REVOKED")
    if not (int(cred.get("issued_at", 0)) <= now < int(cred.get("expires_at", 0))):
        reasons.append("CREDENTIAL_EXPIRED")
    if cred.get("role") not in ("SUPPLIER", "SUPPLIER_BUYER"):
        reasons.append("CREDENTIAL_ROLE_NOT_SUPPLIER")
    try:
        if normalize_ntn(cred.get("subject_ntn", "")) != normalize_ntn(payload.get("supplier_ntn", "")):
            reasons.append("SUBJECT_NOT_BOUND_TO_INVOICE_SUPPLIER")
    except NormalizationError:
        reasons.append("SUBJECT_NTN_INVALID")
    if reasons:
        return CheckResult(ResultCode.FAIL, reasons, evidence=evidence)
    return CheckResult(
        ResultCode.PASS,
        ["BUSINESS_CREDENTIAL_VALID", "REPRESENTATIVE_AUTHORIZED"],
        details={"issuer": issuer, "legal_name": cred.get("legal_name")},
        evidence=evidence,
    )


# ───────────────────────────── Invoice ──────────────────────────────
def check_invoice(fields: dict, fbr_registry: dict[str, dict], require_fbr: bool = True) -> CheckResult:
    reasons: list[str] = []
    review: list[str] = []
    evidence = {k: fields.get(k) for k in ("supplier_ntn", "buyer_ntn", "invoice_number", "fbr_invoice_number",
                                           "invoice_date", "due_date", "currency", "subtotal_minor", "tax_minor",
                                           "total_minor")}

    required = ("supplier_ntn", "buyer_ntn", "invoice_number", "invoice_date", "due_date", "currency", "total_minor")
    missing = [k for k in required if fields.get(k) in (None, "")]
    if missing:
        return CheckResult(ResultCode.FAIL, [f"MISSING_FIELD:{m}" for m in missing], evidence=evidence)

    subtotal, tax, total = int(fields.get("subtotal_minor") or 0), int(fields.get("tax_minor") or 0), int(fields["total_minor"])
    if total <= 0:
        reasons.append("NON_POSITIVE_TOTAL")
    if subtotal and subtotal + tax != total:
        reasons.append("ARITHMETIC_MISMATCH")
    items = fields.get("line_items") or []
    if items and subtotal and sum(int(i["amount_minor"]) for i in items) != subtotal:
        reasons.append("LINE_ITEMS_DO_NOT_SUM_TO_SUBTOTAL")
    try:
        if date.fromisoformat(fields["due_date"]) < date.fromisoformat(fields["invoice_date"]):
            reasons.append("DUE_DATE_BEFORE_INVOICE_DATE")
    except ValueError:
        reasons.append("DATE_INVALID")
    if normalize_ntn(fields["supplier_ntn"]) == normalize_ntn(fields["buyer_ntn"]):
        reasons.append("SUPPLIER_EQUALS_BUYER")

    fbr_no = normalize_fbr_number(fields.get("fbr_invoice_number"))
    if not fbr_no:
        (reasons if require_fbr else review).append("FBR_INVOICE_NUMBER_MISSING")
    else:
        record = fbr_registry.get(fbr_no)
        evidence["fbr_record_found"] = record is not None
        if record is None:
            reasons.append("FBR_INVOICE_NOT_FOUND")
        else:
            if record.get("status") == "CANCELLED":
                reasons.append("FBR_INVOICE_CANCELLED")
            if normalize_ntn(record["seller_ntn"]) != normalize_ntn(fields["supplier_ntn"]):
                reasons.append("FBR_SELLER_MISMATCH")
            if normalize_ntn(record["buyer_ntn"]) != normalize_ntn(fields["buyer_ntn"]):
                reasons.append("FBR_BUYER_MISMATCH")
            if int(record["total_minor"]) != total:
                reasons.append("FBR_AMOUNT_MISMATCH")
            if record["invoice_date"] != fields["invoice_date"]:
                reasons.append("FBR_DATE_MISMATCH")

    if reasons:
        return CheckResult(ResultCode.FAIL, reasons, evidence=evidence)
    if review:
        return CheckResult(ResultCode.REVIEW, review, evidence=evidence)
    return CheckResult(
        ResultCode.PASS,
        ["INVOICE_FIELDS_COMPLETE", "ARITHMETIC_CONSISTENT", "FBR_RECORD_MATCHED"],
        evidence=evidence,
    )


# ──────────────────────────── Buyer ack ─────────────────────────────
def check_buyer_ack(payload: dict, buyer_registry: dict[str, str]) -> CheckResult:
    """buyer_registry: normalized buyer NTN -> address authorized to sign acknowledgments."""
    ack = payload.get("ack")
    evidence = {"commitment": payload.get("commitment"), "ack_present": ack is not None}
    if not ack:
        return CheckResult(ResultCode.REVIEW, ["BUYER_ACK_NOT_RECEIVED"], evidence=evidence)
    evidence.update({"decision": ack.get("decision"), "channel": ack.get("channel"), "ts": ack.get("timestamp")})
    try:
        signer = recover_buyer_ack_signer(ack, payload.get("ack_signature", "")).lower()
    except Exception:
        return CheckResult(ResultCode.FAIL, ["BUYER_ACK_SIGNATURE_INVALID"], evidence=evidence)
    reasons = []
    expected = buyer_registry.get(normalize_ntn(ack.get("buyer_ntn", "0000000")))
    if not expected or expected.lower() != signer:
        reasons.append("BUYER_ACK_SIGNER_NOT_AUTHORIZED")
    if ack.get("commitment") != payload.get("commitment"):
        reasons.append("BUYER_ACK_FOR_DIFFERENT_INVOICE")
    if int(ack.get("total_minor", -1)) != int(payload.get("total_minor", -2)):
        reasons.append("BUYER_ACK_AMOUNT_MISMATCH")
    if reasons:
        return CheckResult(ResultCode.FAIL, reasons, evidence=evidence)
    if ack.get("decision") == "DISPUTE":
        return CheckResult(ResultCode.FAIL, ["BUYER_DISPUTED_INVOICE"], evidence=evidence)
    if ack.get("decision") != "CONFIRM":
        return CheckResult(ResultCode.REVIEW, ["BUYER_ACK_UNKNOWN_DECISION"], evidence=evidence)
    return CheckResult(ResultCode.PASS, ["BUYER_ACKNOWLEDGMENT_CONFIRMED"], details={"channel": ack["channel"]},
                       evidence=evidence)


# ──────────────────────────── Duplicate ─────────────────────────────
def check_duplicate(payload: dict, index: list[dict], onchain_existing: str | None, date_window_days: int = 3) -> CheckResult:
    """index entries: {commitment, pair_key, total_minor, invoice_date, receivable_id}"""
    commitment = payload["commitment"]
    evidence = {"commitment": commitment, "pair_key": payload["pair_key"]}

    if onchain_existing:
        return CheckResult(ResultCode.FAIL, ["EXACT_RECEIVABLE_MATCH_ONCHAIN"],
                           details={"outcome": MatchOutcome.EXACT_MATCH, "existing_receivable_id": onchain_existing},
                           evidence=evidence)
    for e in index:
        if e["commitment"] == commitment:
            return CheckResult(ResultCode.FAIL, ["EXACT_RECEIVABLE_MATCH"],
                               details={"outcome": MatchOutcome.EXACT_MATCH,
                                        "existing_receivable_id": e.get("receivable_id")},
                               evidence=evidence)

    d0 = date.fromisoformat(payload["invoice_date"])
    near = [
        e for e in index
        if e["pair_key"] == payload["pair_key"]
        and abs(int(e["total_minor"]) - int(payload["total_minor"])) <= max(1, int(payload["total_minor"]) // 100)
        and abs((date.fromisoformat(e["invoice_date"]) - d0).days) <= date_window_days
    ]
    if near:
        return CheckResult(ResultCode.REVIEW, ["POSSIBLE_DUPLICATE_FOUND"],
                           details={"outcome": MatchOutcome.POSSIBLE_MATCH,
                                    "candidates": [e.get("receivable_id") for e in near]},
                           evidence=evidence)
    return CheckResult(ResultCode.PASS, ["NO_EXACT_RECEIVABLE_MATCH_FOUND"],
                       details={"outcome": MatchOutcome.NO_MATCH}, evidence=evidence)
