"""End-to-end demo scenario against a running stack (python scripts/dev.py).

Supplier uploads PKR 10M invoice -> extraction -> confirm -> buyer ack -> 4 signed checks -> on-chain
registration -> Bank A 5M -> Bank B finds SAME invoice via a different PDF -> 3M -> Bank C 2M rejected
-> privacy boundary -> (optional) Attack Mode.

  python scripts/e2e_demo.py [--api http://127.0.0.1:8000] [--attack]
Exits non-zero if any expectation fails.
"""
from __future__ import annotations

import argparse
import sys
import time
import uuid
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
OK, FAIL = "\033[32m✔\033[0m", "\033[31m✘\033[0m"
failures = 0


def check(cond: bool, msg: str) -> None:
    global failures
    print(f" {OK if cond else FAIL} {msg}")
    if not cond:
        failures += 1


class Client:
    def __init__(self, api: str, user: str):
        self.c = httpx.Client(base_url=api, headers={"X-Demo-User": user}, timeout=120)

    def __getattr__(self, name):
        return getattr(self.c, name)


def confirm_fields(inv: dict) -> dict:
    n = inv["extraction"]["normalized"]
    f = inv["extraction"]["fields"]
    return {
        "supplier_name": n.get("supplier_name") or "Demo Textiles (Pvt) Ltd",  # human fills if AI unavailable
        "supplier_ntn": n["supplier_ntn"], "buyer_name": n.get("buyer_name") or "Demo Retail Co.",
        "buyer_ntn": n["buyer_ntn"], "invoice_number": f["invoice_number"]["value"],
        "fbr_invoice_number": n["fbr_invoice_number"], "invoice_date": n["invoice_date"], "due_date": n["due_date"],
        "currency": n.get("currency") or "PKR", "subtotal_minor": n["subtotal_minor"], "tax_minor": n["tax_minor"],
        "total_minor": n["total_minor"], "po_reference": n.get("po_reference"), "line_items": n.get("line_items", []),
    }


