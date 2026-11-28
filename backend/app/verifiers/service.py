"""Verifier node: one FastAPI process per check type, each with its own signing key.

Run:  VERIFIER_TYPE=identity VERIFIER_PRIVATE_KEY=0x... uvicorn app.verifiers.service:app --port 8101
"""
from __future__ import annotations

import json
import threading
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from app.config import get_settings
from app.crypto.eip712 import address_of, policy_bytes32, sign_attestation
from app.domain.models import CheckType
from app.verifiers import checks

s = get_settings()
TYPE_BY_NAME = {"identity": CheckType.IDENTITY, "invoice": CheckType.INVOICE, "buyer_ack": CheckType.BUYER_ACK,
                "duplicate": CheckType.DUPLICATE}
NAMES = {CheckType.IDENTITY: "Identity Verifier", CheckType.INVOICE: "Invoice Integrity Verifier",
         CheckType.BUYER_ACK: "Buyer Evidence Verifier", CheckType.DUPLICATE: "Duplicate Matcher"}

class Subject(BaseModel):
    receivable_id: str
    commitment: str
    verified_value: int

class CheckRequest(BaseModel):
    subject: Subject
    payload: dict

class IndexEntry(BaseModel):
    commitment: str
    pair_key: str
    total_minor: int
    invoice_date: str
    receivable_id: str


def build_app(verifier_type: str | None, private_key: str | None) -> FastAPI:
    """One verifier node. Each node has its own check type and its own signing key."""
    check_type = TYPE_BY_NAME.get(verifier_type)
    app = FastAPI(title=f"VerityFlow verifier: {verifier_type or 'unconfigured'}")
    REF = s.data_dir / "reference"
    _index_lock = threading.Lock()


    def _ref(name: str, default):
        p = REF / name
        return json.loads(p.read_text()) if p.exists() else default


    def _index_path() -> Path:
        return s.data_dir / f"verifier_{verifier_type}_index.json"


    @app.get("/health")
    def health():
        return {"ok": check_type is not None, "type": verifier_type,
                "address": address_of(private_key) if private_key else None}


    @app.post("/check")
    def run_check(req: CheckRequest):
        if check_type is None or not private_key:
            raise HTTPException(503, "verifier not configured")
        now = int(time.time())
        p = req.payload
        if check_type == CheckType.IDENTITY:
            res = checks.check_identity(p, {a.lower() for a in _ref("trusted_issuers.json", [])},
                                        set(_ref("revoked_credentials.json", [])), now)
        elif check_type == CheckType.INVOICE:
            res = checks.check_invoice(p, _ref("fbr_registry.json", {}))
        elif check_type == CheckType.BUYER_ACK:
            res = checks.check_buyer_ack(p, _ref("buyer_registry.json", {}))
        else:
            onchain = None
            if s.registry_address:
                try:
                    from app.chain.client import get_chain
                    onchain = get_chain().receivable_by_commitment(req.subject.commitment)
                except Exception:  # chain unreachable: fall back to local index, flag it
                    p.setdefault("_warnings", []).append("CHAIN_UNREACHABLE")
            index = json.loads(_index_path().read_text()) if _index_path().exists() else []
            res = checks.check_duplicate(p, index, onchain)

        att = {
            "receivable_id": req.subject.receivable_id,
            "commitment": req.subject.commitment,
            "verified_value": req.subject.verified_value,
            "check_type": int(check_type),
            "result": int(res.result),
            "evidence_hash": res.evidence_hash,
            "policy_version": policy_bytes32(s.policy_version),
            "issued_at": now - 120,  # allowance for chain-vs-verifier clock skew
            "expires_at": now + s.attestation_ttl_seconds,
        }
        att["signature"] = sign_attestation(att, private_key)
        att.update({"verifier_address": address_of(private_key), "verifier_name": NAMES[check_type],
                    "reason_codes": res.reason_codes, "details": res.details})
        return att


    @app.post("/index")
    def add_to_index(entry: IndexEntry):
        """Duplicate matcher only: remember a registered receivable's opaque matching features."""
        if check_type != CheckType.DUPLICATE:
            raise HTTPException(404)
        with _index_lock:
            path = _index_path()
            index = json.loads(path.read_text()) if path.exists() else []
            if not any(e["commitment"] == entry.commitment for e in index):
                index.append(entry.model_dump())
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(index))
        return {"ok": True, "size": len(index)}


    @app.post("/reset")
    def reset_index():
        if _index_path().exists():
            _index_path().unlink()
        return {"ok": True}

    return app


# One node per process (local dev, docker compose): configured from VERIFIER_TYPE / VERIFIER_PRIVATE_KEY.
app = build_app(s.verifier_type, s.verifier_private_key)
