"""Verifier console (spec §15.4), network administration (§15.5) and simulated settlement (FR-FIN-08/09).

Everything here is read-mostly. The only write is `record_repayment`, which is signed by the authorized
settlement actor (the network admin key holds SETTLEMENT_ROLE on-chain) and is enforced by the contract.
"""
from __future__ import annotations

import time

import httpx
from eth_utils import keccak

from app.chain.client import get_chain
from app.config import get_settings
from app.crypto.eip712 import address_of
from app.domain.models import CheckType
from app.services import demo
from app.services.events import log_event
from app.store import get_store

CHECK_LABEL = {1: "Identity", 2: "Invoice + FBR", 3: "Buyer acknowledgment", 4: "Duplicate check"}
CHECK_EVIDENCE = {  # minimum evidence each node receives (spec §10.2)
    1: ["supplier credential", "issuer + revocation reference", "representative binding"],
    2: ["confirmed invoice fields", "FBR QR payload", "document commitment"],
    3: ["buyer acknowledgment (WhatsApp tap) signature", "invoice reference"],
    4: ["keyed receivable commitment (HMAC)", "normalization version"],
}
GOVERNANCE_EVENTS = {"InstitutionRegistered", "InstitutionRevoked", "PolicyUpdated", "ReceivableFrozen",
                     "ReceivableUnfrozen", "RepaymentRecorded", "FinancingReleased", "FREEZE_REQUESTED",
                     "UNFREEZE_REQUESTED", "REPAYMENT_OK", "REPAYMENT_REJECTED", "ACCESS_DENIED"}


class GovernanceError(Exception):
    def __init__(self, msg: str, status: int = 400):
        super().__init__(msg)
        self.status = status


def _verifier_health() -> dict[int, dict]:
    out = {}
    for ct, url in get_settings().verifier_urls.items():
        try:
            out[ct] = httpx.get(f"{url}/health", timeout=2).json()
        except httpx.HTTPError:
            out[ct] = {"ok": False}
    return out


def verifier_console() -> dict:
    store = get_store()
    health = _verifier_health()
    chain = get_chain()
    addrs = [h["address"] for h in health.values() if h.get("address")]
    try:
        authorized = chain.authorized_verifiers(addrs) if chain.enabled and addrs else {}
    except Exception:
        authorized = {}
    atts = store.find("attestations")
    nodes = []
    for ct in (1, 2, 3, 4):
        h = health.get(ct, {})
        addr = (h.get("address") or "").lower()
        mine = [a for a in atts if a.get("verifier_address", "").lower() == addr] if addr else []
        nodes.append({
            "check_type": ct, "label": CHECK_LABEL[ct], "online": bool(h.get("ok")), "address": h.get("address"),
            "key_id": (h.get("address") or "")[:10], "authorized_onchain": authorized.get(addr) == ct,
            "evidence": CHECK_EVIDENCE[ct], "signed": len(mine),
            "passed": sum(1 for a in mine if int(a.get("result", 0)) == 1),
            "failed": sum(1 for a in mine if int(a.get("result", 0)) != 1),
            "last_signed_at": max((a.get("issued_at", 0) for a in mine), default=None),
        })
    recent = sorted(atts, key=lambda a: a.get("issued_at", 0), reverse=True)[:14]
    cases = store.find("verification_cases")
    queue = lambda *st: [{"id": c["id"], "status": c["status"], "reasons": c.get("reasons", []),  # noqa: E731
                          "receivable_id": c.get("receivable_id"), "created_at": c.get("created_at")}
                         for c in cases if c.get("status") in st][-10:][::-1]
    return {
        "policy": "VF-BASE-1",
        "nodes": nodes,
        "recent": [{"id": a["id"], "case_id": a.get("case_id"), "check": CHECK_LABEL.get(int(a["check_type"]), "?"),
                    "check_type": int(a["check_type"]), "result": "PASS" if int(a.get("result", 0)) == 1 else "FAIL",
                    "reasons": a.get("reason_codes", []), "signature": a.get("signature"),
                    "verifier": a.get("verifier_address"), "issued_at": a.get("issued_at"),
                    "expires_at": a.get("expires_at"), "evidence_hash": a.get("evidence_hash")} for a in recent],
        "queues": {
            "review": queue("REVIEW_REQUIRED"),
            "rejected": queue("REJECTED"),
            "pending": queue("PENDING", "RUNNING", "AWAITING_BUYER"),
        },
    }