def upload_extract_confirm(cl: Client, pdf: str) -> dict:
    with open(ROOT / "demo-data" / pdf, "rb") as fh:
        inv = cl.post("/api/invoices/upload", files={"file": (pdf, fh, "application/pdf")}).raise_for_status().json()
    inv = cl.post(f"/api/invoices/{inv['id']}/extract").raise_for_status().json()
    r = cl.post(f"/api/invoices/{inv['id']}/confirm", json=confirm_fields(inv))
    r.raise_for_status()
    return r.json()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://127.0.0.1:8000")
    ap.add_argument("--attack", action="store_true")
    ap.add_argument("--fresh", action="store_true", help="use a newly generated invoice pair (needed on a persistent chain like Fuji)")
    ap.add_argument("--reset", action="store_true", help="admin reset of off-chain demo data first (chain history is kept)")
    args = ap.parse_args()
    sup, buyer = Client(args.api, "supplier"), Client(args.api, "buyer")
    a, b, c, admin = (Client(args.api, u) for u in ("bank_a", "bank_b", "bank_c", "admin"))
    PKR = 100
    if args.reset:
        admin.post("/api/demo/reset").raise_for_status()
        print("(off-chain demo data reset; on-chain history kept)")
    inv_a, inv_b = "invoice_A_classic.pdf", "invoice_B_modern.pdf"
    if args.fresh:
        import subprocess
        out = subprocess.run([sys.executable, str(ROOT / "scripts" / "new_demo_invoice.py")], capture_output=True, text=True).stdout
        paths = [l.strip() for l in out.splitlines() if l.strip().endswith(".pdf")]
        inv_a, inv_b = (str(Path(p).relative_to(ROOT / "demo-data")) for p in paths[:2])

    print("\n1. Supplier submits invoice (layout A)")
    out = upload_extract_confirm(sup, inv_a)
    check(out["outcome"] == "NO_MATCH", "new receivable -> verification case created")
    case = out["case"]

    print("2. Buyer acknowledges (WhatsApp / link)")
    token = next(p["token"] for p in buyer.get("/api/buyer/pending").json() if p["case_id"] == case["id"])
    buyer.post(f"/api/ack/{token}", json={"decision": "CONFIRM"}).raise_for_status()

    print("3. Four independent verifiers sign; policy; on-chain registration")
    for _ in range(60):
        case = sup.get(f"/api/cases/{case['id']}").json()
        if case["status"] not in ("PENDING",) and case.get("stage") == "DECIDED":
            break
        time.sleep(1)
    check(case["status"] == "REGISTERED", f"case status = {case['status']} {case.get('reasons')}")
    check(len(case["attestations"]) == 4, f"{len(case['attestations'])} signed attestations")
    if case["status"] != "REGISTERED":
        sys.exit("cannot continue without a registered receivable")
    rid = case["receivable_id"]
    cap =a.get(f"/api/receivables/{rid}/capacity").json()
    check(cap["eligible_capacity"] == 8_000_000 * PKR, "eligible capacity = PKR 8,000,000 (80% of 10M)")

    print("4. Bank A reserves + finalizes PKR 5M")
    r = a.post("/api/financing/reserve", json={"receivable_id": rid, "amount_pkr": 5_000_000,
                                               "idempotency_key": f"A-{uuid.uuid4().hex[:6]}"}).json()
    check(r["ok"], f"reserve tx {r.get('tx_hash', '')[:12]}…")
    r = a.post(f"/api/financing/{r['reservation_id']}/finalize").json()
    check(r["ok"], "finalized")

    print("5. Bank B receives the SAME invoice as a different PDF (layout B, 'inv 2026/42')")
    out = upload_extract_confirm(b, inv_b)
    check(out["outcome"] == "EXACT_MATCH" and out["receivable_id"] == rid, "matched existing receivable; no duplicate created")
    r = b.post("/api/financing/reserve", json={"receivable_id": rid, "amount_pkr": 3_000_000,
                                               "idempotency_key": f"B-{uuid.uuid4().hex[:6]}"}).json()
    check(r["ok"], "Bank B reserved PKR 3M")
    check(b.post(f"/api/financing/{r['reservation_id']}/finalize").json()["ok"], "Bank B finalized")

    print("6. Bank C requests PKR 2M")
    r = c.post("/api/financing/reserve", json={"receivable_id": rid, "amount_pkr": 2_000_000,
                                               "idempotency_key": f"C-{uuid.uuid4().hex[:6]}"}).json()
    check(not r["ok"] and r["error_name"] == "InsufficientCapacity", r.get("message", ""))
    check(r.get("onchain") is True, "rejection recorded as a reverted on-chain tx")
    cap = a.get(f"/api/receivables/{rid}/capacity").json()
    check(cap["available"] == 0 and cap["allocated"] == 8_000_000 * PKR, "allocated 8M, available 0")
    check(cap["own"]["allocated"] == 5_000_000 * PKR and cap["others"]["allocated"] == 3_000_000 * PKR,
          "Bank A sees own 5M + others 3M (aggregated)")

    print("7. Forged invoice (printed total altered)")
    with open(ROOT / "demo-data" / "invoice_forged.pdf", "rb") as fh:
        inv = sup.post("/api/invoices/upload", files={"file": ("f.pdf", fh, "application/pdf")}).json()
    inv = sup.post(f"/api/invoices/{inv['id']}/extract").json()
    check("PRINTED_VALUE_DIFFERS_FROM_FBR_QR" in inv["extraction"]["fields"]["total"]["warnings"],
          "AI pipeline flags printed total ≠ FBR QR total")

    print("8. Privacy boundary")
    r = b.get("/api/banks/bank_a/private")
    check(r.status_code == 403, f"Bank B -> Bank A private data: HTTP {r.status_code}")
    check(a.get("/api/banks/bank_a/private").status_code == 200, "Bank A can read its own")
    check(any(x["action"] == "READ_PRIVATE_NOTES" and not x["allowed"] for x in admin.get("/api/audit").json()),
          "denial written to audit log")

    print("8b. Settlement (FR-FIN-08/09): buyer pays part, capacity is released, Bank C's same request now fits")
    r = a.post(f"/api/receivables/{rid}/repayments", json={"bank": "bank_a", "amount_minor": 2_000_000 * PKR, "reference": "BUYER-PAY-01"})
    check(r.status_code == 403, "a bank cannot record its own repayment (HTTP 403)")
    r = admin.post(f"/api/receivables/{rid}/repayments", json={"bank": "bank_a", "amount_minor": 2_000_000 * PKR,
                                                                 "reference": "BUYER-PAY-01"}).json()
    check(r.get("ok"), f"settlement actor recorded PKR 2M repayment · tx {r.get('tx_hash', '')}")
    r2 = admin.post(f"/api/receivables/{rid}/repayments", json={"bank": "bank_b", "amount_minor": 4_000_000 * PKR,
                                                                  "reference": "BUYER-PAY-02"}).json()
    check(not r2.get("ok") and r2.get("error_name") == "RepaymentExceedsOutstanding",
          f"over-repayment refused on-chain · tx {r2.get('tx_hash', '')}")
    cap = a.get(f"/api/receivables/{rid}/capacity").json()
    check(cap["available"] == 2_000_000 * PKR and cap["status"] == "PARTIALLY_SETTLED", "PKR 2M capacity released · PARTIALLY_SETTLED")
    r = c.post("/api/financing/reserve", json={"receivable_id": rid, "amount_pkr": 2_000_000,
                                               "idempotency_key": f"C2-{uuid.uuid4().hex[:6]}"}).json()
    check(r["ok"], f"Bank C's PKR 2M request now succeeds · tx {r.get('tx_hash', '')}")
    if r.get("ok"):
        check(c.post(f"/api/financing/{r['reservation_id']}/finalize").json()["ok"], "Bank C finalized; invariant still ≤ 8M")

    if args.attack:
        print("9. Attack Mode")
        run = a.post("/api/attack/run").json()
        for _ in range(240):
            run = a.get(f"/api/attack/{run['id']}").json()
            if run["status"] != "RUNNING":
                break
            time.sleep(1)
        for s in run.get("steps", []):
            check(s["status"] == "BLOCKED", f"{s['title']}: {s.get('detail', '')}")
        check(run["status"] == "DONE", f"attack run {run['status']} {run.get('detail', '')}")

    print(f"\n{'ALL CHECKS PASSED' if failures == 0 else f'{failures} CHECK(S) FAILED'}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
