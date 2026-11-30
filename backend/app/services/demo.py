"""Synthetic demo world: organizations, users, credentials and reference registries.

EVERYTHING HERE IS SYNTHETIC. Names, NTNs, FBR numbers and bank data are fabricated for the demo.
"""
from __future__ import annotations

import json
import time

from app.config import get_settings
from app.crypto.eip712 import address_of, sign_credential
from app.domain.commitment import sha256_hex32
from app.store import get_store

SUPPLIER_NTN = "1234567-8"
BUYER_NTN = "7654321-0"

ORGS = [
    {"id": "org_supplier", "type": "SUPPLIER", "name": "Demo Textiles (Pvt) Ltd", "ntn": SUPPLIER_NTN},
    {"id": "org_buyer", "type": "BUYER", "name": "Demo Retail Co.", "ntn": BUYER_NTN},
    {"id": "bank_a", "type": "BANK", "name": "Bank A", "key": "bank_a"},
    {"id": "bank_b", "type": "BANK", "name": "Bank B", "key": "bank_b"},
    {"id": "bank_c", "type": "BANK", "name": "Bank C", "key": "bank_c"},
    {"id": "org_verifiers", "type": "VERIFIER", "name": "Independent Verifier Network"},
    {"id": "org_network", "type": "NETWORK", "name": "VerityFlow Network Admin"},
]

USERS = [
    {"id": "supplier", "org_id": "org_supplier", "role": "SUPPLIER_USER", "name": "Ayesha (Finance, Demo Textiles)"},
    {"id": "buyer", "org_id": "org_buyer", "role": "BUYER_USER", "name": "Bilal (AP, Demo Retail)"},
    {"id": "bank_a", "org_id": "bank_a", "role": "BANK_OFFICER", "name": "Officer, Bank A"},
    {"id": "bank_b", "org_id": "bank_b", "role": "BANK_OFFICER", "name": "Officer, Bank B"},
    {"id": "bank_c", "org_id": "bank_c", "role": "BANK_OFFICER", "name": "Officer, Bank C"},
    {"id": "verifier_ops", "org_id": "org_verifiers", "role": "VERIFIER_NODE", "name": "Verifier operations"},
    {"id": "admin", "org_id": "org_network", "role": "NETWORK_ADMIN", "name": "Network admin"},
    {"id": "auditor", "org_id": "org_network", "role": "AUDITOR", "name": "Auditor (read-only)"},
]

# Bank-confidential data that must NEVER leave the owning bank (privacy-boundary demo).
BANK_PRIVATE = {
    "bank_a": {"internal_credit_score": 742, "model": "BankA-SME-Risk v3.1", "avg_monthly_balance_pkr": 18_400_000,
               "note": "Strong turnover; prior facility repaid on time."},
    "bank_b": {"internal_credit_score": 688, "model": "B-Score 2026Q3", "avg_monthly_balance_pkr": 9_750_000,
               "note": "Limit headroom PKR 4M."},
    "bank_c": {"internal_credit_score": 701, "model": "C-Underwrite", "avg_monthly_balance_pkr": 12_100_000,
               "note": "New-to-bank customer."},
}


def org(org_id: str) -> dict | None:
    return next((o for o in ORGS if o["id"] == org_id), None)


def user(user_id: str) -> dict | None:
    return next((u for u in USERS if u["id"] == user_id), None)


def bank_key(org_id: str) -> str:
    return get_settings().bank_keys[org_id]


def bank_address_map() -> dict[str, str]:
    """lower-case address -> bank org id"""
    out = {}
    for oid, pk in get_settings().bank_keys.items():
        if pk:
            out[address_of(pk).lower()] = oid
    return out


def bank_address_map_inv() -> dict[str, str]:
    """bank org id -> checksum address"""
    return {oid: address_of(pk) for oid, pk in get_settings().bank_keys.items() if pk}


def issue_credential(subject_ntn: str, legal_name: str, role: str, holder: str, ttl_days: int = 365) -> dict:
    s = get_settings()
    now = int(time.time())
    cred = {
        "credential_id": sha256_hex32(f"{subject_ntn}|{role}|{now}".encode()),
        "subject_ntn": subject_ntn,
        "legal_name": legal_name,
        "role": role,
        "holder": holder,
        "issued_at": now - 60,
        "expires_at": now + ttl_days * 86400,
    }
    return {"credential": cred, "signature": sign_credential(cred, s.issuer_private_key)}


def write_reference_data(fbr_registry: dict | None = None) -> None:
    """Reference registries read by verifier nodes (each verifier reads only its own file)."""
    s = get_settings()
    ref = s.data_dir / "reference"
    ref.mkdir(parents=True, exist_ok=True)
    (ref / "trusted_issuers.json").write_text(json.dumps([address_of(s.issuer_private_key)]))
    (ref / "revoked_credentials.json").write_text(json.dumps([]))
    from app.domain.normalize import normalize_ntn
    (ref / "buyer_registry.json").write_text(json.dumps({normalize_ntn(BUYER_NTN): address_of(s.buyer_custodial_private_key)}))
    if fbr_registry is not None:
        (ref / "fbr_registry.json").write_text(json.dumps(fbr_registry, indent=1))


def restore_reference_data() -> None:
    """Rebuild the verifiers' reference files on every start. Hosted containers lose their disk on each restart or
    wake from sleep, while the store (Supabase) persists, so the FBR entries of generated invoices live in the store."""
    s = get_settings()
    fbr_path = s.data_dir / "reference" / "fbr_registry.json"
    registry = json.loads(fbr_path.read_text()) if fbr_path.exists() else {}
    for row in get_store().find("events", type="_state"):
        if str(row.get("id", "")).startswith("_fbr_"):
            registry[row["data"]["fbr"]] = row["data"]["entry"]
    write_reference_data(registry)


def seed() -> None:
    store = get_store()
    for o in ORGS:
        store.put("organizations", {**o, "org_id": o["id"]})
    for u in USERS:
        store.put("users", u)
    for bank, data in BANK_PRIVATE.items():
        store.put("bank_private_notes", {"id": f"note_{bank}", "org_id": bank, "customer_ntn": SUPPLIER_NTN, **data})
    s = get_settings()
    cred = issue_credential(SUPPLIER_NTN, ORGS[0]["name"], "SUPPLIER", address_of(s.registrar_private_key))
    store.put("credentials", {"id": cred["credential"]["credential_id"], "org_id": "org_supplier", **cred,
                              "status": "VALID"})
    fbr_path = s.data_dir / "reference" / "fbr_registry.json"
    write_reference_data(None if fbr_path.exists() else {})


def supplier_credential() -> dict | None:
    creds = [c for c in get_store().find("credentials", org_id="org_supplier") if c.get("status") == "VALID"]
    return creds[-1] if creds else None