def _accounts() -> dict[str, str]:
    s = get_settings()
    acc: dict[str, str] = {}
    for label, pk in (("Network admin", s.admin_private_key), ("Registrar (backend relayer)", s.registrar_private_key)):
        if pk:
            acc[label] = address_of(pk)
    for org, addr in demo.bank_address_map_inv().items():
        acc[f"Bank {org[-1].upper()}"] = addr
    for ct, h in _verifier_health().items():
        if h.get("address"):
            acc[f"Verifier · {CHECK_LABEL[ct]}"] = h["address"]
    return acc


def network_overview() -> dict:
    s = get_settings()
    chain = get_chain()
    state: dict = {}
    if chain.enabled:
        try:
            state = chain.network_state(_accounts())
        except Exception as exc:  # RPC hiccup: degrade, never 500 the admin page
            state = {"error": str(exc)[:160]}
    events = [e for e in get_store().find("events") if e["type"] in GOVERNANCE_EVENTS][-40:][::-1]
    receivables = get_store().find("receivables")
    return {
        "contract": s.registry_address, "chain_id": s.chain_id, "explorer_tx_url": s.explorer_tx_url,
        "policy": {"id": "VF-BASE-1", "normalization": "n2", "advance_rate_bps": 8000, **{k: v for k, v in state.items() if k != "accounts"}},
        "accounts": state.get("accounts", []),
        "events": events,
        "receivables": len(receivables),
    }


def record_repayment(user: dict, receivable_id: str, bank_org: str, amount: int, reference: str) -> dict:
    """Simulated settlement (spec §8.7): the settlement actor records a principal repayment for one bank's claim.
    The contract checks role, replay, and that the amount doesn't exceed that bank's outstanding claim."""
    s = get_settings()
    chain = get_chain()
    if not chain.enabled:
        raise GovernanceError("chain not configured", 503)
    if not chain.supports_settlement():
        raise GovernanceError("the deployed contract predates settlement support; redeploy VerityRegistry v2", 409)
    banks = demo.bank_address_map_inv()
    if bank_org not in banks:
        raise GovernanceError("unknown bank", 404)
    if amount <= 0:
        raise GovernanceError("amount must be positive", 422)
    # settlement reference commitment: binds the off-chain evidence reference to this exact repayment
    ref = "0x" + keccak(text=f"{reference}|{receivable_id}|{bank_org}|{amount}|{time.time_ns()}").hex()
    tx = chain.record_repayment(receivable_id, banks[bank_org], amount, ref, s.admin_private_key)
    chain.invalidate(receivable_id)
    log_event(f"REPAYMENT_{'OK' if tx.ok else 'REJECTED'}", receivable_id=receivable_id, actor=user["id"], org_id=user["org_id"],
              tx_hash=tx.tx_hash, data={"bank": bank_org, "amount": amount, "reference": reference, "settlement_ref": ref,
                                        "error": tx.error_name, "message": tx.message, "simulated_settlement": True})
    return {**tx.to_dict(), "settlement_ref": ref}


def settlement_view(receivable_id: str) -> dict:
    chain = get_chain()
    banks = demo.bank_address_map_inv()
    return {
        "supported": chain.supports_settlement(),
        "repaid_total": chain.repaid_total(receivable_id),
        "outstanding": {org: chain.bank_allocated(receivable_id, addr) for org, addr in banks.items()},
        "history": [e for e in get_store().find("events", receivable_id=receivable_id)
                    if e["type"] in {"REPAYMENT_OK", "REPAYMENT_REJECTED", "RepaymentRecorded", "FinancingReleased"}][::-1],
    }


__all__ = ["CheckType", "GovernanceError", "network_overview", "record_repayment", "settlement_view", "verifier_console"]
