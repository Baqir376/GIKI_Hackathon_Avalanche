"""Attack Mode: a scripted adversary runs real attacks against the live system (API + contract)
on a fresh sandbox receivable. Each attack records which control stopped it, with on-chain evidence.
"""
from __future__ import annotations

import json
import secrets
import threading
import time
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor

from eth_account import Account

from app.chain.client import get_chain
from app.config import get_settings
from app.crypto.eip712 import policy_bytes32, sign_attestation
from app.domain.commitment import new_bytes32
from app.domain.models import CaseStatus, InvoiceFields, MatchOutcome
from app.services import access, demo, financing, workflow
from app.store import get_store

PKR = 100
_lock = threading.Lock()


def _fbr_number() -> str:
    return f"{demo.SUPPLIER_NTN.replace('-', '')}DI{int(time.time() * 1000)}{uuid.uuid4().hex[:4].upper()}"


def _register_fbr(fields: dict) -> None:
    path = get_settings().data_dir / "reference" / "fbr_registry.json"
    reg = json.loads(path.read_text()) if path.exists() else {}
    reg[fields["fbr_invoice_number"]] = {"seller_ntn": fields["supplier_ntn"], "buyer_ntn": fields["buyer_ntn"],
                                         "total_minor": fields["total_minor"], "invoice_date": fields["invoice_date"],
                                         "status": "VALID", "synthetic": True}
    path.write_text(json.dumps(reg, indent=1))


SANDBOX_BUYER_NTN = "1111111-1"  # dedicated sandbox counterparty: attack runs never collide with the real demo pair


def _ensure_sandbox_buyer() -> None:
    """Authorize the sandbox buyer's (custodial demo) ack key in the buyer-evidence verifier's registry. Idempotent."""
    from app.crypto.eip712 import address_of
    from app.domain.normalize import normalize_ntn
    path = get_settings().data_dir / "reference" / "buyer_registry.json"
    reg = json.loads(path.read_text()) if path.exists() else {}
    reg[normalize_ntn(SANDBOX_BUYER_NTN)] = address_of(get_settings().buyer_custodial_private_key)
    path.write_text(json.dumps(reg))


def _sandbox_fields(total_pkr: int | None = None) -> InvoiceFields:
    # Random, well-separated amount per run so repeated runs don't trip the fuzzy (+/-1%) duplicate rule.
    total_pkr = total_pkr or 2_000_000 + secrets.randbelow(4800) * 10_000
    total = total_pkr * PKR
    tax = total * 18 // 118
    f = InvoiceFields(
        supplier_name="Demo Textiles (Pvt) Ltd", supplier_ntn=demo.SUPPLIER_NTN, buyer_name="Sandbox Buyer Ltd",
        buyer_ntn=SANDBOX_BUYER_NTN, invoice_number=f"SBX-{uuid.uuid4().hex[:6].upper()}",
        fbr_invoice_number=_fbr_number(), invoice_date=time.strftime("%Y-%m-%d"),
        due_date=time.strftime("%Y-%m-%d", time.localtime(time.time() + 30 * 86400)), currency="PKR",
        subtotal_minor=total - tax, tax_minor=tax, total_minor=total,
    )
    _register_fbr(f.model_dump())
    return f


def _new_invoice(user: dict, fields: InvoiceFields) -> str:
    inv_id = f"inv_{uuid.uuid4().hex[:12]}"
    get_store().put("invoices", {"id": inv_id, "org_id": user["org_id"], "status": "EXTRACTED", "sandbox": True,
                                 "filename": "attack-sandbox.json", "extraction": {"normalized": fields.model_dump()}})
    return inv_id


def _submit(user: dict, fields: InvoiceFields, buyer_decision: str | None = "CONFIRM") -> dict:
    out = workflow.confirm_invoice(user, _new_invoice(user, fields), fields)
    if out["outcome"] != MatchOutcome.NO_MATCH:
        return out
    case = out["case"]
    if buyer_decision:
        workflow.buyer_respond(case["ack_token"], buyer_decision, "attack_sandbox")
    return {"outcome": "CASE", "case": workflow.run_verification(case["id"])}


def _ev(tx: dict | None) -> dict:
    if not tx:
        return {}
    return {k: tx.get(k) for k in ("tx_hash", "explorer_url", "error_name", "message", "onchain")}


def start_run() -> dict:
    run = {"id": f"atk_{uuid.uuid4().hex[:10]}", "status": "RUNNING", "steps": [], "started_at": time.time()}
    get_store().put("attack_runs", run)
    threading.Thread(target=_run, args=(run,), daemon=True).start()
    return run


