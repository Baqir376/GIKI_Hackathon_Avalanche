"""API integration tests: the real FastAPI app in-process, chain disabled, isolated temp data dir.
Covers authentication, role-based access, org isolation + audit, input validation, webhooks and the buyer flow."""
import hashlib
import hmac
import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
DEMO_PDF = ROOT / "demo-data" / "invoice_A_classic.pdf"


@pytest.fixture(scope="module")
def client():
    from app.chain.client import get_chain
    chain = get_chain()
    chain.contract = None  # no chain in API tests: the contract has its own Foundry suite
    chain.address = None
    from app.config import get_settings
    ref = get_settings().data_dir / "reference"
    ref.mkdir(parents=True, exist_ok=True)
    src = ROOT / "data" / "reference" / "fbr_registry.json"
    if src.exists():
        shutil.copy(src, ref / "fbr_registry.json")
    from app.main import app
    with TestClient(app) as c:
        yield c


def as_(user: str) -> dict:
    return {"X-Demo-User": user}


# ───────────────────────────── health & auth ─────────────────────────────
def test_health_and_public_endpoints(client):
    assert client.get("/api/health").status_code == 200
    users = client.get("/api/demo/users").json()["users"]
    assert {u["id"] for u in users} >= {"supplier", "buyer", "bank_a", "bank_b", "bank_c", "admin"}
    s = client.get("/api/stats").json()
    assert set(s) >= {"receivables", "financed_minor", "signatures", "rejected_onchain"}


def test_unknown_user_is_401(client):
    assert client.get("/api/me", headers=as_("mallory")).status_code == 401
    assert client.get("/api/me").status_code == 401


@pytest.mark.parametrize("user,method,path,body", [
    ("buyer", "post", "/api/financing/reserve", {"receivable_id": "0x" + "00" * 32, "amount_pkr": 1, "idempotency_key": "abcd"}),
    ("supplier", "post", "/api/financing/reserve", {"receivable_id": "0x" + "00" * 32, "amount_pkr": 1, "idempotency_key": "abcd"}),
    ("bank_a", "post", "/api/demo/reset", None),
    ("supplier", "get", "/api/audit", None),
    ("bank_a", "get", "/api/buyer/pending", None),
])
def test_role_based_access_control(client, user, method, path, body):
    r = getattr(client, method)(path, headers=as_(user), **({"json": body} if body else {}))
    assert r.status_code == 403, r.text


# ───────────────────────────── validation ─────────────────────────────
def test_upload_rejects_non_documents(client):
    r = client.post("/api/invoices/upload", headers=as_("supplier"), files={"file": ("x.pdf", b"MZ\x90\x00 not a pdf", "application/pdf")})
    assert r.status_code == 415


def test_reserve_validates_amount(client):
    r = client.post("/api/financing/reserve", headers=as_("bank_a"), json={"receivable_id": "0x1", "amount_pkr": 0, "idempotency_key": "abcd"})
    assert r.status_code == 422


# ───────────────────────────── org isolation ─────────────────────────────
def test_bank_cannot_read_another_banks_private_data_and_it_is_audited(client):
    assert client.get("/api/banks/bank_a/private", headers=as_("bank_a")).status_code == 200
    r = client.get("/api/banks/bank_a/private", headers=as_("bank_b"))
    assert r.status_code == 403 and r.json()["audited"] is True
    log = client.get("/api/audit", headers=as_("admin")).json()
    assert any(e["user_id"] == "bank_b" and not e["allowed"] and "bank_a" in e["resource"] for e in log)


@pytest.mark.skipif(not DEMO_PDF.exists(), reason="run scripts/make_invoices.py first")
def test_invoice_is_private_to_uploading_org(client):
    with open(DEMO_PDF, "rb") as fh:
        inv = client.post("/api/invoices/upload", headers=as_("supplier"), files={"file": ("a.pdf", fh, "application/pdf")}).json()
    assert client.get(f"/api/invoices/{inv['id']}", headers=as_("supplier")).status_code == 200
    assert client.get(f"/api/invoices/{inv['id']}", headers=as_("bank_a")).status_code == 404
    assert client.get(f"/api/invoices/{inv['id']}/preview", headers=as_("bank_a")).status_code == 404


# ───────────────────────────── extraction + buyer flow ─────────────────────────────
@pytest.mark.skipif(not DEMO_PDF.exists(), reason="run scripts/make_invoices.py first")
def test_extract_confirm_and_buyer_ack(client):
    with open(DEMO_PDF, "rb") as fh:
        inv = client.post("/api/invoices/upload", headers=as_("supplier"), files={"file": ("a.pdf", fh, "application/pdf")}).json()
    ex = client.post(f"/api/invoices/{inv['id']}/extract", headers=as_("supplier")).json()["extraction"]
    assert ex["qr_found"] and ex["normalized"]["total_minor"] == 1_000_000_000  # deterministic: FBR QR
    n = ex["normalized"]
    fields = {"supplier_name": "Demo Textiles (Pvt) Ltd", "supplier_ntn": n["supplier_ntn"], "buyer_name": "Demo Retail Co.",
              "buyer_ntn": n["buyer_ntn"], "invoice_number": ex["fields"]["invoice_number"]["value"], "fbr_invoice_number": n["fbr_invoice_number"],
              "invoice_date": n["invoice_date"], "due_date": n["due_date"], "currency": "PKR", "subtotal_minor": n["subtotal_minor"],
              "tax_minor": n["tax_minor"], "total_minor": n["total_minor"]}
    out = client.post(f"/api/invoices/{inv['id']}/confirm", headers=as_("supplier"), json=fields).json()
    assert out["outcome"] == "NO_MATCH"
    pending = client.get("/api/buyer/pending", headers=as_("buyer")).json()
    token = next(p["token"] for p in pending if p["case_id"] == out["case"]["id"])
    info = client.get(f"/api/ack/{token}").json()
    assert info["total_minor"] == 1_000_000_000 and not info["answered"]
    assert client.post(f"/api/ack/{token}", json={"decision": "MAYBE"}).status_code == 422
    assert client.post(f"/api/ack/{token}", json={"decision": "CONFIRM"}).status_code == 200
    assert client.post(f"/api/ack/{token}", json={"decision": "CONFIRM"}).status_code == 409  # cannot answer twice
    case = client.get(f"/api/cases/{out['case']['id']}", headers=as_("supplier")).json()
    assert case["buyer_ack"]["ack"]["decision"] == "CONFIRM"
    # other orgs cannot see the supplier's case
    assert client.get(f"/api/cases/{out['case']['id']}", headers=as_("bank_c")).status_code == 404


