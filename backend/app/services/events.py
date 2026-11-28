"""Append-only application event log (complements on-chain events)."""
from __future__ import annotations

import time
import uuid

from app.store import get_store


def log_event(type_: str, *, receivable_id: str | None = None, case_id: str | None = None, actor: str | None = None,
              data: dict | None = None, tx_hash: str | None = None, source: str = "app", org_id: str | None = None,
              id: str | None = None) -> dict:
    return get_store().put("events", {
        "id": id or f"ev_{uuid.uuid4().hex[:16]}",
        "type": type_,
        "source": source,
        "receivable_id": receivable_id,
        "case_id": case_id,
        "actor": actor,
        "org_id": org_id,
        "tx_hash": tx_hash,
        "data": data or {},
        "ts": time.time(),
    })


def audit(action: str, *, user_id: str, org_id: str, resource: str, allowed: bool, reason: str = "") -> None:
    get_store().put("audit_log", {
        "id": f"au_{uuid.uuid4().hex[:16]}", "org_id": org_id, "user_id": user_id, "action": action,
        "resource": resource, "allowed": allowed, "reason": reason, "ts": time.time(),
    })
    if not allowed:
        log_event("ACCESS_DENIED", actor=user_id, org_id=org_id, data={"resource": resource, "reason": reason})