def _run(run: dict) -> None:
    with _lock:
        store = get_store()

        def step(key: str, title: str, attack: str, control: str, fn):
            t0 = time.monotonic()
            entry = {"key": key, "title": title, "attack": attack, "control": control, "status": "RUNNING"}
            run["steps"].append(entry)
            store.put("attack_runs", run)
            try:
                blocked, detail, evidence = fn()
                entry.update(status="BLOCKED" if blocked else "NOT_BLOCKED", detail=detail, evidence=evidence)
            except Exception as exc:  # report, never hide
                entry.update(status="ERROR", detail=f"{type(exc).__name__}: {exc}",
                             trace=traceback.format_exc()[-800:])
            entry["ms"] = int((time.monotonic() - t0) * 1000)
            store.put("attack_runs", run)

        supplier = demo.user("supplier")
        bank_a, bank_b, bank_c = demo.user("bank_a"), demo.user("bank_b"), demo.user("bank_c")
        s = get_settings()
        chain = get_chain()

        # ── setup: a fresh verified sandbox receivable (PKR 10M, 80% => 8M capacity)
        _ensure_sandbox_buyer()
        base = _sandbox_fields()
        setup = _submit(supplier, base)
        case = setup.get("case", {})
        if case.get("status") != CaseStatus.REGISTERED:
            run.update(status="SETUP_FAILED", detail={"case_status": case.get("status"), "reasons": case.get("reasons")})
            store.put("attack_runs", run)
            return
        rid = case["receivable_id"]
        run["receivable_id"] = rid
        store.put("attack_runs", run)

        def a1():
            alt = base.model_copy(update={"invoice_number": base.invoice_number.lower().replace("-", " / ")})
            out = workflow.confirm_invoice(bank_b, _new_invoice(bank_b, alt), alt)
            return out["outcome"] == MatchOutcome.EXACT_MATCH, \
                f"Matched existing receivable {str(out.get('receivable_id'))[:12]}…; no second record created.", {}
        step("reformatted_duplicate", "Same invoice, different PDF & number formatting",
             "Submit the already-financed invoice to another bank with reformatted invoice number",
             "Canonical normalization + HMAC commitment", a1)

        def a2():
            alt = base.model_copy(update={"invoice_number": "NEW-" + uuid.uuid4().hex[:5]})
            out = workflow.confirm_invoice(bank_c, _new_invoice(bank_c, alt), alt)
            return out["outcome"] == MatchOutcome.EXACT_MATCH, \
                "FBR digital-invoice number is the identity anchor; renumbering doesn't create a new receivable.", {}
        step("renumbered", "Renumber the invoice", "Change the supplier's own invoice number to evade matching",
             "FBR invoice number as canonical identity", a2)

        def a3():
            alt = base.model_copy(update={"fbr_invoice_number": None, "invoice_number": "STRIP-" + uuid.uuid4().hex[:4]})
            out = _submit(supplier, alt)
            c = out.get("case", {})
            return c.get("status") not in (CaseStatus.REGISTERED,), \
                f"Case {c.get('status')}: {', '.join(c.get('reasons', [])[:3])}", {}
        step("strip_fbr", "Remove the FBR number", "Submit the same invoice without its FBR number",
             "Invoice verifier requires FBR record + duplicate matcher fuzzy check", a3)

        def a4():
            attacker = Account.create()
            subj = {"receivable_id": new_bytes32(), "commitment": new_bytes32(), "verified_value": 50_000_000 * PKR}
            now = chain.now()
            atts = []
            for ct in (1, 2, 3, 4):
                a = {**subj, "check_type": ct, "result": 1, "evidence_hash": new_bytes32(),
                     "policy_version": policy_bytes32(s.policy_version), "issued_at": now - 5, "expires_at": now + 3600}
                a["signature"] = sign_attestation(a, attacker.key.hex())
                atts.append(a)
            params = {**subj, "currency": "PKR", "face_value": subj["verified_value"], "advance_rate_bps": 8000}
            tx = chain.register_receivable(params, atts, [a["signature"] for a in atts], s.registrar_private_key,
                                           force_onchain=True)
            return (not tx.ok and tx.error_name == "UnauthorizedVerifier"), tx.message, _ev(tx.to_dict())
        step("forged_verifier", "Forge verifier signatures",
             "Fraudster runs their own 'verifier' and signs a PKR 50M fake invoice",
             "On-chain EIP-712 check against the verifier registry", a4)

        def a5():
            f2 = _sandbox_fields()
            out = workflow.confirm_invoice(supplier, _new_invoice(supplier, f2), f2)
            c = out["case"]
            workflow.buyer_respond(c["ack_token"], "CONFIRM", "attack_sandbox")
            c = store.get("verification_cases", c["id"])
            inv = store.get("invoices", c["invoice_id"])
            subj = {"receivable_id": c["receivable_id"], "commitment": c["commitment"], "verified_value": c["verified_value"]}
            payloads = workflow._payloads(c, inv)
            atts = [workflow._call_verifier(int(k), subj, p) for k, p in payloads.items()]
            params = {**subj, "currency": "PKR", "face_value": c["face_value"] * 5,
                      "verified_value": c["verified_value"] * 5, "advance_rate_bps": 8000}
            tx = chain.register_receivable(params, atts, [a["signature"] for a in atts], s.registrar_private_key,
                                           force_onchain=True)
            return (not tx.ok and tx.error_name == "AttestationSubjectMismatch"), tx.message, _ev(tx.to_dict())
        step("inflate_value", "Inflate the value after verification",
             "Take genuine verifier signatures for one value and register the invoice at 5x that value",
             "Attestations bind the exact verified value", a5)

        race_key = f"race-{uuid.uuid4().hex[:6]}"

        def a6():
            cap = chain.receivable(rid)["eligible_capacity"]
            financing.reserve(bank_a, rid, cap * 5 // 8, 3600, f"atk-a-{uuid.uuid4().hex[:6]}")
            remaining = chain.receivable(rid)["available"]
            ask = remaining * 2 // 3  # each request fits alone; both together exceed what's left -> exactly one must win
            with ThreadPoolExecutor(2) as pool:
                fb = pool.submit(financing.reserve, bank_b, rid, ask, 3600, race_key, True)
                fc = pool.submit(financing.reserve, bank_c, rid, ask, 3600, race_key, True)
                rb, rc = fb.result(), fc.result()
            oks = [r for r in (rb, rc) if r["ok"]]
            loser = next((r for r in (rb, rc) if not r["ok"]), None)
            r = chain.receivable(rid)
            invariant = r["reserved"] + r["allocated"] <= r["eligible_capacity"]
            return (len(oks) == 1 and invariant), \
                f"One request won; the other: {loser['message'] if loser else 'n/a'} Invariant holds: {invariant}.", \
                _ev(loser)
        step("race", "Two banks race for the last capacity",
             "Bank B and Bank C each request 2/3 of the remaining capacity at the same moment",
             "Atomic check-and-reserve inside one contract transaction", a6)

        def a7():
            winner = next(r for r in store.find("reservations", receivable_id=rid) if r["idempotency_key"] == race_key)
            winner_user = demo.user(winner["org_id"])
            out = financing.reserve(winner_user, rid, 1, 3600, race_key, True)
            return (not out["ok"] and out["error_name"] == "ReservationIdUsed"), out["message"], _ev(out)
        step("replay", "Replay a reservation request", "Resend the winning bank's request with the same request ID",
             "Idempotency key -> unique on-chain reservation ID", a7)

        def a8():
            winner = next(r for r in store.find("reservations", receivable_id=rid) if r["idempotency_key"] == race_key)
            thief = "bank_c" if winner["org_id"] != "bank_c" else "bank_b"
            tx = chain.send(chain.contract.functions.finalizeReservation(bytes.fromhex(winner["id"][2:])),
                            demo.bank_key(thief), force_onchain=True)
            return (not tx.ok and tx.error_name == "NotReservationOwner"), tx.message, _ev(tx.to_dict())
        step("hijack", "Finalize another bank's reservation",
             "A rival bank bypasses the API and calls the contract directly",
             "Contract-level ownership check (defense in depth)", a8)

        def a9():
            try:
                access.read_private_notes(bank_b, "bank_a")
                return False, "Bank B could read Bank A's private notes!", {}
            except access.AccessDenied as exc:
                return True, f"Denied and audited: {exc}.", {}
        step("data_peek", "Peek at a rival bank's private data",
             "Bank B requests Bank A's internal credit score and account summary",
             "Org-scoped API + Supabase row-level security", a9)

        run["status"] = "DONE"
        run["blocked"] = sum(1 for x in run["steps"] if x["status"] == "BLOCKED")
        run["total"] = len(run["steps"])
        run["finished_at"] = time.time()
        store.put("attack_runs", run)
