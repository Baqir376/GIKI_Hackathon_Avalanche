"""Privacy-preserving receivable commitments.

The shared registry never sees raw invoice attributes. It stores an opaque keyed HMAC.

Identity rule:
- If the invoice carries an FBR digital-invoice number (government-issued, unique per sales-tax
  invoice), the commitment is HMAC(key, "fbr|<number>"). Renumbering the supplier's own invoice
  number or changing the PDF layout cannot evade it.
- Otherwise, a field-based commitment over (supplier, buyer, invoice no., date, currency, total).
  The verification policy routes such invoices to manual review.

MVP trust note: the HMAC service is a trusted component holding the key. Production should
replace this with OPRF/PSI so no single party can compute commitments for arbitrary inputs.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets

from app.config import get_settings


def _hmac32(message: str) -> str:
    s = get_settings()
    key = f"{s.hmac_key_version}:{s.hmac_secret}".encode()
    return "0x" + hmac.new(key, message.encode(), hashlib.sha256).hexdigest()


def fbr_commitment(fbr_number: str) -> str:
    return _hmac32(f"fbr|{fbr_number}")


def field_commitment(canonical: dict[str, str]) -> str:
    keys = ("v", "supplier_ntn", "buyer_ntn", "invoice_number", "invoice_date", "currency", "total_minor")
    return _hmac32("fields|" + "|".join(canonical[k] for k in keys))


def pair_key(supplier_ntn: str, buyer_ntn: str) -> str:
    """Opaque supplier/buyer pair key used for near-duplicate (fuzzy) matching."""
    return _hmac32(f"pair|{supplier_ntn}|{buyer_ntn}")


def receivable_commitment(canonical: dict[str, str]) -> tuple[str, str]:
    """Returns (commitment, scheme)."""
    if canonical.get("fbr_invoice_number"):
        return fbr_commitment(canonical["fbr_invoice_number"]), "fbr"
    return field_commitment(canonical), "fields"


def new_bytes32() -> str:
    return "0x" + secrets.token_hex(32)


def sha256_hex32(data: bytes) -> str:
    return "0x" + hashlib.sha256(data).hexdigest()
