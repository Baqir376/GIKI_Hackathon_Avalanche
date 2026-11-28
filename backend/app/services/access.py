"""Institution-scoped access to private data. Every decision is audited."""
from __future__ import annotations

from app.services.events import audit
from app.store import get_store


class AccessDenied(Exception):
    pass


def read_private_notes(user: dict, bank_org: str) -> list[dict]:
    resource = f"bank_private_notes/{bank_org}"
    if user["org_id"] != bank_org:
        audit("READ_PRIVATE_NOTES", user_id=user["id"], org_id=user["org_id"], resource=resource, allowed=False,
              reason="cross-institution access")
        raise AccessDenied(f"{user['org_id']} may not read {bank_org}'s private records")
    audit("READ_PRIVATE_NOTES", user_id=user["id"], org_id=user["org_id"], resource=resource, allowed=True)
    return get_store().find("bank_private_notes", org_id=bank_org)
