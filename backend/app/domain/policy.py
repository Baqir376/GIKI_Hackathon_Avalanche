"""Verification policy VF-BASE-1 (versioned, deterministic).

Rules:
1. Every required check (identity, invoice, buyer ack, duplicate) needs at least one attestation.
2. Every attestation must carry a valid EIP-712 signature from a verifier authorized for that
   exact check type (registry of verifier addresses), and be unexpired.
3. Attestations must all bind to the same receivable, commitment, value and policy version.
4. Any FAIL from an authorized verifier on a required check -> REJECTED.
   (A majority of PASSes never overrides a critical FAIL.)
5. Any REVIEW, or disagreement between two verifiers on the same check -> REVIEW_REQUIRED.
6. Missing check -> PENDING.
7. Otherwise VERIFIED. VERIFIED is not a credit decision; each bank still underwrites.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field

from app.crypto.eip712 import recover_attestation_signer
from app.domain.models import CaseStatus, CheckType, ResultCode

POLICY_ID = "VF-BASE-1"
REQUIRED = (CheckType.IDENTITY, CheckType.INVOICE, CheckType.BUYER_ACK, CheckType.DUPLICATE)


@dataclass
class PolicyDecision:
    status: CaseStatus
    reasons: list[str] = field(default_factory=list)
    accepted: dict[int, dict] = field(default_factory=dict)  # check_type -> attestation used on-chain
    rejected_attestations: list[dict] = field(default_factory=list)


def evaluate(attestations: list[dict], authorized: dict[str, int], now: int | None = None) -> PolicyDecision:
    """`authorized` maps lower-case verifier address -> the check type it may sign."""
    now = now or int(time.time())
    reasons: list[str] = []
    valid: dict[int, list[dict]] = {}
    bad: list[dict] = []

    subjects = {(a["receivable_id"], a["commitment"], int(a["verified_value"]), a["policy_version"]) for a in attestations}
    if len(subjects) > 1:
        return PolicyDecision(CaseStatus.REJECTED, ["ATTESTATION_SUBJECT_MISMATCH"])

    for a in attestations:
        ct = int(a["check_type"])
        try:
            signer = recover_attestation_signer(a, a["signature"]).lower()
        except Exception:  # malformed signature
            bad.append({**a, "_why": "BAD_SIGNATURE"})
            reasons.append(f"BAD_SIGNATURE:{CheckType(ct).name}")
            continue
        if authorized.get(signer) != ct:
            bad.append({**a, "_why": "UNAUTHORIZED_VERIFIER"})
            reasons.append(f"UNAUTHORIZED_VERIFIER:{CheckType(ct).name}")
            continue
        if signer != a["verifier_address"].lower():
            bad.append({**a, "_why": "SIGNER_MISMATCH"})
            reasons.append(f"SIGNER_MISMATCH:{CheckType(ct).name}")
            continue
        if not (int(a["issued_at"]) <= now < int(a["expires_at"])):
            bad.append({**a, "_why": "EXPIRED"})
            reasons.append(f"ATTESTATION_EXPIRED:{CheckType(ct).name}")
            continue
        valid.setdefault(ct, []).append(a)

    decision = PolicyDecision(CaseStatus.VERIFIED, reasons, {}, bad)

    for check in REQUIRED:
        results = valid.get(int(check), [])
        codes = {int(a["result"]) for a in results}
        if not results:
            decision.reasons.append(f"MISSING:{check.name}")
            decision.status = _worst(decision.status, CaseStatus.PENDING)
        elif ResultCode.FAIL in codes and ResultCode.PASS in codes:
            decision.reasons.append(f"VERIFIER_DISAGREEMENT:{check.name}")
            decision.status = _worst(decision.status, CaseStatus.REVIEW_REQUIRED)
        elif ResultCode.FAIL in codes:
            for a in results:
                decision.reasons.extend(f"{check.name}:{r}" for r in a.get("reason_codes", []))
            decision.status = _worst(decision.status, CaseStatus.REJECTED)
        elif ResultCode.REVIEW in codes:
            for a in results:
                decision.reasons.extend(f"{check.name}:{r}" for r in a.get("reason_codes", []))
            decision.status = _worst(decision.status, CaseStatus.REVIEW_REQUIRED)
        else:
            decision.accepted[int(check)] = results[0]

    if decision.status == CaseStatus.VERIFIED and bad:
        # A forged/unauthorized attestation was submitted alongside valid ones: escalate.
        decision.status = CaseStatus.REVIEW_REQUIRED
    return decision


_SEVERITY = {CaseStatus.VERIFIED: 0, CaseStatus.PENDING: 1, CaseStatus.REVIEW_REQUIRED: 2, CaseStatus.REJECTED: 3}


def _worst(a: CaseStatus, b: CaseStatus) -> CaseStatus:
    return a if _SEVERITY[a] >= _SEVERITY[b] else b
