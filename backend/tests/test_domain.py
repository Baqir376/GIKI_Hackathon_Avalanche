import time

import pytest

from app.crypto.eip712 import address_of, policy_bytes32, recover_attestation_signer, sign_attestation, sign_buyer_ack
from app.domain.commitment import fbr_commitment, field_commitment, receivable_commitment
from app.domain.models import CaseStatus, ResultCode
from app.domain.normalize import (
    NormalizationError,
    canonical_fields,
    normalize_currency,
    normalize_date,
    normalize_invoice_number,
    normalize_ntn,
    to_minor_units,
)
from app.domain.policy import evaluate
from app.verifiers import checks

VERIFIER_KEYS = {ct: "0x" + f"{ct:02x}" * 32 for ct in (1, 2, 3, 4)}
AUTHORIZED = {address_of(k).lower(): ct for ct, k in VERIFIER_KEYS.items()}


# ───────────────────────────── normalization ─────────────────────────────
@pytest.mark.parametrize("a,b", [("INV-2026-0042", "inv 2026/42"), ("INV/0042", "inv42"), ("A-001-B", "a1b")])
def test_invoice_number_variants_collapse(a, b):
    assert normalize_invoice_number(a) == normalize_invoice_number(b)


def test_distinct_invoice_numbers_stay_distinct():
    assert normalize_invoice_number("INV-2026-0042") != normalize_invoice_number("INV-2026-0043")


@pytest.mark.parametrize("raw", ["20-11-2026", "20/11/2026", "2026-11-20", "20 Nov 2026", "November 20, 2026"])
def test_dates(raw):
    assert normalize_date(raw) == "2026-11-20"


def test_amounts_are_integer_paisa():
    assert to_minor_units("10,000,000.00") == 1_000_000_000
    assert to_minor_units("Rs. 1,525,423.72") == 152_542_372
    with pytest.raises(NormalizationError):
        to_minor_units("1.005")


def test_ntn_and_currency():
    assert normalize_ntn("1234567-8") == "12345678"
    assert normalize_currency("Rs.") == "PKR"
    with pytest.raises(NormalizationError):
        normalize_ntn("12-3")


def _canon(**over):
    base = dict(supplier_ntn="1234567-8", buyer_ntn="7654321-0", invoice_number="INV-2026-0042",
                invoice_date="20-11-2026", currency="PKR", total_minor=1_000_000_000,
                fbr_invoice_number="12345678DI1763600000042")
    base.update(over)
    return canonical_fields(**base)


def test_fbr_commitment_ignores_layout_and_renumbering():
    a, scheme = receivable_commitment(_canon())
    b, _ = receivable_commitment(_canon(invoice_number="totally-different", invoice_date="2026-11-20"))
    assert scheme == "fbr" and a == b == fbr_commitment("12345678DI1763600000042")


def test_field_commitment_when_no_fbr():
    c, scheme = receivable_commitment(_canon(fbr_invoice_number=None))
    assert scheme == "fields" and c == field_commitment(_canon(fbr_invoice_number=None))
    assert c != receivable_commitment(_canon(fbr_invoice_number=None, total_minor=1))[0]


# ───────────────────────────── policy ─────────────────────────────
def _att(ct, result=ResultCode.PASS, key=None, **over):
    now = int(time.time())
    a = {"receivable_id": "0x" + "aa" * 32, "commitment": "0x" + "bb" * 32, "verified_value": 1_000_000_000,
         "check_type": ct, "result": int(result), "evidence_hash": "0x" + "cc" * 32,
         "policy_version": policy_bytes32("VF-BASE-1"), "issued_at": now - 60, "expires_at": now + 3600}
    a.update(over)
    k = key or VERIFIER_KEYS[ct]
    a["signature"] = sign_attestation(a, k)
    a["verifier_address"] = address_of(k)
    return a


def test_signature_roundtrip():
    a = _att(1)
    assert recover_attestation_signer(a, a["signature"]) == address_of(VERIFIER_KEYS[1])


