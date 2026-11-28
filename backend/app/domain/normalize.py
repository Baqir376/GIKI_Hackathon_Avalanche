"""Deterministic, versioned canonical normalization of receivable identity fields.

Rules (NORMALIZATION_VERSION = "n2"):
- NTN: digits only. Pakistani NTNs are 7 digits + 1 check digit ("1234567-8" -> "12345678").
- Invoice number: upper-case, drop whitespace/punctuation, strip leading zeros of each digit run
  ("INV-2026-0042", "inv 2026/42" -> "INV2026-42"; a "-" is kept only where two digit groups meet).
- FBR invoice number: upper-case, alphanumerics only.
- Dates: ISO 8601 calendar date (YYYY-MM-DD). Accepts several common input formats.
- Currency: ISO 4217 upper-case. "Rs", "Rs.", "PKR", "₨" -> "PKR".
- Amounts: Decimal -> integer minor units (paisa). Never floats.
"""
from __future__ import annotations

import re
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

NORMALIZATION_VERSION = "n2"

_DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%d %b %Y", "%d %B %Y", "%b %d, %Y", "%B %d, %Y")
_CURRENCY_ALIASES = {"RS": "PKR", "RS.": "PKR", "₨": "PKR", "PKR": "PKR", "RUPEES": "PKR", "USD": "USD", "$": "USD"}


class NormalizationError(ValueError):
    pass


def normalize_ntn(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    if len(digits) not in (7, 8, 13):  # 7/8-digit NTN or 13-digit CNIC for individuals
        raise NormalizationError(f"NTN must have 7, 8 or 13 digits, got {len(digits)}")
    return digits


def normalize_invoice_number(value: str) -> str:
    # Strip leading zeros per digit run *before* dropping separators ("2026-0042" -> "2026", "42"), and keep a "-" where
    # two digit groups meet, so joining never invents a new number ("12-034" must not become "12034").
    # Found by a Hypothesis property test: the rule must be idempotent (n(n(x)) == n(x)).
    tokens = [re.sub(r"\d+", lambda m: str(int(m.group())), t) for t in re.findall(r"[A-Za-z0-9]+", (value or "").upper())]
    if not tokens:
        raise NormalizationError("invoice number is empty")
    out = tokens[0]
    for t in tokens[1:]:
        out += ("-" if out[-1].isdigit() and t[0].isdigit() else "") + t
    return out


def normalize_fbr_number(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = re.sub(r"[^A-Za-z0-9]", "", value.upper())
    return cleaned or None


def normalize_date(value: str) -> str:
    value = (value or "").strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            continue
    raise NormalizationError(f"unrecognized date: {value!r}")


def normalize_currency(value: str) -> str:
    key = (value or "").strip().upper()
    if key in _CURRENCY_ALIASES:
        return _CURRENCY_ALIASES[key]
    if re.fullmatch(r"[A-Z]{3}", key):
        return key
    raise NormalizationError(f"unrecognized currency: {value!r}")


def to_minor_units(value: str | int | Decimal) -> int:
    """'10,000,000.00' -> 1_000_000_000 paisa. Rejects sub-paisa precision."""
    if isinstance(value, int):
        return value * 100
    text = str(value).replace(",", "").replace("Rs.", "").replace("PKR", "").strip()
    try:
        amount = Decimal(text)
    except InvalidOperation as exc:
        raise NormalizationError(f"invalid amount: {value!r}") from exc
    minor = (amount * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    if minor != amount * 100:
        raise NormalizationError(f"amount has sub-paisa precision: {value!r}")
    return int(minor)


def canonical_fields(
    *,
    supplier_ntn: str,
    buyer_ntn: str,
    invoice_number: str,
    invoice_date: str,
    currency: str,
    total_minor: int,
    fbr_invoice_number: str | None,
) -> dict[str, str]:
    out = {
        "v": NORMALIZATION_VERSION,
        "supplier_ntn": normalize_ntn(supplier_ntn),
        "buyer_ntn": normalize_ntn(buyer_ntn),
        "invoice_number": normalize_invoice_number(invoice_number),
        "invoice_date": normalize_date(invoice_date),
        "currency": normalize_currency(currency),
        "total_minor": str(int(total_minor)),
    }
    fbr = normalize_fbr_number(fbr_invoice_number)
    if fbr:
        out["fbr_invoice_number"] = fbr
    return out


def parse_iso(value: str) -> date:
    return date.fromisoformat(value)
