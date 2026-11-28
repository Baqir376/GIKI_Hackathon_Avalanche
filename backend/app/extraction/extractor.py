"""Invoice field extraction: deterministic sources first, LLM second, everything cross-checked.

Pipeline (each field ends with a value, a confidence, its sources and warnings):
 1. FBR QR code  -> exact values for FBR no., NTNs, date, total (confidence 0.99)
 2. PDF text layer + label regexes -> deterministic candidates
 3. Groq vision model (page image + text layer) with strict JSON schema; it must quote the
    verbatim snippet each value came from
 4. Optional cross-check: Groq text model on the text layer alone (self-consistency)
 5. Reconcile: grounding (value appears in text layer), agreement between sources,
    QR-vs-printed mismatch (tamper signal), arithmetic & format validators
AI output is a *proposal*. A human confirms every field before anything is registered.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from app.config import get_settings
from app.domain.normalize import (
    NormalizationError,
    normalize_currency,
    normalize_date,
    normalize_fbr_number,
    normalize_invoice_number,
    normalize_ntn,
    to_minor_units,
)
from app.extraction.document import DocumentView, parse_fbr_qr, read_document, to_data_url
from app.extraction.groq_client import GroqError, chat_json

FIELDS = ("supplier_name", "supplier_ntn", "buyer_name", "buyer_ntn", "invoice_number", "fbr_invoice_number",
          "invoice_date", "due_date", "currency", "subtotal", "tax", "total", "po_reference")
AMOUNT_FIELDS = {"subtotal", "tax", "total"}
REQUIRED = {"supplier_name", "supplier_ntn", "buyer_name", "buyer_ntn", "invoice_number", "invoice_date",
            "due_date", "currency", "total"}

_FIELD_SCHEMA = {"type": "object", "properties": {"value": {"type": "string"}, "quote": {"type": "string"}},
                 "required": ["value", "quote"], "additionalProperties": False}
SCHEMA = {
    "type": "object",
    "properties": {
        **{f: _FIELD_SCHEMA for f in FIELDS},
        "line_items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"description": {"type": "string"}, "quantity": {"type": "string"},
                               "unit_price": {"type": "string"}, "amount": {"type": "string"}},
                "required": ["description", "quantity", "unit_price", "amount"],
                "additionalProperties": False,
            },
        },
    },
    "required": [*FIELDS, "line_items"],
    "additionalProperties": False,
}

# Header-only schema for the text cross-check / fallback model: fewer tokens, fewer schema failures.
HEADER_SCHEMA = {"type": "object", "properties": {f: _FIELD_SCHEMA for f in FIELDS},
                 "required": list(FIELDS), "additionalProperties": False}

SYSTEM_PROMPT = """You extract fields from a single B2B commercial/sales-tax invoice issued in Pakistan.
Rules:
- Copy every value EXACTLY as printed (same digits, separators, spelling). Do not reformat, convert, or compute.
- If a field is not printed on the document, return "" for value and quote. Never guess or infer.
- "quote" must be the shortest verbatim snippet of the document text that contains the value.
- supplier = seller/issuer of the invoice; buyer = customer/bill-to party.
- NTN = National Tax Number (often formatted 1234567-8). STRN is a different number; do not use it as NTN.
- fbr_invoice_number = the FBR / digital invoice number assigned by FBR (not the seller's own invoice number).
- subtotal = value excluding sales tax; tax = sales tax amount; total = amount payable including tax.
- currency: as printed (e.g. "PKR" or "Rs.").
- line_items: one entry per printed line item row; copy numbers as printed."""

_LABELS = {
    "invoice_number": r"(?:invoice\s*(?:no|number|#)\.?)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-/ ]{0,30}?)\s*(?:\n|$)",
    "fbr_invoice_number": r"(?:fbr\s*(?:digital\s*)?invoice\s*(?:no|number|#)\.?)\s*[:\-]?\s*([A-Z0-9]{10,40})",
    "invoice_date": r"(?:invoice\s*date|date\s*of\s*issue|^date)\s*[:\-]?\s*([0-9]{1,4}[\-/. ][0-9A-Za-z]{1,9}[\-/. ,]+[0-9]{2,4})",
    "due_date": r"(?:due\s*date|payment\s*due)\s*[:\-]?\s*([0-9]{1,4}[\-/. ][0-9A-Za-z]{1,9}[\-/. ,]+[0-9]{2,4})",
    "subtotal": r"(?:sub\s*-?\s*total|value\s*excl(?:uding)?\.?\s*(?:sales\s*)?tax)\s*[:\-]?\s*(?:PKR|Rs\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
    "tax": r"^\s*(?:sales\s*tax(?:\s*@\s*[0-9.]+%)?|gst(?:\s*@\s*[0-9.]+%)?)\s*[:\-]?\s*(?:PKR|Rs\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
    "total": r"(?:grand\s*total|total\s*(?:amount\s*)?(?:payable|due)|total\s*incl(?:uding)?\.?\s*tax)\s*[:\-]?\s*(?:PKR|Rs\.?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
}


@dataclass
class FieldResult:
    value: str | None = None
    confidence: float = 0.0
    sources: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    quote: str = ""


def _regex_candidates(text: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for f, pattern in _LABELS.items():
        m = re.search(pattern, text, flags=re.IGNORECASE | re.MULTILINE)
        if m:
            out[f] = m.group(1).strip()
    ntns = re.findall(r"NTN\s*[:#]?\s*([0-9]{7}-?[0-9])", text, flags=re.IGNORECASE)
    if len(ntns) >= 1:
        out["supplier_ntn"] = ntns[0]
    if len(ntns) >= 2:
        out["buyer_ntn"] = ntns[1]
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    title = re.compile(r"^(sales\s+)?tax\s+invoice$|^invoice$|^commercial\s+invoice$", re.I)
    for i, ln in enumerate(lines):  # buyer: line after a "Bill To / Customer / Buyer" label
        if re.fullmatch(r"(bill\s*to|customer|buyer|sold\s*to)\s*:?", ln, re.I) and i + 1 < len(lines):
            out["buyer_name"] = lines[i + 1]
            break
    for ln in lines:  # supplier: "<Name> | NTN ..." or the first non-title line
        m = re.match(r"^(.+?)\s*\|\s*NTN", ln, re.I)
        if m:
            out["supplier_name"] = m.group(1).strip()
            break
    else:
        first = next((ln for ln in lines if not title.match(ln)), None)
        if first and not re.search(r"\d{4}|:", first):
            out["supplier_name"] = first
    cur = re.search(r"\b(PKR|Rs\.?)(?=[\s\d])", text)
    if cur:
        out["currency"] = cur.group(1)  # literal as printed, so it can be grounded
    return out


def _norm(f: str, v: str) -> str:
    """Canonical comparable form of a field value (raises NormalizationError)."""
    if f in AMOUNT_FIELDS:
        return str(to_minor_units(v))
    if f in ("supplier_ntn", "buyer_ntn"):
        return normalize_ntn(v)
    if f in ("invoice_date", "due_date"):
        return normalize_date(v)
    if f == "currency":
        return normalize_currency(v)
    if f == "invoice_number":
        return normalize_invoice_number(v)
    if f == "fbr_invoice_number":
        return normalize_fbr_number(v) or ""
    return re.sub(r"\s+", " ", v).strip().lower()


def _grounded(f: str, v: str, text: str) -> bool:
    if not text:
        return False
    if f in AMOUNT_FIELDS or f in ("supplier_ntn", "buyer_ntn", "invoice_number", "fbr_invoice_number"):
        compact = re.sub(r"[^A-Za-z0-9]", "", text).upper()
        return re.sub(r"[^A-Za-z0-9]", "", v).upper() in compact
    if f in ("invoice_date", "due_date"):
        target = normalize_date(v)
        for cand in re.findall(r"[0-9]{1,4}[\-/. ][0-9A-Za-z]{1,9}[\-/. ,]+[0-9]{2,4}", text):
            try:
                if normalize_date(cand) == target:
                    return True
            except NormalizationError:
                continue
        return False
    return re.sub(r"\s+", " ", v).strip().lower() in re.sub(r"\s+", " ", text).lower()


def _uncorroborated(primary: dict, qr: dict | None, rx: dict[str, str], text: str) -> list[str]:
    """Required fields whose AI value is NOT confirmed by the QR code, the label rules or the PDF text layer."""
    out = []
    for f in REQUIRED:
        v = primary[f]["value"].strip()
        if not v:
            out.append(f)
            continue
        try:
            n = _norm(f, v)
            qr_val = None
            if qr and f == "total":
                qr_val = str(qr["total_minor"])
            elif qr and f in qr:
                qr_val = _norm(f, str(qr[f]))
            ok = (qr_val == n) or (f in rx and _norm(f, rx[f]) == n) or _grounded(f, v, text)
        except NormalizationError:
            ok = False
        if not ok:
            out.append(f)
    return out


def _llm_extract(view: DocumentView, use_vision: bool) -> tuple[dict | None, dict]:
    s = get_settings()
    text_block = view.text[:12000] if view.text else "(no embedded text layer — read from the image)"
    if use_vision and view.images_png:
        content: list[dict] = [{"type": "text", "text": f"Embedded PDF text layer:\n{text_block}"}]
        content += [{"type": "image_url", "image_url": {"url": to_data_url(p)}} for p in view.images_png[:3]]
        model = s.groq_vision_model
    else:
        if not view.text:
            return None, {"skipped": "no text layer for text-only model"}
        content = f"Invoice text:\n{text_block}"
        model = s.groq_text_model
    schema = SCHEMA if use_vision else HEADER_SCHEMA
    try:
        out, meta = chat_json(model=model, system=SYSTEM_PROMPT, user_content=content, schema=schema,
                              schema_name="invoice_extraction")
        out.setdefault("line_items", [])
        return out, meta
    except GroqError as exc:
        return None, {"error": str(exc), "model": model}


def extract_invoice(data: bytes, mime_type: str, *, cross_check: bool = True) -> dict:
    t0 = time.monotonic()
    view = read_document(data, mime_type)
    runs: list[dict] = []
    global_warnings: list[str] = []

    # 1. FBR QR
    qr = next((p for p in (parse_fbr_qr(q) for q in view.qr_payloads) if p), None)
    # 2. regex
    rx = _regex_candidates(view.text)
    # 3/4. LLMs
    primary, meta = _llm_extract(view, use_vision=True)
    runs.append({"role": "primary", **meta})
    secondary = None
    uncorroborated = _uncorroborated(primary, qr, rx, view.text) if primary else list(REQUIRED)
    if cross_check and view.text and uncorroborated:
        # Adaptive: spend a second model call only when deterministic sources can't confirm a required field.
        secondary, meta2 = _llm_extract(view, use_vision=False)
        runs.append({"role": "cross_check", "reason": uncorroborated, **meta2})
    elif cross_check and view.text:
        runs.append({"role": "cross_check", "skipped": "all required fields corroborated by QR / text layer / rules"})
    if primary is None and secondary is not None:
        primary, secondary = secondary, None
    if primary is None:
        global_warnings.append("AI_UNAVAILABLE_USING_DETERMINISTIC_SOURCES_ONLY")

    results: dict[str, FieldResult] = {}
    for f in FIELDS:
        fr = FieldResult()
        cands: list[tuple[str, str]] = []  # (source, raw value)
        if qr and f in ("fbr_invoice_number", "supplier_ntn", "buyer_ntn", "invoice_date"):
            cands.append(("fbr_qr", str(qr[f])))
        if qr and f == "total":
            cands.append(("fbr_qr", f"{qr['total_minor'] / 100:.2f}"))
        if primary and primary[f]["value"].strip():
            cands.append(("ai_vision" if runs[0].get("model") == get_settings().groq_vision_model else "ai_text",
                          primary[f]["value"].strip()))
            fr.quote = primary[f]["quote"]
        if secondary and secondary[f]["value"].strip():
            cands.append(("ai_text_crosscheck", secondary[f]["value"].strip()))
        if f in rx:
            cands.append(("regex", rx[f]))

        normed: list[tuple[str, str, str]] = []
        for src, raw in cands:
            try:
                normed.append((src, raw, _norm(f, raw)))
            except NormalizationError:
                fr.warnings.append(f"UNPARSEABLE_FROM_{src.upper()}")

        if not normed:
            if f in REQUIRED:
                fr.warnings.append("NOT_FOUND")
            results[f] = fr
            continue

        # choose: QR wins for fields it carries, else most-agreed normalized value
        by_norm: dict[str, list[tuple[str, str]]] = {}
        for src, raw, n in normed:
            by_norm.setdefault(n, []).append((src, raw))
        qr_norm = next((n for src, _, n in normed if src == "fbr_qr"), None)
        chosen = qr_norm or max(by_norm, key=lambda n: len(by_norm[n]))
        agreeing = by_norm[chosen]
        fr.sources = [s for s, _ in agreeing]
        fr.value = next((raw for s, raw in agreeing if s != "fbr_qr"), agreeing[0][1])

        printed_disagrees = [s for s, _, n in normed if n != chosen]
        # A tamper alert needs deterministic evidence: the conflicting value must literally be printed in the
        # document's text layer. On scans (no text layer) a disagreement is far more likely an OCR misread.
        tamper = qr_norm is not None and view.text != "" and any(
            _grounded(f, raw, view.text) for s, raw, n in normed if n != chosen and s != "fbr_qr")
        if tamper:
            fr.warnings.append("PRINTED_VALUE_DIFFERS_FROM_FBR_QR")  # strong tamper signal
        elif qr_norm and printed_disagrees:
            fr.warnings.append("SCAN_READING_DIFFERS_FROM_FBR_QR")  # soft: QR value kept
        elif printed_disagrees:
            fr.warnings.append("SOURCES_DISAGREE")

        grounded = _grounded(f, fr.value, view.text) if view.text else False
        if grounded:
            fr.sources.append("text_layer")

        # confidence model (deliberately simple and explainable)
        if "fbr_qr" in fr.sources and not printed_disagrees:
            conf = 0.99
        elif "fbr_qr" in fr.sources and not tamper:
            conf = 0.9  # QR decoded deterministically; the AI's scan reading was noisy
        elif "fbr_qr" in fr.sources:
            conf = 0.5
        else:
            conf = 0.55
            if grounded:
                conf += 0.25
            conf += 0.08 * (len({s for s in fr.sources if s != "text_layer"}) - 1)
            if printed_disagrees:
                conf -= 0.3
            if not view.text:
                conf = min(conf, 0.8)
        fr.confidence = round(max(0.05, min(conf, 0.99)), 2)
        results[f] = fr

    # line items (AI only; checked arithmetically below)
    line_items = []
    if primary:
        for li in primary.get("line_items", []):
            try:
                qty_txt = re.sub(r"[^\d.]", "", li["quantity"] or "")
                qty = float(qty_txt) if qty_txt else 1.0
                amount = to_minor_units(li["amount"])
                unit = to_minor_units(li["unit_price"]) if (li["unit_price"] or "").strip() else round(amount / qty)
                line_items.append({"description": li["description"].strip(), "quantity": qty,
                                   "unit_price_minor": unit, "amount_minor": amount})
            except (NormalizationError, ValueError, ZeroDivisionError):
                global_warnings.append("LINE_ITEM_UNPARSEABLE")

    normalized, validation = _normalize_and_validate(results, line_items)
    global_warnings += validation

    # Arithmetic corroboration: a QR-verified total that equals subtotal + tax independently confirms both parts.
    tot, sub, tax = results["total"], results["subtotal"], results["tax"]
    if ("fbr_qr" in tot.sources and "PRINTED_VALUE_DIFFERS_FROM_FBR_QR" not in tot.warnings
            and None not in (normalized["subtotal_minor"], normalized["tax_minor"], normalized["total_minor"])
            and normalized["subtotal_minor"] + normalized["tax_minor"] == normalized["total_minor"]):
        for fr in (sub, tax):
            if not fr.warnings:
                fr.confidence = max(fr.confidence, 0.9)
                fr.sources.append("arithmetic")

    soft = {"SCAN_READING_DIFFERS_FROM_FBR_QR"}
    return {
        "fields": {k: v.__dict__ for k, v in results.items()},
        "line_items": line_items,
        "normalized": normalized,
        "warnings": global_warnings,
        "qr_found": qr is not None,
        "text_layer": bool(view.text),
        "ai_runs": runs,
        "duration_ms": int((time.monotonic() - t0) * 1000),
        "needs_review": [k for k, v in results.items()
                         if (k in REQUIRED and v.confidence < 0.8) or set(v.warnings) - soft],
    }


def _normalize_and_validate(results: dict[str, FieldResult], items: list[dict]) -> tuple[dict, list[str]]:
    w: list[str] = []
    out: dict = {}
    for f, fr in results.items():
        if fr.value is None:
            out[f] = None
            continue
        try:
            n = _norm(f, fr.value)
            out[f] = int(n) if f in AMOUNT_FIELDS else n
        except NormalizationError:
            out[f] = None
    for f in ("supplier_name", "buyer_name", "po_reference", "invoice_number"):
        if results[f].value:
            out[f] = results[f].value.strip()
    out["subtotal_minor"] = out.pop("subtotal", None)
    out["tax_minor"] = out.pop("tax", None)
    out["total_minor"] = out.pop("total", None)
    out["line_items"] = items
    st, tx, tt = out["subtotal_minor"], out["tax_minor"], out["total_minor"]
    if None not in (st, tx, tt) and st + tx != tt:
        w.append("ARITHMETIC_SUBTOTAL_PLUS_TAX_NE_TOTAL")
    if items and st is not None and sum(i["amount_minor"] for i in items) != st:
        w.append("LINE_ITEMS_DO_NOT_SUM_TO_SUBTOTAL")
    if out.get("invoice_date") and out.get("due_date") and out["due_date"] < out["invoice_date"]:
        w.append("DUE_DATE_BEFORE_INVOICE_DATE")
    return out, w
