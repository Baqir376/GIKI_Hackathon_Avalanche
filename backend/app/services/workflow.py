"""Invoice -> verification case -> signed attestations -> policy -> on-chain registration."""
from __future__ import annotations

import json
import secrets
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

import httpx
from eth_account.messages import encode_typed_data
from eth_utils import keccak

from app.chain.client import get_chain
from app.config import get_settings
from app.crypto.eip712 import ATTESTATION_TYPES, attestation_message, registry_domain, sign_buyer_ack
from app.domain.commitment import new_bytes32, pair_key, receivable_commitment
from app.domain.models import CaseStatus, CheckType, InvoiceFields, MatchOutcome
from app.domain.normalize import canonical_fields, normalize_ntn
from app.domain.policy import POLICY_ID, evaluate
from app.services import demo, whatsapp
from app.services.events import log_event
from app.store import get_store


class WorkflowError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ───────────────────────────── confirm ─────────────────────────────
def confirm_invoice(user: dict, invoice_id: str, fields: InvoiceFields) -> dict:
    store = get_store()
    inv = store.get("invoices", invoice_id)
    if not inv:
        raise WorkflowError("invoice not found", 404)
    if inv["org_id"] != user["org_id"]:
        raise WorkflowError("forbidden", 403)

    canonical = canonical_fields(
        supplier_ntn=fields.supplier_ntn, buyer_ntn=fields.buyer_ntn, invoice_number=fields.invoice_number,
        invoice_date=fields.invoice_date, currency=fields.currency, total_minor=fields.total_minor,
        fbr_invoice_number=fields.fbr_invoice_number,
    )
    commitment, scheme = receivable_commitment(canonical)
    normalized = fields.model_dump()
    normalized.update(invoice_date=canonical["invoice_date"], currency=canonical["currency"],
                      supplier_ntn=canonical["supplier_ntn"], buyer_ntn=canonical["buyer_ntn"])
    inv.update(status="CONFIRMED", confirmed_fields=normalized, canonical=canonical, commitment=commitment,
               commitment_scheme=scheme, confirmed_by=user["id"], confirmed_at=time.time())
    _record_human_corrections(inv, normalized)
    store.put("invoices", inv)

    # Shared-identity lookup first: same underlying receivable => link, never create a second one.
    existing = _existing_receivable(commitment)
    if existing:
        inv["status"] = "LINKED_TO_EXISTING"
        inv["receivable_id"] = existing
        store.put("invoices", inv)
        log_event("DUPLICATE_DETECTED", receivable_id=existing, actor=user["id"], org_id=user["org_id"],
                  data={"invoice_id": invoice_id, "scheme": scheme, "outcome": MatchOutcome.EXACT_MATCH})
        return {"outcome": MatchOutcome.EXACT_MATCH, "receivable_id": existing, "invoice": inv}

    case = {
        "id": f"case_{uuid.uuid4().hex[:12]}",
        "org_id": user["org_id"],
        "invoice_id": invoice_id,
        "receivable_id": new_bytes32(),
        "commitment": commitment,
        "commitment_scheme": scheme,
        "pair_key": pair_key(canonical["supplier_ntn"], canonical["buyer_ntn"]),
        "face_value": fields.total_minor,
        "verified_value": fields.total_minor,  # MVP simplification: verified value = face value once all checks pass
        "advance_rate_bps": get_settings().advance_rate_bps,
        "policy_id": POLICY_ID,
        "status": CaseStatus.PENDING,
        "stage": "AWAITING_BUYER_ACK",
        "ack_token": secrets.token_urlsafe(16),
        "reasons": [],
        "created_by": user["id"],
        "sandbox": bool(inv.get("sandbox")),  # Attack Mode cases never message a real phone
    }
    store.put("verification_cases", case)
    log_event("VERIFICATION_CASE_CREATED", case_id=case["id"], actor=user["id"], org_id=user["org_id"],
              data={"scheme": scheme})
    request_buyer_ack(case, normalized)
    return {"outcome": MatchOutcome.NO_MATCH, "case": case, "invoice": inv}


