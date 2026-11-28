import hashlib
import hmac
import json

import httpx

from app.config import get_settings
from app.services import whatsapp


def test_parse_template_and_interactive_replies():
    payload = {"entry": [{"changes": [{"value": {"messages": [
        {"from": "923001112233", "type": "button", "button": {"payload": "CONFIRM|tok1", "text": "Confirm"}},
        {"from": "923001112233", "type": "interactive",
         "interactive": {"type": "button_reply", "button_reply": {"id": "DISPUTE|tok2", "title": "Dispute"}}},
        {"from": "923001112233", "type": "text", "text": {"body": "hi"}},
        {"from": "923001112233", "type": "button", "button": {"payload": "HACK|tok3"}},
    ]}}]}]}
    assert whatsapp.parse_replies(payload) == [
        {"token": "tok1", "decision": "CONFIRM", "from_phone": "923001112233"},
        {"token": "tok2", "decision": "DISPUTE", "from_phone": "923001112233"},
    ]


def test_signature_verification(monkeypatch):
    monkeypatch.setattr(get_settings(), "whatsapp_app_secret", "app-secret")
    raw = json.dumps({"entry": []}).encode()
    good = "sha256=" + hmac.new(b"app-secret", raw, hashlib.sha256).hexdigest()
    assert whatsapp.verify_signature(raw, good)
    assert not whatsapp.verify_signature(raw, "sha256=" + "0" * 64)
    assert not whatsapp.verify_signature(raw, None)


def test_falls_back_to_template_outside_24h_window(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "whatsapp_token", "t")
    monkeypatch.setattr(s, "whatsapp_phone_number_id", "123")
    sent = []

    def fake_post(url, json=None, timeout=None, headers=None):
        sent.append(json)
        req = httpx.Request("POST", url)
        if json["type"] == "interactive":
            return httpx.Response(400, json={"error": {"code": 131047, "message": "Re-engagement message"}}, request=req)
        return httpx.Response(200, json={"messages": [{"id": "wamid.X"}]}, request=req)

    monkeypatch.setattr(whatsapp.httpx, "post", fake_post)
    res = whatsapp.send_ack_request("923001112233", token="tok", supplier="S", invoice_no="I", amount="PKR 1",
                                    due="2026-12-20", link="https://x/ack/tok")
    assert res == {"ok": True, "mode": "template", "error": None, "message_id": "wamid.X"}
    assert [m["type"] for m in sent] == ["interactive", "template"]
    buttons = sent[1]["template"]["components"][1:]
    assert buttons[0]["parameters"][0]["payload"] == "CONFIRM|tok"
