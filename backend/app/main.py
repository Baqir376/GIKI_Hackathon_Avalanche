"""VerityFlow orchestrator API."""
from __future__ import annotations

import logging
import pathlib
import time
import uuid
from contextlib import asynccontextmanager

import httpx
from fastapi import BackgroundTasks, Depends, FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field

from app.chain.client import get_chain
from app.config import get_settings
from app.domain.models import InvoiceFields
from app.domain.normalize import NormalizationError
from app.extraction import groq_client
from app.extraction.extractor import extract_invoice
from app.services import access, assistant, attack, demo, financing, governance, whatsapp, workflow
from app.services.events import log_event
from app.services.indexer import Indexer
from app.store import get_store

logging.basicConfig(level=logging.INFO)
settings = get_settings()
indexer = Indexer(interval=2.0 if settings.chain_id == 31337 else 4.0)  # gentler on public RPCs
MAX_UPLOAD = 10 * 1024 * 1024
ALLOWED = {"application/pdf": b"%PDF", "image/png": b"\x89PNG", "image/jpeg": b"\xff\xd8\xff"}


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not get_store().find("users"):
        demo.seed()
    demo.restore_reference_data()
    indexer.start()
    yield
    indexer.stop_flag.set()


app = FastAPI(title="VerityFlow API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins.split(","), allow_methods=["*"],
                   allow_headers=["*"])


@app.exception_handler(workflow.WorkflowError)
@app.exception_handler(financing.FinancingError)
async def domain_error(_: Request, exc):
    return JSONResponse({"detail": str(exc)}, status_code=exc.status)


@app.exception_handler(NormalizationError)
async def normalization_error(_: Request, exc: NormalizationError):
    return JSONResponse({"detail": f"Invalid field: {exc}"}, status_code=422)


@app.exception_handler(access.AccessDenied)
async def access_denied(_: Request, exc: access.AccessDenied):
    return JSONResponse({"detail": str(exc), "audited": True}, status_code=403)


# ───────────────────────────── auth ─────────────────────────────
def current_user(x_demo_user: str | None = Header(default=None)) -> dict:
    """Hackathon demo auth: role switcher sends X-Demo-User. Production: Supabase Auth JWT -> users table."""
    if not settings.demo_auth:
        raise HTTPException(501, "configure Supabase Auth for non-demo deployments")
    u = demo.user(x_demo_user or "")
    if not u:
        raise HTTPException(401, "unknown user")
    return u


def require_role(*roles: str):
    def dep(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, f"requires role {roles}")
        return user
    return dep


# ───────────────────────────── health / demo ─────────────────────
_STARTED = time.time()


@app.get("/api/live")
def live():
    """Liveness for the host's health checker: no network calls, always fast. Also reports uptime and
    memory of every process in the container (Linux /proc), to tell a sleep/restart from an out-of-memory kill."""
    out = {"ok": True, "uptime_s": round(time.time() - _STARTED)}
    procs = pathlib.Path("/proc")
    if procs.exists():
        mem = {}
        for d in procs.iterdir():
            try:
                status = (d / "status").read_text()
            except (OSError, ValueError):
                continue
            fields = dict(line.split(":", 1) for line in status.splitlines() if ":" in line)
            if "VmRSS" in fields:
                mem[f"{d.name}:{fields['Name'].strip()}"] = int(fields["VmRSS"].split()[0]) // 1024
        out["rss_mb"] = mem
        out["rss_total_mb"] = sum(mem.values())
    return out


@app.get("/api/health")
def health():
    chain = get_chain()
    out = {"chain": {"enabled": chain.enabled, "rpc": settings.chain_rpc_url, "chain_id": settings.chain_id,
                     "registry": settings.registry_address},
           "indexer": {"healthy": indexer.healthy, "last_block": indexer.last_block},
           "groq": bool(settings.groq_api_key), "groq_rate_limited": groq_client.model_status(), "whatsapp": "direct" if whatsapp.enabled() else ("n8n" if settings.n8n_buyer_ack_webhook else "off"),
           "verifiers": {}}
    for ct, url in settings.verifier_urls.items():
        try:
            out["verifiers"][ct] = httpx.get(f"{url}/health", timeout=2).json()
        except httpx.HTTPError:
            out["verifiers"][ct] = {"ok": False}
    if chain.enabled:
        try:
            out["chain"]["block"] = chain.block_number()
        except Exception as exc:
            out["chain"]["error"] = str(exc)[:200]
    return out