def _record_human_corrections(inv: dict, confirmed: dict) -> None:
    proposed = (inv.get("extraction") or {}).get("normalized") or {}
    corrections = {k: {"proposed": proposed.get(k), "confirmed": v} for k, v in confirmed.items()
                   if k in proposed and k != "line_items" and proposed.get(k) not in (None, v)}
    inv["human_corrections"] = corrections
    if inv.get("ai_run_id"):
        run = get_store().get("ai_runs", inv["ai_run_id"])
        if run:
            run["human_corrections"] = corrections
            get_store().put("ai_runs", run)


def _existing_receivable(commitment: str) -> str | None:
    local = get_store().find("receivables", commitment=commitment)
    if local:
        return local[0]["id"]
    chain = get_chain()
    if chain.enabled:
        try:
            return chain.receivable_by_commitment(commitment)
        except Exception:
            return None
    return None


# ───────────────────────────── buyer ack ───────────────────────────
def request_buyer_ack(case: dict, fields: dict) -> None:
    s = get_settings()
    link = f"{s.public_app_url}/ack/{case['ack_token']}"
    msg = {
        "case_id": case["id"], "token": case["ack_token"], "ack_url": link, "buyer_phone": s.buyer_demo_phone,
        "supplier_name": fields["supplier_name"], "invoice_number": fields["invoice_number"],
        "amount": f"PKR {fields['total_minor'] / 100:,.0f}", "due_date": fields["due_date"],
    }
    sent, detail = False, {}
    # Skip sandbox/attack cases and runs without a buyer phone; the in-app link always works as a fallback.
    if s.buyer_demo_phone and not case.get("sandbox"):
        if whatsapp.enabled():
            try:
                res = whatsapp.send_ack_request(s.buyer_demo_phone, token=case["ack_token"], supplier=msg["supplier_name"],
                                                invoice_no=msg["invoice_number"], amount=msg["amount"],
                                                due=msg["due_date"], link=link)
                sent, detail = res["ok"], {"mode": res["mode"], "error": res["error"]}
            except httpx.HTTPError as exc:
                detail = {"error": str(exc)[:200]}
        elif s.n8n_buyer_ack_webhook:
            try:
                r = httpx.post(s.n8n_buyer_ack_webhook, json=msg,
                               headers={"X-VerityFlow-Secret": s.n8n_shared_secret}, timeout=10)
                sent, detail = r.status_code < 300, {"mode": "n8n"}
            except httpx.HTTPError as exc:
                detail = {"mode": "n8n", "error": str(exc)[:200]}
    log_event("BUYER_ACK_REQUESTED", case_id=case["id"], org_id="org_buyer",
              data={"channel": "whatsapp" if sent else "in_app_link", "ack_url": link, **detail})


def buyer_respond(token: str, decision: str, channel: str) -> dict:
    store = get_store()
    case = next((c for c in store.find("verification_cases") if c.get("ack_token") == token), None)
    if not case:
        raise WorkflowError("unknown acknowledgment token", 404)
    if case.get("buyer_ack"):
        raise WorkflowError("already answered", 409)
    if decision not in ("CONFIRM", "DISPUTE"):
        raise WorkflowError("decision must be CONFIRM or DISPUTE")
    inv = store.get("invoices", case["invoice_id"])
    ack = {"commitment": case["commitment"], "buyer_ntn": normalize_ntn(inv["confirmed_fields"]["buyer_ntn"]),
           "total_minor": case["face_value"], "decision": decision, "channel": channel, "timestamp": int(time.time())}
    # MVP: custodial demo key held for the buyer. Production: buyer's own key / ERP / e-invoice confirmation.
    sig = sign_buyer_ack(ack, get_settings().buyer_custodial_private_key)
    case["buyer_ack"] = {"ack": ack, "signature": sig}
    case["stage"] = "VERIFYING"
    store.put("verification_cases", case)
    store.put("buyer_acks", {"id": f"ack_{case['id']}", "org_id": "org_buyer", "case_id": case["id"], **ack,
                             "signature": sig})
    log_event("BUYER_ACK_RECEIVED", case_id=case["id"], actor="buyer", org_id="org_buyer",
              data={"decision": decision, "channel": channel})
    return case


