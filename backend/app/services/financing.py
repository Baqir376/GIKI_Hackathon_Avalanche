"""Bank financing actions. The contract is authoritative; this layer adds org-scoping and records."""
from __future__ import annotations

import time

from eth_utils import keccak

from app.chain.client import TxResult, get_chain
from app.services import demo
from app.services.events import log_event
from app.store import get_store


class FinancingError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def reservation_id_for(bank_org: str, idempotency_key: str) -> str:
    """Deterministic: retrying with the same idempotency key yields the same on-chain ID, which the
    contract refuses to reuse. Replays can never create a second reservation."""
    return "0x" + keccak(text=f"{bank_org}|{idempotency_key}").hex()


def _require_bank(user: dict) -> str:
    if user["role"] != "BANK_OFFICER":
        raise FinancingError("only bank officers can do this", 403)
    return user["org_id"]


def reserve(user: dict, receivable_id: str, amount_minor: int, ttl_seconds: int, idempotency_key: str,
            force_onchain: bool | None = None) -> dict:
    bank = _require_bank(user)
    if amount_minor <= 0:
        raise FinancingError("amount must be positive")
    chain = get_chain()
    res_id = reservation_id_for(bank, idempotency_key)
    expires = chain.now() + ttl_seconds
    tx = chain.reserve(receivable_id, res_id, amount_minor, expires, demo.bank_key(bank), force_onchain=force_onchain)
    if tx.ok:
        get_store().put("reservations", {"id": res_id, "org_id": bank, "receivable_id": receivable_id,
                                         "amount": amount_minor, "expires_at": expires, "status": "ACTIVE",
                                         "idempotency_key": idempotency_key, "tx_hash": tx.tx_hash})
    _log("RESERVATION", bank, receivable_id, tx, amount=amount_minor, reservation_id=res_id)
    return {"reservation_id": res_id, "expires_at": expires, **tx.to_dict()}


def _own_reservation(user: dict, reservation_id: str) -> dict:
    bank = _require_bank(user)
    row = get_store().get("reservations", reservation_id)
    if not row or row["org_id"] != bank:
        raise FinancingError("reservation not found for this bank", 404)
    return row


def finalize(user: dict, reservation_id: str) -> dict:
    row = _own_reservation(user, reservation_id)
    tx = get_chain().finalize(reservation_id, demo.bank_key(row["org_id"]))
    if tx.ok:
        row.update(status="FINALIZED", finalized_tx=tx.tx_hash, finalized_at=time.time())
        get_store().put("reservations", row)
    _log("FINALIZE", row["org_id"], row["receivable_id"], tx, amount=row["amount"], reservation_id=reservation_id)
    return tx.to_dict()


def cancel(user: dict, reservation_id: str) -> dict:
    row = _own_reservation(user, reservation_id)
    tx = get_chain().cancel(reservation_id, demo.bank_key(row["org_id"]))
    if tx.ok:
        row.update(status="CANCELLED")
        get_store().put("reservations", row)
    _log("CANCEL", row["org_id"], row["receivable_id"], tx, reservation_id=reservation_id)
    return tx.to_dict()


def expire(user: dict, reservation_id: str) -> dict:
    """Permissionless on-chain; the contract checks the timestamp."""
    signer_org = user["org_id"] if user["role"] == "BANK_OFFICER" else "bank_a"
    tx = get_chain().expire(reservation_id, demo.bank_key(signer_org))
    row = get_store().get("reservations", reservation_id)
    if tx.ok and row:
        row.update(status="EXPIRED")
        get_store().put("reservations", row)
    _log("EXPIRE", signer_org, row["receivable_id"] if row else None, tx, reservation_id=reservation_id)
    return tx.to_dict()


def capacity_view(user: dict, receivable_id: str) -> dict:
    """Shared state + the caller's own position. Other banks appear only in aggregate.
    (Testnet note: the chain itself is public; this is presentation-level minimization.)"""
    chain = get_chain()
    r = chain.receivable(receivable_id)
    if not r:
        raise FinancingError("receivable not found on-chain", 404)
    out = {k: r[k] for k in ("eligible_capacity", "reserved", "allocated", "available", "face_value",
                             "verified_value", "advance_rate_bps", "status", "frozen", "certificate_hash")}
    if user["role"] == "BANK_OFFICER":
        own = chain.bank_allocated(receivable_id, demo.bank_address_map_inv()[user["org_id"]])
        own_reserved = sum(x["amount"] for x in get_store().find("reservations", org_id=user["org_id"],
                                                                 receivable_id=receivable_id, status="ACTIVE"))
        out["own"] = {"allocated": own, "reserved": own_reserved}
        out["others"] = {"allocated": r["allocated"] - own, "reserved": r["reserved"] - own_reserved}
        out["own_reservations"] = get_store().find("reservations", org_id=user["org_id"], receivable_id=receivable_id)
    return out


def _log(kind: str, bank: str, receivable_id: str | None, tx: TxResult, **data) -> None:
    log_event(f"{kind}_{'OK' if tx.ok else 'REJECTED'}", receivable_id=receivable_id, actor=bank, org_id=bank,
              tx_hash=tx.tx_hash, data={**data, "error": tx.error_name, "message": tx.message, "onchain": tx.onchain})