@app.get("/api/stats")
def stats():
    """Public, aggregate-only numbers for the landing page (no per-bank or per-customer data)."""
    store = get_store()
    res = store.find("reservations")
    runs = store.find("attack_runs")
    last = next((r for r in reversed(runs) if r.get("status") == "DONE"), None)
    rejected = [e for e in store.find("events") if e.get("type") == "RESERVATION_REJECTED" and (e.get("data") or {}).get("onchain")]
    return {
        "receivables": len(store.find("receivables")),
        "financed_minor": sum(r["amount"] for r in res if r.get("status") == "FINALIZED"),
        "allocations": sum(1 for r in res if r.get("status") == "FINALIZED"),
        "rejected_onchain": len(rejected),
        "attacks_blocked": last.get("blocked") if last else None,
        "attacks_total": last.get("total") if last else None,
        "signatures": len(store.find("attestations")),
    }


@app.get("/api/demo/progress")
def demo_progress():
    """Where the guided demo flow stands (latest non-sandbox case). Aggregate-only: no private bank data."""
    store = get_store()
    cases = [c for c in store.find("verification_cases") if not c.get("sandbox")]
    case = cases[-1] if cases else None
    out: dict = {"case": None, "receivable_id": None, "allocations": {}, "bank_c_rejected": False, "duplicate_linked": False,
                 "attack": None}
    if case:
        out["case"] = {"id": case["id"], "status": case["status"], "stage": case.get("stage"),
                       "buyer_answered": bool(case.get("buyer_ack")), "reasons": case.get("reasons", [])[:3]}
        rid = case["receivable_id"] if case["status"] == "REGISTERED" else case.get("existing_receivable_id")
        out["receivable_id"] = rid
        if rid:
            for r in store.find("reservations", receivable_id=rid):
                if r.get("status") == "FINALIZED":
                    out["allocations"][r["org_id"]] = out["allocations"].get(r["org_id"], 0) + r["amount"]
            ev = store.find("events", receivable_id=rid)
            out["bank_c_rejected"] = any(e["type"] == "RESERVATION_REJECTED" and e.get("org_id") == "bank_c" for e in ev)
            out["duplicate_linked"] = any(e["type"] == "DUPLICATE_DETECTED" for e in ev)
    runs = store.find("attack_runs")
    if runs:
        out["attack"] = {"status": runs[-1].get("status"), "blocked": runs[-1].get("blocked"), "total": runs[-1].get("total")}
    return out


@app.post("/api/demo/fresh-invoice")
def fresh_invoice():
    """Generate a brand-new synthetic PKR 10M invoice pair (new FBR number) so every demo run starts clean."""
    import secrets
    import sys
    from datetime import date, timedelta

    from app.config import ROOT
    sys.path.insert(0, str(ROOT / "scripts"))
    import make_invoices as mk  # noqa: PLC0415

    n = int(time.time()) % 1_000_000
    today = date.today()
    inv = mk.make_invoice({"supplier": mk.SUPPLIER, "buyer": mk.BUYER, "number_a": f"INV-{today.year}-{n:06d}",
                           "number_b": f"inv {today.year}/{n}", "fbr": f"12345678DI{int(time.time() * 1000)}{10 + secrets.randbelow(90)}",
                           "date": today, "due": today + timedelta(days=30), "po": f"PO-{10000 + secrets.randbelow(90000)}",
                           "total": 10_000_000_00})
    folder = settings.data_dir / "demo_invoices"
    folder.mkdir(parents=True, exist_ok=True)
    mk.draw_classic(inv, folder / f"{n}_classic.pdf")
    mk.draw_modern(inv, folder / f"{n}_modern.pdf")
    mk.draw_classic(mk.make_invoice(dict(inv), total_printed=12_000_000_00), folder / f"{n}_forged.pdf")
    reg_path = settings.data_dir / "reference" / "fbr_registry.json"
    import json as _json
    reg = _json.loads(reg_path.read_text()) if reg_path.exists() else {}
    reg[inv["fbr"]] = mk.registry_entry(inv)
    reg_path.parent.mkdir(parents=True, exist_ok=True)
    reg_path.write_text(_json.dumps(reg, indent=1))
    get_store().put("events", {"id": f"_fbr_{inv['fbr']}", "type": "_state",
                               "data": {"fbr": inv["fbr"], "entry": reg[inv["fbr"]]}})  # survives container restarts
    get_store().put("events", {"id": "_fresh_invoice", "type": "_state", "data": {"n": n}})
    return {"n": n, "invoice_number": inv["number_a"], "fbr": inv["fbr"]}