# ───────────────────────────── verification ─────────────────────────
def _payloads(case: dict, inv: dict) -> dict[int, dict]:
    f = inv["confirmed_fields"]
    cred = demo.supplier_credential() or {}
    ack = case.get("buyer_ack") or {}
    return {
        CheckType.IDENTITY: {"credential": cred.get("credential"), "credential_signature": cred.get("signature", ""),
                             "supplier_ntn": f["supplier_ntn"]},
        CheckType.INVOICE: {k: f.get(k) for k in ("supplier_ntn", "buyer_ntn", "invoice_number", "fbr_invoice_number",
                                                  "invoice_date", "due_date", "currency", "subtotal_minor",
                                                  "tax_minor", "total_minor", "line_items")},
        CheckType.BUYER_ACK: {"ack": ack.get("ack"), "ack_signature": ack.get("signature", ""),
                              "commitment": case["commitment"], "total_minor": case["face_value"]},
        CheckType.DUPLICATE: {"commitment": case["commitment"], "pair_key": case["pair_key"],
                              "total_minor": case["face_value"], "invoice_date": f["invoice_date"]},
    }


def _call_verifier(check: int, subject: dict, payload: dict) -> dict | None:
    url = get_settings().verifier_urls[check]
    try:
        r = httpx.post(f"{url}/check", json={"subject": subject, "payload": payload}, timeout=20)
        r.raise_for_status()
        return r.json()
    except httpx.HTTPError as exc:
        log_event("VERIFIER_UNAVAILABLE", data={"check": CheckType(check).name, "error": str(exc)[:200]})
        return None


def authorized_verifiers(addresses: list[str]) -> dict[str, int]:
    chain = get_chain()
    if chain.enabled:
        return chain.authorized_verifiers(addresses)  # the contract's registry is the source of truth
    path = get_settings().data_dir / "reference" / "verifiers.json"
    return {k.lower(): v for k, v in json.loads(path.read_text()).items()} if path.exists() else {}


def attestation_digest(a: dict) -> bytes:
    """Same value as VerityRegistry.attestationDigest(a)."""
    m = encode_typed_data(domain_data=registry_domain(), message_types=ATTESTATION_TYPES,
                          message_data=attestation_message(a))
    return keccak(b"\x19" + m.version + m.header + m.body)


def certificate_hash(attestations: list[dict]) -> str:
    """Same value the contract stores: keccak256(concat(attestation digests in submission order))."""
    return "0x" + keccak(b"".join(attestation_digest(a) for a in attestations)).hex()


def run_verification(case_id: str, extra_attestations: list[dict] | None = None) -> dict:
    store = get_store()
    case = store.get("verification_cases", case_id)
    if not case:
        raise WorkflowError("case not found", 404)
    inv = store.get("invoices", case["invoice_id"])
    subject = {"receivable_id": case["receivable_id"], "commitment": case["commitment"],
               "verified_value": case["verified_value"]}
    payloads = _payloads(case, inv)

    with ThreadPoolExecutor(max_workers=4) as pool:
        futures = {c: pool.submit(_call_verifier, int(c), subject, p) for c, p in payloads.items()}
        atts = [a for a in (f.result() for f in futures.values()) if a]
    atts += extra_attestations or []

    for a in atts:
        a["id"] = f"att_{uuid.uuid4().hex[:12]}"
        a["case_id"] = case_id
        a["org_id"] = "org_verifiers"
        store.put("attestations", a)
        log_event("ATTESTATION_SIGNED", case_id=case_id, actor=a["verifier_name"],
                  data={"check": CheckType(int(a["check_type"])).name, "result": int(a["result"]),
                        "reasons": a.get("reason_codes", []), "verifier": a["verifier_address"]})

    decision = evaluate(atts, authorized_verifiers([a["verifier_address"] for a in atts]))
    case["status"] = decision.status
    case["reasons"] = decision.reasons
    case["stage"] = "DECIDED"

    dup = next((a for a in atts if int(a["check_type"]) == CheckType.DUPLICATE), None)
    if dup and dup.get("details", {}).get("outcome") == MatchOutcome.EXACT_MATCH:
        case["status"] = CaseStatus.DUPLICATE
        case["existing_receivable_id"] = dup["details"].get("existing_receivable_id")

    log_event("POLICY_DECISION", case_id=case_id, data={"status": case["status"], "reasons": decision.reasons,
                                                         "policy": POLICY_ID})
    if case["status"] == CaseStatus.VERIFIED:
        ordered = [decision.accepted[int(c)] for c in sorted(decision.accepted)]
        case["certificate"] = {"policy": POLICY_ID, "attestation_ids": [a["id"] for a in ordered],
                               "certificate_hash": certificate_hash(ordered), "issued_at": int(time.time())}
        case["stage"] = "REGISTERING"
        store.put("verification_cases", case)
        _register(case, ordered, inv)
    else:
        store.put("verification_cases", case)
    return case


