"""Direct WhatsApp Cloud API integration (n8n is optional).

Outbound: interactive Confirm/Dispute buttons. Inside the 24h customer-service window (the buyer messaged the business
number recently) no template approval is needed. Outside it, Meta requires an approved template, so we fall back to
`WHATSAPP_TEMPLATE_NAME` with quick-reply buttons.

Inbound: Meta calls POST /api/webhooks/whatsapp. The X-Hub-Signature-256 HMAC is verified with the app secret, and
button replies carry "CONFIRM|<token>" / "DISPUTE|<token>".
"""
from __future__ import annotations

import hashlib
import hmac
import logging

import httpx

from app.config import get_settings

log = logging.getLogger("whatsapp")
GRAPH = "https://graph.facebook.com/v21.0"
OUTSIDE_WINDOW_CODES = {131047, 131026, 470}  # re-engagement required / undeliverable outside session


def enabled() -> bool:
    s = get_settings()
    return bool(s.whatsapp_token and s.whatsapp_phone_number_id)


def _post(payload: dict) -> httpx.Response:
    s = get_settings()
    return httpx.post(f"{GRAPH}/{s.whatsapp_phone_number_id}/messages", json=payload, timeout=15,
                      headers={"Authorization": f"Bearer {s.whatsapp_token}"})


def send_ack_request(to: str, *, token: str, supplier: str, invoice_no: str, amount: str, due: str, link: str) -> dict:
    """Returns {"ok": bool, "mode": "interactive"|"template", "error": str|None, "message_id": str|None}."""
    body_text = (f"*VerityFlow invoice confirmation*\n\n{supplier} has submitted invoice {invoice_no} for {amount}, "
                 f"due {due}, to a bank for financing.\n\nDo you owe this invoice?\n\nDetails: {link}")
    interactive = {
        "messaging_product": "whatsapp", "to": to, "type": "interactive",
        "interactive": {
            "type": "button",
            "body": {"text": body_text[:1024]},
            "footer": {"text": "Your answer is digitally signed. Demo data."},
            "action": {"buttons": [
                {"type": "reply", "reply": {"id": f"CONFIRM|{token}", "title": "Confirm"}},
                {"type": "reply", "reply": {"id": f"DISPUTE|{token}", "title": "Dispute"}},
            ]},
        },
    }
    r = _post(interactive)
    if r.status_code < 300:
        return {"ok": True, "mode": "interactive", "error": None, "message_id": _msg_id(r)}
    code = (r.json().get("error") or {}).get("code") if r.headers.get("content-type", "").startswith("application/json") else None
    log.info("interactive send failed (%s): %s", code, r.text[:300])

    s = get_settings()
    template = {
        "messaging_product": "whatsapp", "to": to, "type": "template",
        "template": {
            "name": s.whatsapp_template_name, "language": {"code": s.whatsapp_template_lang},
            "components": [
                {"type": "body", "parameters": [{"type": "text", "text": v} for v in (supplier, invoice_no, amount, due)]},
                {"type": "button", "sub_type": "quick_reply", "index": "0",
                 "parameters": [{"type": "payload", "payload": f"CONFIRM|{token}"}]},
                {"type": "button", "sub_type": "quick_reply", "index": "1",
                 "parameters": [{"type": "payload", "payload": f"DISPUTE|{token}"}]},
            ],
        },
    }
    r2 = _post(template)
    if r2.status_code < 300:
        return {"ok": True, "mode": "template", "error": None, "message_id": _msg_id(r2)}
    return {"ok": False, "mode": "template", "error": f"interactive: {r.text[:200]} | template: {r2.text[:200]}",
            "message_id": None}


def _msg_id(r: httpx.Response) -> str | None:
    try:
        return r.json()["messages"][0]["id"]
    except (KeyError, IndexError, ValueError):
        return None


def verify_signature(raw: bytes, header: str | None) -> bool:
    secret = get_settings().whatsapp_app_secret
    if not secret:
        return True  # signature check disabled when no app secret configured (documented demo setting)
    if not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header.removeprefix("sha256="))


def parse_replies(payload: dict) -> list[dict]:
    """Extract {token, decision, from_phone} from a WhatsApp webhook payload."""
    out = []
    for entry in payload.get("entry", []):
        for ch in entry.get("changes", []):
            for m in (ch.get("value") or {}).get("messages", []) or []:
                pid = (m.get("button") or {}).get("payload") or \
                      ((m.get("interactive") or {}).get("button_reply") or {}).get("id")
                if not pid or "|" not in pid:
                    continue
                decision, token = pid.split("|", 1)
                if decision in ("CONFIRM", "DISPUTE"):
                    out.append({"token": token, "decision": decision, "from_phone": m.get("from")})
    return out