@app.get("/api/demo/fresh-invoice/latest")
def fresh_invoice_latest():
    row = get_store().get("events", "_fresh_invoice")
    n = row["data"]["n"] if row else None
    if n is not None and not (settings.data_dir / "demo_invoices" / f"{n}_classic.pdf").exists():
        n = None  # PDFs live on the container disk, which a restart wipes: the client generates a new pair
    return {"n": n}


@app.get("/api/demo/fresh-invoice/{n}/{kind}")
def fresh_invoice_file(n: int, kind: str):
    from fastapi.responses import FileResponse
    if kind not in ("classic", "modern", "forged"):
        raise HTTPException(404)
    path = settings.data_dir / "demo_invoices" / f"{n}_{kind}.pdf"
    if not path.exists():
        raise HTTPException(404, "generate a fresh invoice first")
    return FileResponse(path, media_type="application/pdf", filename=f"verityflow_invoice_{n}_{kind}.pdf")


@app.get("/api/demo/users")
def demo_users():
    return {"users": demo.USERS, "orgs": [{k: v for k, v in o.items() if k != "key"} for o in demo.ORGS]}


@app.get("/api/me")
def me(user: dict = Depends(current_user)):
    return {**user, "org": demo.org(user["org_id"])}


@app.post("/api/demo/reset")
def reset(_: dict = Depends(require_role("NETWORK_ADMIN"))):
    get_store().delete_all()
    demo.seed()
    try:
        httpx.post(f"{settings.verifier_duplicate_url}/reset", timeout=5)
    except httpx.HTTPError:
        pass
    get_store().put("events", {"id": "_indexer_state", "type": "_state",
                               "data": {"last_block": indexer.last_block or 0}})
    return {"ok": True}


# ───────────────────────────── invoices ──────────────────────────
@app.post("/api/invoices/upload")
async def upload_invoice(file: UploadFile = File(...),
                         user: dict = Depends(require_role("SUPPLIER_USER", "BANK_OFFICER"))):
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "file too large (max 10MB)")
    mime = next((m for m, magic in ALLOWED.items() if data.startswith(magic)), None)
    if not mime:
        raise HTTPException(415, "only PDF, PNG or JPG invoices are accepted")
    inv_id = f"inv_{uuid.uuid4().hex[:12]}"
    path = settings.data_dir / "documents" / user["org_id"] / f"{inv_id}"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)  # private, off-chain, org-partitioned
    inv = get_store().put("invoices", {"id": inv_id, "org_id": user["org_id"], "status": "UPLOADED",
                                       "filename": file.filename, "mime": mime, "size": len(data),
                                       "uploaded_by": user["id"]})
    log_event("INVOICE_UPLOADED", actor=user["id"], org_id=user["org_id"], data={"invoice_id": inv_id})
    return inv


def _own_invoice(user: dict, invoice_id: str) -> dict:
    inv = get_store().get("invoices", invoice_id)
    if not inv or inv["org_id"] != user["org_id"]:
        raise HTTPException(404, "invoice not found")
    return inv


@app.post("/api/invoices/{invoice_id}/extract")
def extract(invoice_id: str, user: dict = Depends(require_role("SUPPLIER_USER", "BANK_OFFICER"))):
    inv = _own_invoice(user, invoice_id)
    data = (settings.data_dir / "documents" / user["org_id"] / invoice_id).read_bytes()
    result = extract_invoice(data, inv["mime"])
    run_id = f"ai_{uuid.uuid4().hex[:12]}"
    get_store().put("ai_runs", {"id": run_id, "org_id": user["org_id"], "invoice_id": invoice_id,
                                "runs": result["ai_runs"], "warnings": result["warnings"],
                                "fields": {k: {"value": v["value"], "confidence": v["confidence"]}
                                           for k, v in result["fields"].items()}, "ts": time.time()})
    inv.update(status="EXTRACTED", extraction=result, ai_run_id=run_id)
    get_store().put("invoices", inv)
    log_event("INVOICE_EXTRACTED", actor=user["id"], org_id=user["org_id"],
              data={"invoice_id": invoice_id, "needs_review": result["needs_review"], "ms": result["duration_ms"]})
    return inv


