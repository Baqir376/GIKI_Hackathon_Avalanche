"""Generate SYNTHETIC demo invoices (PDF/PNG) + ground truth + mock FBR registry entries.

Outputs:
  demo-data/invoice_A_classic.pdf      PKR 10M demo invoice, layout A
  demo-data/invoice_B_modern.pdf       the SAME invoice, different layout + number formatting
  demo-data/invoice_forged.pdf         printed total altered; FBR QR still carries the original
  demo-data/eval/*.pdf|png + truth.json  evaluation set for extraction accuracy
  data/reference/fbr_registry.json     mock FBR digital-invoice registry (merged)
"""
from __future__ import annotations

import io
import json
import random
from datetime import date, timedelta
from pathlib import Path

import qrcode
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "demo-data"
REF = ROOT / "data" / "reference"

SUPPLIER = {"name": "Demo Textiles (Pvt) Ltd", "ntn": "1234567-8", "addr": "Plot 12, Synthetic Industrial Area, Faisalabad"}
BUYER = {"name": "Demo Retail Co.", "ntn": "7654321-0", "addr": "45 Example Road, Karachi"}
SUPPLIERS = [SUPPLIER, {"name": "Sample Steel Works", "ntn": "2345678-9", "addr": "Synthetic Estate, Lahore"},
             {"name": "Placeholder Foods Ltd", "ntn": "3456789-1", "addr": "Test Zone, Multan"}]
BUYERS = [BUYER, {"name": "Example Mart (Pvt) Ltd", "ntn": "8765432-1", "addr": "Fake Avenue, Islamabad"},
          {"name": "Mock Distributors", "ntn": "9876543-2", "addr": "Demo Street, Peshawar"}]


def fmt(minor: int) -> str:
    return f"{minor // 100:,}.{minor % 100:02d}"