def test_all_pass_verified():
    d = evaluate([_att(c) for c in (1, 2, 3, 4)], AUTHORIZED)
    assert d.status == CaseStatus.VERIFIED and set(d.accepted) == {1, 2, 3, 4}


def test_missing_check_pending():
    assert evaluate([_att(c) for c in (1, 2, 3)], AUTHORIZED).status == CaseStatus.PENDING


def test_critical_fail_beats_majority():
    d = evaluate([_att(1, ResultCode.FAIL, reason_codes=["CREDENTIAL_REVOKED"])] + [_att(c) for c in (2, 3, 4)],
                 AUTHORIZED)
    assert d.status == CaseStatus.REJECTED


def test_disagreement_requires_review():
    second_invoice_key = "0x" + "99" * 32
    auth = {**AUTHORIZED, address_of(second_invoice_key).lower(): 2}
    atts = [_att(c) for c in (1, 2, 3, 4)] + [_att(2, ResultCode.FAIL, key=second_invoice_key)]
    d = evaluate(atts, auth)
    assert d.status == CaseStatus.REVIEW_REQUIRED and "VERIFIER_DISAGREEMENT:INVOICE" in d.reasons


def test_forged_signer_not_accepted():
    atts = [_att(c) for c in (1, 2, 3)] + [_att(4, key="0x" + "77" * 32)]
    d = evaluate(atts, AUTHORIZED)
    assert d.status == CaseStatus.PENDING and "UNAUTHORIZED_VERIFIER:DUPLICATE" in d.reasons


def test_expired_attestation_not_accepted():
    now = int(time.time())
    atts = [_att(c) for c in (1, 2, 3)] + [_att(4, issued_at=now - 7200, expires_at=now - 10)]
    assert evaluate(atts, AUTHORIZED).status == CaseStatus.PENDING


def test_subject_mismatch_rejected():
    atts = [_att(c) for c in (1, 2, 3)] + [_att(4, verified_value=5)]
    assert evaluate(atts, AUTHORIZED).status == CaseStatus.REJECTED


# ───────────────────────────── verifier checks ─────────────────────────────
FIELDS = {"supplier_ntn": "12345678", "buyer_ntn": "76543210", "invoice_number": "INV-1",
          "fbr_invoice_number": "FBR1234567890", "invoice_date": "2026-11-20", "due_date": "2026-12-20",
          "currency": "PKR", "subtotal_minor": 847_457_628, "tax_minor": 152_542_372, "total_minor": 1_000_000_000}
REGISTRY = {"FBR1234567890": {"seller_ntn": "1234567-8", "buyer_ntn": "7654321-0", "total_minor": 1_000_000_000,
                              "invoice_date": "2026-11-20", "status": "VALID"}}


def test_invoice_check_pass():
    assert checks.check_invoice(FIELDS, REGISTRY).result == ResultCode.PASS


@pytest.mark.parametrize("over,reason", [
    ({"total_minor": 1_200_000_000}, "FBR_AMOUNT_MISMATCH"),
    ({"fbr_invoice_number": None}, "FBR_INVOICE_NUMBER_MISSING"),
    ({"fbr_invoice_number": "NOPE"}, "FBR_INVOICE_NOT_FOUND"),
    ({"tax_minor": 1}, "ARITHMETIC_MISMATCH"),
    ({"due_date": "2026-01-01"}, "DUE_DATE_BEFORE_INVOICE_DATE"),
])
def test_invoice_check_failures(over, reason):
    r = checks.check_invoice({**FIELDS, **over}, REGISTRY)
    assert r.result == ResultCode.FAIL and reason in r.reason_codes