# ───────────────────────────── webhooks ─────────────────────────────
def test_n8n_webhook_requires_shared_secret(client):
    r = client.post("/api/webhooks/whatsapp-ack", json={"token": "x", "decision": "CONFIRM"}, headers={"X-VerityFlow-Secret": "wrong"})
    assert r.status_code == 401


def test_whatsapp_webhook_verifies_meta_signature(client):
    from app.config import get_settings
    s = get_settings()
    s.whatsapp_app_secret, s.whatsapp_verify_token = "app-secret", "verify-me"
    try:
        body = json.dumps({"entry": []}).encode()
        assert client.post("/api/webhooks/whatsapp", content=body, headers={"x-hub-signature-256": "sha256=" + "0" * 64}).status_code == 401
        sig = "sha256=" + hmac.new(b"app-secret", body, hashlib.sha256).hexdigest()
        assert client.post("/api/webhooks/whatsapp", content=body, headers={"x-hub-signature-256": sig}).status_code == 200
        ok = client.get("/api/webhooks/whatsapp", params={"hub.mode": "subscribe", "hub.verify_token": "verify-me", "hub.challenge": "42"})
        assert ok.status_code == 200 and ok.text == "42"
        assert client.get("/api/webhooks/whatsapp", params={"hub.mode": "subscribe", "hub.verify_token": "nope", "hub.challenge": "1"}).status_code == 403
    finally:
        s.whatsapp_app_secret, s.whatsapp_verify_token = "", ""


# ───────────────────────────── demo tooling ─────────────────────────────
def test_fresh_invoice_generation_and_download(client):
    n = client.post("/api/demo/fresh-invoice").json()["n"]
    assert client.get("/api/demo/fresh-invoice/latest").json()["n"] == n
    pdf = client.get(f"/api/demo/fresh-invoice/{n}/classic")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    assert client.get(f"/api/demo/fresh-invoice/{n}/evil").status_code == 404


def test_progress_and_admin_reset(client):
    p = client.get("/api/demo/progress").json()
    assert set(p) >= {"case", "receivable_id", "allocations", "attack"}
    assert client.post("/api/demo/reset", headers=as_("admin")).json()["ok"] is True
    assert client.get("/api/demo/progress").json()["case"] is None


# ───────────────── governance, verifier console & settlement (spec §15.4, §15.5, FR-FIN-08) ─────────────────
def test_verifier_console_rbac_and_shape(client):
    assert client.get("/api/verifier/console", headers=as_("bank_a")).status_code == 403
    assert client.get("/api/verifier/console", headers=as_("supplier")).status_code == 403
    r = client.get("/api/verifier/console", headers=as_("verifier_ops"))
    assert r.status_code == 200
    body = r.json()
    assert [n["check_type"] for n in body["nodes"]] == [1, 2, 3, 4]
    assert all(n["evidence"] for n in body["nodes"])  # each node lists the minimum evidence it receives
    assert set(body["queues"]) == {"review", "rejected", "pending"}


def test_network_admin_rbac(client):
    assert client.get("/api/network", headers=as_("bank_b")).status_code == 403
    assert client.get("/api/network", headers=as_("verifier_ops")).status_code == 403
    assert client.get("/api/network", headers=as_("auditor")).status_code == 200
    r = client.get("/api/network", headers=as_("admin"))
    assert r.status_code == 200 and r.json()["policy"]["id"] == "VF-BASE-1"


def test_only_settlement_actor_can_record_repayment(client):
    body = {"bank": "bank_a", "amount_minor": 100_00, "reference": "BUYER-PAY-1"}
    for who in ("bank_a", "bank_b", "supplier", "buyer", "verifier_ops", "auditor"):
        assert client.post("/api/receivables/0xabc/repayments", json=body, headers=as_(who)).status_code == 403
    # validation: positive integer amount, known bank, non-trivial reference
    assert client.post("/api/receivables/0xabc/repayments", json={**body, "amount_minor": 0}, headers=as_("admin")).status_code == 422
    assert client.post("/api/receivables/0xabc/repayments", json={**body, "bank": "bank_z"}, headers=as_("admin")).status_code == 422
    # no chain in this suite: the admin request is authorized but refused cleanly (contract is the authority)
    assert client.post("/api/receivables/0xabc/repayments", json=body, headers=as_("admin")).status_code == 503
