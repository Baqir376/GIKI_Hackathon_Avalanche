"""Measure extraction accuracy on the synthetic evaluation set (demo-data/eval).

  python scripts/eval_extraction.py                # full pipeline (Groq if GROQ_API_KEY is set)
  python scripts/eval_extraction.py --limit 6      # quick run (free-tier friendly)
  python scripts/eval_extraction.py --no-ai        # deterministic sources only (QR + text layer + regex)

Reports, per field and overall:
  accuracy          = correct / documents
  auto-accept precision = correct among fields the pipeline did NOT send to human review
  review rate       = share of fields sent to a human for confirmation
The goal is not "100% AI accuracy" — it is: whatever is auto-accepted is right, the rest is flagged.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

FIELDS = ["supplier_name", "supplier_ntn", "buyer_name", "buyer_ntn", "invoice_number", "fbr_invoice_number",
          "invoice_date", "due_date", "currency", "subtotal_minor", "tax_minor", "total_minor"]
SRC = {"subtotal_minor": "subtotal", "tax_minor": "tax", "total_minor": "total"}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--no-ai", action="store_true")
    ap.add_argument("--no-cross-check", action="store_true")
    ap.add_argument("--pace", type=float, default=0.0, help="seconds to wait between documents (rate limits)")
    args = ap.parse_args()
    if args.no_ai:
        os.environ["GROQ_API_KEY"] = ""

    from app.config import get_settings
    from app.domain.normalize import normalize_invoice_number
    from app.extraction.extractor import extract_invoice

    s = get_settings()
    truth = json.loads((ROOT / "demo-data" / "eval" / "truth.json").read_text())
    docs = list(truth.items())[: args.limit or None]
    mode = "deterministic only" if not s.groq_api_key else f"Groq {s.groq_vision_model} (+ {s.groq_text_model} cross-check)"
    print(f"Evaluating {len(docs)} documents — {mode}\n")

    stats = defaultdict(lambda: {"n": 0, "correct": 0, "auto": 0, "auto_correct": 0, "review": 0})
    per_doc = []
    t_total = 0.0
    for name, t in docs:
        data = (ROOT / "demo-data" / "eval" / name).read_bytes()
        mime = "application/pdf" if name.endswith(".pdf") else "image/png"
        t0 = time.monotonic()
        r = extract_invoice(data, mime, cross_check=not args.no_cross_check)
        t_total += time.monotonic() - t0
        n = r["normalized"]
        doc_ok = True
        kind = "scan" if name.endswith(".png") else "pdf"
        for f in FIELDS:
            got, want = n.get(f), t.get(f)
            if f == "invoice_number":
                got = normalize_invoice_number(got) if got else None
                want = normalize_invoice_number(want)
            elif f in ("supplier_name", "buyer_name"):
                got, want = (got or "").strip().lower(), want.strip().lower()
            elif f in ("supplier_ntn", "buyer_ntn"):
                want = want.replace("-", "")
            correct = got == want
            auto = SRC.get(f, f) not in r["needs_review"] and r["fields"][SRC.get(f, f)]["value"] is not None
            for key in (f, f"__all_{kind}", "__all"):
                st = stats[key]
                st["n"] += 1
                st["correct"] += correct
                st["auto"] += auto
                st["auto_correct"] += auto and correct
                st["review"] += not auto
            doc_ok &= correct
        per_doc.append({"doc": name, "all_fields_correct": doc_ok, "ms": r["duration_ms"], "warnings": r["warnings"],
                        "ai_runs": [{k: v for k, v in run.items() if k != "usage"} for run in r["ai_runs"]]})
        print(f"  {'✔' if doc_ok else '✘'} {name:28s} {r['duration_ms']:6d} ms  {', '.join(r['warnings'][:2])}")
        if args.pace:
            time.sleep(args.pace)

    def pct(a, b):
        return f"{100 * a / b:5.1f}%" if b else "   n/a"

    print(f"\n{'field':22s} {'accuracy':>9s} {'auto-accept prec.':>18s} {'review rate':>12s}")
    for key in FIELDS + ["__all_pdf", "__all_scan", "__all"]:
        st = stats[key]
        if st["n"]:
            print(f"{key:22s} {pct(st['correct'], st['n']):>9s} {pct(st['auto_correct'], st['auto']):>18s} "
                  f"{pct(st['review'], st['n']):>12s}")
    docs_ok = sum(d["all_fields_correct"] for d in per_doc)
    print(f"\nDocuments fully correct: {docs_ok}/{len(per_doc)}   avg latency: {1000 * t_total / max(1, len(per_doc)):.0f} ms")
    report = {"mode": mode, "fields": {k: v for k, v in stats.items()}, "documents": per_doc, "ts": time.time()}
    out = ROOT / "demo-data" / "eval" / ("report_no_ai.json" if not s.groq_api_key else "report.json")
    out.write_text(json.dumps(report, indent=1))
    print(f"Report: {out}")


if __name__ == "__main__":
    main()