def test_buyer_ack_confirm_and_dispute():
    buyer_key = "0x" + "22" * 32
    registry = {"76543210": address_of(buyer_key)}
    ack = {"commitment": "0x" + "bb" * 32, "buyer_ntn": "76543210", "total_minor": 10, "decision": "CONFIRM",
           "channel": "whatsapp", "timestamp": 1}
    ok = checks.check_buyer_ack({"ack": ack, "ack_signature": sign_buyer_ack(ack, buyer_key),
                                 "commitment": ack["commitment"], "total_minor": 10}, registry)
    assert ok.result == ResultCode.PASS
    dispute = {**ack, "decision": "DISPUTE"}
    bad = checks.check_buyer_ack({"ack": dispute, "ack_signature": sign_buyer_ack(dispute, buyer_key),
                                  "commitment": ack["commitment"], "total_minor": 10}, registry)
    assert bad.result == ResultCode.FAIL and "BUYER_DISPUTED_INVOICE" in bad.reason_codes
    forged = checks.check_buyer_ack({"ack": ack, "ack_signature": sign_buyer_ack(ack, "0x" + "33" * 32),
                                     "commitment": ack["commitment"], "total_minor": 10}, registry)
    assert "BUYER_ACK_SIGNER_NOT_AUTHORIZED" in forged.reason_codes


def test_duplicate_check_outcomes():
    entry = {"commitment": "0x1", "pair_key": "p", "total_minor": 1000, "invoice_date": "2026-11-20",
             "receivable_id": "r1"}
    base = {"commitment": "0x2", "pair_key": "p", "total_minor": 1000, "invoice_date": "2026-11-21"}
    assert checks.check_duplicate({**base, "commitment": "0x1"}, [entry], None).result == ResultCode.FAIL
    assert checks.check_duplicate(base, [entry], None).result == ResultCode.REVIEW  # near-duplicate
    assert checks.check_duplicate({**base, "pair_key": "q"}, [entry], None).result == ResultCode.PASS
    assert checks.check_duplicate(base, [], "0xexisting").result == ResultCode.FAIL


# ───────────────────────────── identity verifier (spec scenario 7) ─────────────────────────────
from app.crypto.eip712 import sign_credential  # noqa: E402

ISSUER = "0x" + "11" * 32


def _cred(**over):
    now = int(time.time())
    c = {"credential_id": "0x" + "ab" * 32, "subject_ntn": "1234567-8", "legal_name": "Demo Textiles", "role": "SUPPLIER",
         "holder": address_of("0x" + "33" * 32), "issued_at": now - 60, "expires_at": now + 86400}
    c.update(over)
    return c


def _identity(cred, key=ISSUER, revoked=(), ntn="1234567-8"):
    return checks.check_identity({"credential": cred, "credential_signature": sign_credential(cred, key), "supplier_ntn": ntn},
                                 {address_of(ISSUER).lower()}, set(revoked), int(time.time()))


def test_identity_valid_credential_passes():
    r = _identity(_cred())
    assert r.result == ResultCode.PASS and "BUSINESS_CREDENTIAL_VALID" in r.reason_codes


def test_identity_rejects_expired_revoked_untrusted_and_unbound():
    now = int(time.time())
    assert "CREDENTIAL_EXPIRED" in _identity(_cred(expires_at=now - 1)).reason_codes
    assert "CREDENTIAL_REVOKED" in _identity(_cred(), revoked={"0x" + "ab" * 32}).reason_codes
    assert "ISSUER_NOT_TRUSTED" in _identity(_cred(), key="0x" + "99" * 32).reason_codes
    assert "SUBJECT_NOT_BOUND_TO_INVOICE_SUPPLIER" in _identity(_cred(), ntn="7654321-0").reason_codes
    assert "CREDENTIAL_ROLE_NOT_SUPPLIER" in _identity(_cred(role="BUYER")).reason_codes
    for r in (_identity(_cred(expires_at=now - 1)), _identity(_cred(), key="0x" + "99" * 32)):
        assert r.result == ResultCode.FAIL


def test_identity_tampered_credential_fails_signature_binding():
    cred = _cred()
    sig = sign_credential(cred, ISSUER)
    cred["legal_name"] = "Someone Else"  # altered after signing -> recovers a different (untrusted) signer
    r = checks.check_identity({"credential": cred, "credential_signature": sig, "supplier_ntn": "1234567-8"},
                              {address_of(ISSUER).lower()}, set(), int(time.time()))
    assert r.result == ResultCode.FAIL
