"""Create a FRESH PKR 10M demo invoice (both layouts, new FBR number) for a live demo run.

Invoice A is already registered on Fuji from earlier runs, so uploading it again would (correctly) show EXACT_MATCH.
Run this before each demo:

  python scripts/new_demo_invoice.py            -> demo-data/live/invoice_<n>_classic.pdf, _modern.pdf, _forged.pdf
"""
from __future__ import annotations

import json
import random
import sys
import time
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_invoices as mk  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    out = ROOT / "demo-data" / "live"
    out.mkdir(parents=True, exist_ok=True)
    n = int(time.time()) % 100000
    today = date.today()
    inv = mk.make_invoice({
        "supplier": mk.SUPPLIER, "buyer": mk.BUYER, "number_a": f"INV-{today.year}-{n:05d}", "number_b": f"inv {today.year}/{n}",
        "fbr": f"12345678DI{int(time.time() * 1000)}{random.randint(10, 99)}", "date": today, "due": today + timedelta(days=30),
        "po": f"PO-{random.randint(10000, 99999)}", "total": 10_000_000_00,
    })
    mk.draw_classic(inv, out / f"invoice_{n}_classic.pdf")
    mk.draw_modern(inv, out / f"invoice_{n}_modern.pdf")
    mk.draw_classic(mk.make_invoice(dict(inv), total_printed=12_000_000_00), out / f"invoice_{n}_forged.pdf")
    for ref in (ROOT / "data" / "reference", ROOT / "data" / "fuji" / "reference"):
        if not ref.exists():
            continue
        path = ref / "fbr_registry.json"
        reg = json.loads(path.read_text()) if path.exists() else {}
        reg[inv["fbr"]] = mk.registry_entry(inv)
        path.write_text(json.dumps(reg, indent=1))
    print(f"Fresh demo invoice #{n} (FBR {inv['fbr']}):")
    for kind in ("classic", "modern", "forged"):
        print(f"  {out / f'invoice_{n}_{kind}.pdf'}")


if __name__ == "__main__":
    main()
