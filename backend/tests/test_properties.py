"""Property-based tests (Hypothesis): invariants that must hold for ALL inputs, not just examples."""
import time
from decimal import Decimal

from hypothesis import given, settings
from hypothesis import strategies as st

from app.crypto.eip712 import address_of, policy_bytes32, sign_attestation
from app.domain.commitment import field_commitment, receivable_commitment
from app.domain.models import CaseStatus, ResultCode
from app.domain.normalize import canonical_fields, normalize_invoice_number, to_minor_units
from app.domain.policy import evaluate

token = st.from_regex(r"[A-Za-z]{1,4}|[0-9]{1,6}", fullmatch=True)


@given(st.lists(token, min_size=1, max_size=5), st.sampled_from(["-", "/", " ", "_", ".", " / "]))
def test_invoice_number_ignores_separator_style_and_case(tokens, sep):
    a = "-".join(tokens)
    b = sep.join(t.lower() for t in tokens)
    assert normalize_invoice_number(a) == normalize_invoice_number(b)


@given(st.lists(token, min_size=1, max_size=5))
def test_invoice_number_normalization_is_idempotent(tokens):
    n = normalize_invoice_number("-".join(tokens))
    assert normalize_invoice_number(n) == n


@given(st.decimals(min_value=Decimal("0.00"), max_value=Decimal("999999999.99"), places=2, allow_nan=False, allow_infinity=False))
def test_amounts_roundtrip_exactly_to_paisa(d):
    text = f"{d:,.2f}"  # e.g. "10,000,000.00"
    assert to_minor_units(text) == int(d * 100)


base = dict(supplier_ntn="1234567-8", buyer_ntn="7654321-0", invoice_number="INV-1", invoice_date="2026-11-20",
            currency="PKR", total_minor=1_000_000_000, fbr_invoice_number=None)


@given(st.integers(min_value=1, max_value=10**12))
def test_field_commitment_changes_with_any_amount_change(total):
    c1 = field_commitment(canonical_fields(**base))
    c2 = field_commitment(canonical_fields(**{**base, "total_minor": total}))
    assert (c1 == c2) == (total == base["total_minor"])


@given(st.from_regex(r"[0-9A-Z]{8}DI[0-9]{10,16}", fullmatch=True), st.sampled_from(["INV-9", "x 1", "Z/2026/7"]))
def test_fbr_commitment_is_independent_of_supplier_invoice_number(fbr, number):
    a, sa = receivable_commitment(canonical_fields(**{**base, "fbr_invoice_number": fbr}))
    b, sb = receivable_commitment(canonical_fields(**{**base, "fbr_invoice_number": fbr, "invoice_number": number}))
    assert sa == sb == "fbr" and a == b


KEYS = {ct: "0x" + f"{ct:02x}" * 32 for ct in (1, 2, 3, 4)}
AUTH = {address_of(k).lower(): ct for ct, k in KEYS.items()}


def _att(ct: int, result: int) -> dict:
    now = int(time.time())
    a = {"receivable_id": "0x" + "aa" * 32, "commitment": "0x" + "bb" * 32, "verified_value": 1, "check_type": ct,
         "result": result, "evidence_hash": "0x" + "cc" * 32, "policy_version": policy_bytes32("VF-BASE-1"),
         "issued_at": now - 60, "expires_at": now + 3600}
    a["signature"] = sign_attestation(a, KEYS[ct])
    a["verifier_address"] = address_of(KEYS[ct])
    return a


@settings(max_examples=60, deadline=None)
@given(st.lists(st.sampled_from([1, 2, 3]), min_size=4, max_size=4))
def test_policy_never_verifies_unless_every_required_check_passes(results):
    d = evaluate([_att(ct, r) for ct, r in zip((1, 2, 3, 4), results, strict=True)], AUTH)
    if all(r == ResultCode.PASS for r in results):
        assert d.status == CaseStatus.VERIFIED
    else:
        assert d.status != CaseStatus.VERIFIED
        if ResultCode.FAIL in results:
            assert d.status == CaseStatus.REJECTED  # a FAIL is never outvoted