@app.get("/api/invoices/{invoice_id}/preview")
def invoice_preview(invoice_id: str, user: dict = Depends(current_user)):
    """First page as PNG for the extraction 'X-ray' view. Org-scoped like the document itself."""
    from fastapi.responses import Response

    from app.extraction.document import read_document
    inv = _own_invoice(user, invoice_id)
    cache = settings.data_dir / "documents" / user["org_id"] / f"{invoice_id}.preview.png"
    if not cache.exists():
        data = (settings.data_dir / "documents" / user["org_id"] / invoice_id).read_bytes()
        cache.write_bytes(read_document(data, inv["mime"]).images_png[0])
    return Response(cache.read_bytes(), media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@app.get("/api/invoices")
def list_invoices(user: dict = Depends(current_user)):
    return get_store().find("invoices", org_id=user["org_id"])


@app.get("/api/invoices/{invoice_id}")
def get_invoice(invoice_id: str, user: dict = Depends(current_user)):
    return _own_invoice(user, invoice_id)


@app.post("/api/invoices/{invoice_id}/confirm")
def confirm(invoice_id: str, fields: InvoiceFields,
            user: dict = Depends(require_role("SUPPLIER_USER", "BANK_OFFICER"))):
    return workflow.confirm_invoice(user, invoice_id, fields)


# ───────────────────────────── verification ──────────────────────
def _case_view(case: dict) -> dict:
    atts = get_store().find("attestations", case_id=case["id"])
    return {**{k: v for k, v in case.items() if k != "ack_token"}, "attestations": atts}


@app.get("/api/cases")
def list_cases(user: dict = Depends(current_user)):
    store = get_store()
    cases = store.find("verification_cases") if user["role"] in ("VERIFIER_NODE", "NETWORK_ADMIN", "AUDITOR") \
        else store.find("verification_cases", org_id=user["org_id"])
    return [_case_view(c) for c in cases]


@app.get("/api/cases/{case_id}")
def get_case(case_id: str, user: dict = Depends(current_user)):
    case = get_store().get("verification_cases", case_id)
    if not case or (case["org_id"] != user["org_id"]
                    and user["role"] not in ("VERIFIER_NODE", "NETWORK_ADMIN", "AUDITOR")):
        raise HTTPException(404, "case not found")
    return _case_view(case)


@app.post("/api/cases/{case_id}/run")
def rerun(case_id: str, user: dict = Depends(current_user)):
    case = get_case(case_id, user)
    return _case_view(workflow.run_verification(case["id"]))


# ───────────────────────────── buyer acknowledgment ──────────────
@app.get("/api/ack/{token}")
def ack_info(token: str):
    case = next((c for c in get_store().find("verification_cases") if c.get("ack_token") == token), None)
    if not case:
        raise HTTPException(404, "unknown link")
    f = get_store().get("invoices", case["invoice_id"])["confirmed_fields"]
    return {"supplier_name": f["supplier_name"], "buyer_name": f["buyer_name"], "invoice_number": f["invoice_number"],
            "invoice_date": f["invoice_date"], "due_date": f["due_date"], "total_minor": f["total_minor"],
            "currency": f["currency"], "answered": bool(case.get("buyer_ack")),
            "decision": (case.get("buyer_ack") or {}).get("ack", {}).get("decision")}


class AckBody(BaseModel):
    decision: str = Field(pattern="^(CONFIRM|DISPUTE)$")


def _ack_and_verify(token: str, decision: str, channel: str, bg: BackgroundTasks) -> dict:
    case = workflow.buyer_respond(token, decision, channel)
    bg.add_task(workflow.run_verification, case["id"])
    return {"ok": True, "case_id": case["id"], "decision": decision}


@app.post("/api/ack/{token}")
def ack_submit(token: str, body: AckBody, bg: BackgroundTasks):
    return _ack_and_verify(token, body.decision, "web_link", bg)


class WhatsAppAck(BaseModel):
    token: str
    decision: str = Field(pattern="^(CONFIRM|DISPUTE)$")
    from_phone: str | None = None


@app.post("/api/webhooks/whatsapp-ack")
def whatsapp_ack(body: WhatsAppAck, bg: BackgroundTasks, x_verityflow_secret: str = Header(default="")):
    if x_verityflow_secret != settings.n8n_shared_secret:
        raise HTTPException(401, "bad webhook secret")
    return _ack_and_verify(body.token, body.decision, "whatsapp", bg)


@app.get("/api/webhooks/whatsapp")
def whatsapp_verify(request: Request):
    """Meta webhook verification handshake."""
    q = request.query_params
    if q.get("hub.mode") == "subscribe" and settings.whatsapp_verify_token \
            and q.get("hub.verify_token") == settings.whatsapp_verify_token:
        return PlainTextResponse(q.get("hub.challenge", ""))
    raise HTTPException(403, "verification failed")


@app.post("/api/webhooks/whatsapp")
async def whatsapp_inbound(request: Request, bg: BackgroundTasks):
    """Direct WhatsApp Cloud API webhook: buyer tapped Confirm/Dispute. Always 200 so Meta doesn't retry-storm."""
    raw = await request.body()
    if not whatsapp.verify_signature(raw, request.headers.get("x-hub-signature-256")):
        raise HTTPException(401, "bad signature")
    import json as _json
    handled = []
    for reply in whatsapp.parse_replies(_json.loads(raw or b"{}")):
        try:
            handled.append(_ack_and_verify(reply["token"], reply["decision"], "whatsapp", bg))
        except workflow.WorkflowError as exc:
            handled.append({"ok": False, "error": str(exc)})
    return {"ok": True, "handled": handled}


@app.get("/api/buyer/pending")
def buyer_pending(user: dict = Depends(require_role("BUYER_USER"))):
    out = []
    for c in get_store().find("verification_cases"):
        if c.get("stage") == "AWAITING_BUYER_ACK":
            f = get_store().get("invoices", c["invoice_id"])["confirmed_fields"]
            out.append({"case_id": c["id"], "token": c["ack_token"], "supplier_name": f["supplier_name"],
                        "invoice_number": f["invoice_number"], "total_minor": f["total_minor"],
                        "due_date": f["due_date"]})
    return out


# ───────────────────────────── shared registry ───────────────────
def _chain_state(rid: str) -> dict | None:
    try:
        return get_chain().receivable(rid) if get_chain().enabled else None
    except Exception:
        return None


@app.get("/api/receivables")
def list_receivables(_: dict = Depends(current_user)):
    rows = [r for r in get_store().find("receivables")]
    return [{**r, "chain": _chain_state(r["id"])} for r in reversed(rows)]


@app.get("/api/receivables/{rid}")
def get_receivable(rid: str, _: dict = Depends(current_user)):
    store = get_store()
    r = store.get("receivables", rid)
    if not r:
        raise HTTPException(404, "receivable not found")
    case = store.get("verification_cases", r["case_id"])
    atts = [store.get("attestations", a) for a in case["certificate"]["attestation_ids"]]
    merged = {e["id"]: e for e in store.find("events", receivable_id=rid) + store.find("events", case_id=r["case_id"])}
    events = sorted(merged.values(), key=lambda e: e["ts"])  # an event can match both filters: dedupe by id
    return {**r, "chain": _chain_state(rid), "attestations": atts, "events": events,
            "policy": case["policy_id"], "bank_names": {v.lower(): k for k, v in demo.bank_address_map_inv().items()}}


@app.get("/api/receivables/{rid}/capacity")
def capacity(rid: str, user: dict = Depends(current_user)):
    return financing.capacity_view(user, rid)


class FreezeBody(BaseModel):
    reason: str = Field(min_length=3, max_length=200)


@app.post("/api/receivables/{rid}/freeze")
def freeze(rid: str, body: FreezeBody, user: dict = Depends(require_role("NETWORK_ADMIN"))):
    tx = get_chain().freeze(rid, body.reason, settings.admin_private_key)
    log_event("FREEZE_REQUESTED", receivable_id=rid, actor=user["id"], tx_hash=tx.tx_hash, data={"reason": body.reason})
    return tx.to_dict()


@app.post("/api/receivables/{rid}/unfreeze")
def unfreeze(rid: str, body: FreezeBody, user: dict = Depends(require_role("NETWORK_ADMIN"))):
    tx = get_chain().unfreeze(rid, body.reason, settings.admin_private_key)
    log_event("UNFREEZE_REQUESTED", receivable_id=rid, actor=user["id"], tx_hash=tx.tx_hash, data={"reason": body.reason})
    return tx.to_dict()


# ───────────────────────────── financing ─────────────────────────
class ReserveBody(BaseModel):
    receivable_id: str
    amount_pkr: int = Field(gt=0)
    ttl_seconds: int = Field(default=3600, ge=60, le=86400)
    idempotency_key: str = Field(min_length=4, max_length=64)


@app.post("/api/financing/reserve")
def reserve(body: ReserveBody, user: dict = Depends(require_role("BANK_OFFICER"))):
    return financing.reserve(user, body.receivable_id, body.amount_pkr * 100, body.ttl_seconds, body.idempotency_key)


@app.post("/api/financing/{reservation_id}/finalize")
def finalize(reservation_id: str, user: dict = Depends(require_role("BANK_OFFICER"))):
    return financing.finalize(user, reservation_id)


@app.post("/api/financing/{reservation_id}/cancel")
def cancel(reservation_id: str, user: dict = Depends(require_role("BANK_OFFICER"))):
    return financing.cancel(user, reservation_id)


@app.post("/api/financing/{reservation_id}/expire")
def expire(reservation_id: str, user: dict = Depends(current_user)):
    return financing.expire(user, reservation_id)


@app.get("/api/financing/mine")
def my_reservations(user: dict = Depends(require_role("BANK_OFFICER"))):
    return get_store().find("reservations", org_id=user["org_id"])


@app.get("/api/banks/{bank_org}/private")
def bank_private(bank_org: str, user: dict = Depends(current_user)):
    return access.read_private_notes(user, bank_org)


# ───────────────────────────── events / audit ────────────────────
@app.get("/api/events")
def events(receivable_id: str | None = None, limit: int = 100, _: dict = Depends(current_user)):
    rows = get_store().find("events", receivable_id=receivable_id) if receivable_id else get_store().find("events")
    rows = [r for r in rows if r.get("type") != "_state"]
    return rows[-limit:][::-1]


@app.get("/api/audit")
def audit_log(_: dict = Depends(require_role("NETWORK_ADMIN", "AUDITOR"))):
    return get_store().find("audit_log")[::-1][:200]


# ───────────────────────── governance & settlement ─────────────────
@app.get("/api/verifier/console")
def verifier_console(_: dict = Depends(require_role("VERIFIER_NODE", "NETWORK_ADMIN", "AUDITOR"))):
    """Spec §15.4: assigned cases, check types, minimum evidence, signing + key status, review queues."""
    return governance.verifier_console()


@app.get("/api/network")
def network(_: dict = Depends(require_role("NETWORK_ADMIN", "AUDITOR"))):
    """Spec §15.5: institutions, verifier nodes, keys + on-chain roles, policy versions, contract status, revocations."""
    return governance.network_overview()


class RepaymentBody(BaseModel):
    bank: str = Field(pattern="^bank_[abc]$")
    amount_minor: int = Field(gt=0)
    reference: str = Field(min_length=3, max_length=120)


@app.post("/api/receivables/{rid}/repayments")
def record_repayment(rid: str, body: RepaymentBody, user: dict = Depends(require_role("NETWORK_ADMIN"))):
    """FR-FIN-08/09 (simulated settlement): only the authorized settlement actor may record a repayment."""
    try:
        return governance.record_repayment(user, rid, body.bank, body.amount_minor, body.reference)
    except governance.GovernanceError as e:
        raise HTTPException(e.status, str(e))


@app.get("/api/receivables/{rid}/settlement")
def settlement(rid: str, _: dict = Depends(current_user)):
    return governance.settlement_view(rid)


# ───────────────────────────── assistant ─────────────────────────
class ExplainBody(BaseModel):
    case_id: str | None = None
    receivable_id: str | None = None
    language: str = Field(default="en", pattern="^(en|ur)$")


@app.post("/api/assistant/explain")
def assistant_explain(body: ExplainBody, user: dict = Depends(current_user)):
    try:
        if body.case_id:
            get_case(body.case_id, user)  # enforces org scoping
            facts = assistant.facts_for_case(body.case_id)
        elif body.receivable_id:
            facts = assistant.facts_for_receivable(body.receivable_id, user["org_id"])
        else:
            raise HTTPException(422, "case_id or receivable_id required")
    except KeyError:
        raise HTTPException(404, "not found")
    return assistant.explain(facts, body.language)


# ───────────────────────────── attack mode ───────────────────────
@app.post("/api/attack/run")
def attack_run(_: dict = Depends(current_user)):
    return attack.start_run()


@app.get("/api/attack/latest")
def attack_latest(_: dict = Depends(current_user)):
    runs = get_store().find("attack_runs")
    return runs[-1] if runs else None


@app.get("/api/attack/{run_id}")
def attack_get(run_id: str, _: dict = Depends(current_user)):
    run = get_store().get("attack_runs", run_id)
    if not run:
        raise HTTPException(404)
    return run
