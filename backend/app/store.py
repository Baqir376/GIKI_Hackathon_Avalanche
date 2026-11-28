"""Operational store (NOT the source of truth for capacity — the contract is).

Two interchangeable backends with one tiny interface:
- MemoryStore: in-process dict persisted to data/store.json (offline dev, tests, demo fallback)
- SupabaseStore: Postgres via Supabase; every table has (id, org_id, data jsonb, created_at)
  and row-level-security policies scoped to org_id (see supabase/migrations).
"""
from __future__ import annotations

import json
import threading
import time
from functools import lru_cache
from typing import Any, Protocol

from app.config import get_settings

TABLES = (
    "organizations", "users", "credentials", "documents", "invoices", "verification_cases", "attestations",
    "receivables", "reservations", "buyer_acks", "bank_private_notes", "events", "audit_log", "ai_runs",
    "attack_runs",
)


class Store(Protocol):
    def put(self, table: str, row: dict) -> dict: ...
    def get(self, table: str, id: str) -> dict | None: ...
    def find(self, table: str, **filters: Any) -> list[dict]: ...
    def delete_all(self) -> None: ...


class MemoryStore:
    def __init__(self, persist: bool = True) -> None:
        self._lock = threading.RLock()
        self._path = get_settings().data_dir / "store.json"
        self._persist = persist
        self._data: dict[str, dict[str, dict]] = {t: {} for t in TABLES}
        if persist and self._path.exists():
            self._data.update(json.loads(self._path.read_text()))

    def _flush(self) -> None:
        if self._persist:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            self._path.write_text(json.dumps(self._data, default=str))

    def put(self, table: str, row: dict) -> dict:
        with self._lock:
            row = {"created_at": time.time(), **row}
            self._data.setdefault(table, {})[row["id"]] = row
            self._flush()
            return row

    def get(self, table: str, id: str) -> dict | None:
        return self._data.get(table, {}).get(id)

    def find(self, table: str, **filters: Any) -> list[dict]:
        rows = [r for r in self._data.get(table, {}).values() if all(r.get(k) == v for k, v in filters.items())]
        return sorted(rows, key=lambda r: r.get("created_at", 0))

    def delete_all(self) -> None:
        with self._lock:
            self._data = {t: {} for t in TABLES}
            self._flush()


class SupabaseStore:
    """Rows are stored as {id, org_id, data}. Filters on top-level keys are applied to data->>key."""

    def __init__(self) -> None:
        from supabase import create_client

        s = get_settings()
        self.client = create_client(s.supabase_url, s.supabase_service_role_key)

    def put(self, table: str, row: dict) -> dict:
        row = {"created_at": time.time(), **row}
        self.client.table(table).upsert({"id": row["id"], "org_id": row.get("org_id"), "data": row}).execute()
        return row

    def get(self, table: str, id: str) -> dict | None:
        res = self.client.table(table).select("data").eq("id", id).limit(1).execute()
        return res.data[0]["data"] if res.data else None

    def find(self, table: str, **filters: Any) -> list[dict]:
        q = self.client.table(table).select("data")
        for k, v in filters.items():
            q = q.eq("org_id", v) if k == "org_id" else q.eq(f"data->>{k}", str(v) if not isinstance(v, bool) else str(v).lower())
        rows = [r["data"] for r in q.execute().data]
        return sorted(rows, key=lambda r: r.get("created_at", 0))

    def delete_all(self) -> None:
        for t in TABLES:
            self.client.table(t).delete().neq("id", "").execute()


@lru_cache
def get_store() -> Store:
    s = get_settings()
    if s.store_backend == "supabase" and s.supabase_url:
        return SupabaseStore()
    return MemoryStore()