def _register(case: dict, ordered: list[dict], inv: dict) -> None:
    s = get_settings()
    store = get_store()
    chain = get_chain()
    params = {"receivable_id": case["receivable_id"], "commitment": case["commitment"], "currency": "PKR",
              "face_value": case["face_value"], "verified_value": case["verified_value"],
              "advance_rate_bps": case["advance_rate_bps"]}
    res = chain.register_receivable(params, ordered, [a["signature"] for a in ordered], s.registrar_private_key,
                                    force_onchain=False)
    case["registration_tx"] = res.to_dict()
    case["stage"] = "DECIDED"
    if not res.ok:
        if res.error_name == "DuplicateReceivable":
            case["status"] = CaseStatus.DUPLICATE
            case["existing_receivable_id"] = res.error_args.get("existingReceivableId")
        else:
            case["status"] = CaseStatus.REVIEW_REQUIRED
            case["reasons"].append(f"REGISTRATION_FAILED:{res.error_name}")
        store.put("verification_cases", case)
        log_event("REGISTRATION_REJECTED", case_id=case["id"], tx_hash=res.tx_hash,
                  data={"error": res.error_name, "message": res.message})
        return

    capacity = case["verified_value"] * case["advance_rate_bps"] // 10_000
    f = inv["confirmed_fields"]
    store.put("receivables", {
        "id": case["receivable_id"], "org_id": None, "commitment": case["commitment"], "case_id": case["id"],
        "invoice_id": inv["id"], "face_value": case["face_value"], "verified_value": case["verified_value"],
        "advance_rate_bps": case["advance_rate_bps"], "eligible_capacity": capacity,
        "certificate": case["certificate"], "tx_hash": res.tx_hash, "explorer_url": res.explorer_url,
        "block_number": res.block_number,
        # shared, non-confidential display labels (synthetic data); raw invoice stays private
        "label": f"{f['supplier_name']} → {f['buyer_name']}", "due_date": f["due_date"], "currency": "PKR",
    })
    case["status"] = CaseStatus.REGISTERED
    store.put("verification_cases", case)
    inv["receivable_id"] = case["receivable_id"]
    store.put("invoices", inv)
    log_event("RECEIVABLE_REGISTERED", receivable_id=case["receivable_id"], case_id=case["id"], tx_hash=res.tx_hash,
              data={"capacity": capacity})
    try:  # give the duplicate matcher the opaque features of the newly registered receivable
        httpx.post(f"{s.verifier_duplicate_url}/index", timeout=10, json={
            "commitment": case["commitment"], "pair_key": case["pair_key"], "total_minor": case["face_value"],
            "invoice_date": f["invoice_date"], "receivable_id": case["receivable_id"]})
    except httpx.HTTPError:
        log_event("DUPLICATE_INDEX_UPDATE_FAILED", receivable_id=case["receivable_id"])