def qr_image(payload: str) -> ImageReader:
    img = qrcode.make(payload, box_size=4, border=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return ImageReader(buf)


def fbr_payload(inv: dict) -> str:
    return f"FBR|{inv['fbr']}|{inv['supplier']['ntn'].replace('-', '')}|{inv['buyer']['ntn'].replace('-', '')}|" \
           f"{inv['date'].isoformat()}|{inv['total']}"


def make_invoice(inv: dict, total_printed: int | None = None) -> dict:
    """Normalizes amounts so subtotal + tax == total and line items sum to subtotal."""
    total = inv["total"]
    tax = total * 18 // 118
    subtotal = total - tax
    a = subtotal * 60 // 100
    inv.update(tax=tax, subtotal=subtotal, items=[
        {"desc": "Cotton fabric, 60s count (synthetic)", "qty": 1000, "amount": a},
        {"desc": "Dyeing & finishing services (synthetic)", "qty": 1, "amount": subtotal - a},
    ])
    inv["total_printed"] = total_printed or total
    return inv


def draw_classic(inv: dict, path: Path) -> None:
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    c.setFont("Helvetica-Bold", 18)
    c.drawString(20 * mm, h - 25 * mm, inv["supplier"]["name"])
    c.setFont("Helvetica", 9)
    c.drawString(20 * mm, h - 31 * mm, inv["supplier"]["addr"])
    c.drawString(20 * mm, h - 36 * mm, f"NTN: {inv['supplier']['ntn']}")
    c.setFont("Helvetica-Bold", 14)
    c.drawRightString(w - 20 * mm, h - 25 * mm, "SALES TAX INVOICE")
    c.setFont("Helvetica", 10)
    y = h - 50 * mm
    for label, val in (("Invoice No:", inv["number_a"]), ("FBR Invoice No:", inv["fbr"]),
                       ("Invoice Date:", inv["date"].strftime("%d-%m-%Y")), ("Due Date:", inv["due"].strftime("%d-%m-%Y")),
                       ("PO Reference:", inv["po"])):
        c.drawString(w - 95 * mm, y, label)
        c.drawString(w - 60 * mm, y, val)
        y -= 6 * mm
    c.setFont("Helvetica-Bold", 10)
    c.drawString(20 * mm, h - 50 * mm, "Bill To:")
    c.setFont("Helvetica", 10)
    c.drawString(20 * mm, h - 56 * mm, inv["buyer"]["name"])
    c.drawString(20 * mm, h - 62 * mm, inv["buyer"]["addr"])
    c.drawString(20 * mm, h - 68 * mm, f"NTN: {inv['buyer']['ntn']}")
    y = h - 90 * mm
    c.setFillColor(colors.HexColor("#1f2937"))
    c.rect(20 * mm, y - 2 * mm, w - 40 * mm, 8 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(22 * mm, y, "Description")
    c.drawString(120 * mm, y, "Qty")
    c.drawRightString(w - 22 * mm, y, "Amount (PKR)")
    c.setFillColor(colors.black)
    c.setFont("Helvetica", 9)
    for it in inv["items"]:
        y -= 8 * mm
        c.drawString(22 * mm, y, it["desc"])
        c.drawString(120 * mm, y, str(it["qty"]))
        c.drawRightString(w - 22 * mm, y, fmt(it["amount"]))
    y -= 14 * mm
    c.setFont("Helvetica", 10)
    for label, val in (("Sub Total", inv["subtotal"]), ("Sales Tax @ 18%", inv["tax"])):
        c.drawString(120 * mm, y, label)
        c.drawRightString(w - 22 * mm, y, f"PKR {fmt(val)}")
        y -= 6 * mm
    c.setFont("Helvetica-Bold", 11)
    c.drawString(120 * mm, y, "Grand Total")
    c.drawRightString(w - 22 * mm, y, f"PKR {fmt(inv['total_printed'])}")
    c.drawImage(qr_image(fbr_payload(inv)), 20 * mm, 25 * mm, 32 * mm, 32 * mm)
    c.setFont("Helvetica", 7)
    c.drawString(20 * mm, 21 * mm, "FBR digital invoice QR (SYNTHETIC DEMO DATA)")
    c.drawRightString(w - 20 * mm, 15 * mm, "Synthetic invoice generated for VerityFlow hackathon demo. Not a real document.")
    c.save()


def draw_modern(inv: dict, path: Path) -> None:
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    c.setFillColor(colors.HexColor("#0f766e"))
    c.rect(0, h - 40 * mm, w, 40 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 22)
    c.drawString(20 * mm, h - 22 * mm, "Tax Invoice")
    c.setFont("Helvetica", 10)
    c.drawString(20 * mm, h - 30 * mm, f"{inv['supplier']['name']}  |  NTN {inv['supplier']['ntn']}")
    c.drawImage(qr_image(fbr_payload(inv)), w - 48 * mm, h - 38 * mm, 30 * mm, 30 * mm)
    c.setFillColor(colors.black)
    y = h - 55 * mm
    c.setFont("Helvetica", 10)
    for label, val in (("Invoice #", inv["number_b"]), ("Date of Issue", inv["date"].strftime("%d %b %Y")),
                       ("Payment Due", inv["due"].strftime("%d %b %Y")), ("FBR Digital Invoice No.", inv["fbr"])):
        c.setFont("Helvetica-Bold", 9)
        c.drawString(20 * mm, y, label)
        c.setFont("Helvetica", 10)
        c.drawString(70 * mm, y, val)
        y -= 6 * mm
    c.setFont("Helvetica-Bold", 9)
    c.drawString(120 * mm, h - 55 * mm, "Customer")
    c.setFont("Helvetica", 10)
    c.drawString(120 * mm, h - 61 * mm, inv["buyer"]["name"])
    c.drawString(120 * mm, h - 67 * mm, f"NTN: {inv['buyer']['ntn']}")
    y = h - 95 * mm
    for it in inv["items"]:
        c.drawString(20 * mm, y, f"{it['desc']}  x{it['qty']}")
        c.drawRightString(w - 20 * mm, y, f"Rs. {fmt(it['amount'])}")
        c.line(20 * mm, y - 2 * mm, w - 20 * mm, y - 2 * mm)
        y -= 9 * mm
    y -= 6 * mm
    for label, val in (("Value excl. Sales Tax", inv["subtotal"]), ("GST @ 18%", inv["tax"]),
                       ("Total Payable", inv["total_printed"])):
        c.setFont("Helvetica-Bold" if label == "Total Payable" else "Helvetica", 11)
        c.drawString(110 * mm, y, label)
        c.drawRightString(w - 20 * mm, y, f"Rs. {fmt(val)}")
        y -= 7 * mm
    c.setFont("Helvetica", 7)
    c.drawString(20 * mm, 15 * mm, "Synthetic invoice generated for VerityFlow hackathon demo. Not a real document.")
    c.save()


def truth(inv: dict) -> dict:
    return {"supplier_name": inv["supplier"]["name"], "supplier_ntn": inv["supplier"]["ntn"].replace("-", ""),
            "buyer_name": inv["buyer"]["name"], "buyer_ntn": inv["buyer"]["ntn"].replace("-", ""),
            "fbr_invoice_number": inv["fbr"], "invoice_date": inv["date"].isoformat(),
            "due_date": inv["due"].isoformat(), "currency": "PKR", "subtotal_minor": inv["subtotal"],
            "tax_minor": inv["tax"], "total_minor": inv["total"]}


def registry_entry(inv: dict) -> dict:
    return {"seller_ntn": inv["supplier"]["ntn"], "buyer_ntn": inv["buyer"]["ntn"], "total_minor": inv["total"],
            "invoice_date": inv["date"].isoformat(), "status": "VALID", "synthetic": True}


def rasterize(pdf: Path, png: Path, seed: int) -> None:
    """Simulate a phone photo/scan: no text layer, slight rotation and noise."""
    import cv2
    import pymupdf as fitz
    import numpy as np
    pix = fitz.open(str(pdf))[0].get_pixmap(dpi=130)
    img = cv2.imdecode(np.frombuffer(pix.tobytes("png"), np.uint8), cv2.IMREAD_COLOR)
    rng = np.random.default_rng(seed)
    hgt, wid = img.shape[:2]
    m = cv2.getRotationMatrix2D((wid / 2, hgt / 2), float(rng.uniform(-1.5, 1.5)), 1.0)
    img = cv2.warpAffine(img, m, (wid, hgt), borderValue=(255, 255, 255))
    noise = rng.normal(0, 6, img.shape).astype(np.int16)
    img = np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    cv2.imwrite(str(png), img)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    (OUT / "eval").mkdir(exist_ok=True)
    REF.mkdir(parents=True, exist_ok=True)
    reg_path = REF / "fbr_registry.json"
    registry = json.loads(reg_path.read_text()) if reg_path.exists() else {}

    demo = make_invoice({"supplier": SUPPLIER, "buyer": BUYER, "number_a": "INV-2026-0042", "number_b": "inv 2026/42",
                         "fbr": "12345678DI1763600000042", "date": date(2026, 11, 20), "due": date(2026, 12, 20),
                         "po": "PO-77810", "total": 10_000_000_00})
    draw_classic(demo, OUT / "invoice_A_classic.pdf")
    draw_modern(demo, OUT / "invoice_B_modern.pdf")
    forged = make_invoice(dict(demo), total_printed=12_000_000_00)
    draw_classic(forged, OUT / "invoice_forged.pdf")
    registry[demo["fbr"]] = registry_entry(demo)
    (OUT / "demo_truth.json").write_text(json.dumps(truth(demo), indent=1))

    rng = random.Random(7)
    truths = {}
    for i in range(24):
        inv = make_invoice({
            "supplier": rng.choice(SUPPLIERS), "buyer": rng.choice(BUYERS[1:]) if i % 3 else BUYER,
            "number_a": f"INV-{rng.randint(2025, 2026)}-{rng.randint(1, 9999):04d}",
            "number_b": f"inv {rng.randint(1, 9999)}",
            "fbr": f"{rng.randint(10**7, 10**8 - 1)}DI{rng.randint(10**12, 10**13 - 1)}",
            "date": date(2026, rng.randint(1, 11), rng.randint(1, 28)),
            "due": None, "po": f"PO-{rng.randint(10000, 99999)}",
            "total": rng.randint(50_000, 50_000_000) * 100 + rng.choice([0, 0, 50, 99]),
        })
        inv["due"] = inv["date"] + timedelta(days=rng.choice([15, 30, 45, 60]))
        layout = "classic" if i % 2 == 0 else "modern"
        name = f"eval_{i:02d}_{layout}"
        pdf = OUT / "eval" / f"{name}.pdf"
        (draw_classic if layout == "classic" else draw_modern)(inv, pdf)
        t = truth(inv)
        t["invoice_number"] = inv["number_a"] if layout == "classic" else inv["number_b"]
        truths[f"{name}.pdf"] = t
        if i % 4 == 3:  # every 4th also as a noisy scan (vision path, no text layer)
            rasterize(pdf, OUT / "eval" / f"{name}_scan.png", i)
            truths[f"{name}_scan.png"] = t
        registry[inv["fbr"]] = registry_entry(inv)

    (OUT / "eval" / "truth.json").write_text(json.dumps(truths, indent=1))
    reg_path.write_text(json.dumps(registry, indent=1))
    print(f"demo invoices -> {OUT}; eval set: {len(truths)} documents; FBR registry: {len(registry)} entries")


if __name__ == "__main__":
    main()
