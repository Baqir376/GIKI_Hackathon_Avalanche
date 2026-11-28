"""Deterministic document readers: PDF text layer, page rendering, QR decoding."""
from __future__ import annotations

import base64
from dataclasses import dataclass

import cv2
import pymupdf as fitz
import numpy as np


@dataclass
class DocumentView:
    text: str  # embedded text layer ("" for scans/images)
    images_png: list[bytes]  # rendered pages (max 3 — Groq vision limit per request)
    qr_payloads: list[str]
    page_count: int


def _variants(img: np.ndarray):
    """Progressively stronger clean-ups for photos/scans (noise, blur, low contrast, small codes)."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    yield gray
    yield cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    den = cv2.medianBlur(gray, 3)
    yield cv2.threshold(den, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    for scale in (2.0, 0.5):
        resized = cv2.resize(den, None, fx=scale, fy=scale,
                             interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)
        yield cv2.threshold(resized, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    yield cv2.adaptiveThreshold(den, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 10)


def _detectors():
    yield cv2.QRCodeDetector()
    if hasattr(cv2, "QRCodeDetectorAruco"):  # OpenCV >= 4.8: more robust finder-pattern detection
        yield cv2.QRCodeDetectorAruco()


def _decode_qr(png: bytes) -> list[str]:
    img = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return []
    for variant in _variants(img):
        for detector in _detectors():
            try:
                ok, decoded, _, _ = detector.detectAndDecodeMulti(variant)
                found = [d for d in decoded if d] if ok else []
                if not found:
                    single, _, _ = detector.detectAndDecode(variant)
                    found = [single] if single else []
            except cv2.error:
                continue
            if found:
                return found
    return []


def read_document(data: bytes, mime_type: str) -> DocumentView:
    if mime_type == "application/pdf" or data[:4] == b"%PDF":
        doc = fitz.open(stream=data, filetype="pdf")
        text = "\n".join(page.get_text("text") for page in doc)
        images = [page.get_pixmap(dpi=150).tobytes("png") for page in list(doc)[:3]]
        qrs: list[str] = []
        for png in images:
            qrs += _decode_qr(png)
        if not qrs:  # small QR codes decode better at higher DPI
            for page in list(doc)[:3]:
                qrs += _decode_qr(page.get_pixmap(dpi=300).tobytes("png"))
        return DocumentView(text=text, images_png=images, qr_payloads=list(dict.fromkeys(qrs)), page_count=len(doc))

    # Raster image (PNG/JPG): no text layer
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("unsupported or corrupt document")
    ok, png = cv2.imencode(".png", img)
    png_bytes = png.tobytes()
    return DocumentView(text="", images_png=[png_bytes], qr_payloads=_decode_qr(png_bytes), page_count=1)


def to_data_url(png: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(png).decode()


def parse_fbr_qr(payload: str) -> dict | None:
    """Synthetic FBR QR format used by the demo invoices:
    FBR|<fbr_invoice_number>|<seller_ntn>|<buyer_ntn>|<YYYY-MM-DD>|<total_minor>
    (The real FBR QR content format must be confirmed against FBR DI API documentation.)"""
    parts = payload.strip().split("|")
    if len(parts) != 6 or parts[0] != "FBR":
        return None
    try:
        return {
            "fbr_invoice_number": parts[1],
            "supplier_ntn": parts[2],
            "buyer_ntn": parts[3],
            "invoice_date": parts[4],
            "total_minor": int(parts[5]),
        }
    except ValueError:
        return None
