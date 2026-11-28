"""Workflow assistant (spec §14.3): explains a case or receivable in plain English or Urdu.

Read-only and grounded: the model only sees a facts bundle assembled from the system's own records,
is told to use nothing else, and cannot trigger any state change. If Groq is unavailable a
deterministic explanation is returned instead.
"""
from __future__ import annotations

from app.chain.client import get_chain
from app.config import get_settings
from app.domain.models import CheckType
from app.extraction.groq_client import GroqError, chat_json
from app.store import get_store

SCHEMA = {
    "type": "object",
    "properties": {
        "headline": {"type": "string"},
        "explanation": {"type": "array", "items": {"type": "string"}},
        "next_steps": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["headline", "explanation", "next_steps"],
    "additionalProperties": False,
}

SYSTEM = """You are the VerityFlow workflow assistant for suppliers and bank officers in Pakistan.
Explain the situation using ONLY the FACTS JSON provided. Never invent amounts, names, dates or reasons.
If a fact is missing, say it is not available. Never claim a loan is approved: banks make their own credit decisions.
Amounts are in PKR; FACTS amounts are already formatted. Reason codes are machine codes: translate them into plain language.
Keep it short: headline <= 15 words, 2-5 explanation bullets, 1-3 next steps.
Language: {language}. If Urdu, write natural Urdu in Urdu script (keep numbers, PKR amounts and codes in Latin digits)."""

REASON_TEXT = {
    "FBR_INVOICE_NUMBER_MISSING": "the invoice has no FBR digital-invoice number",
    "FBR_INVOICE_NOT_FOUND": "the FBR number was not found in the FBR registry",
    "FBR_AMOUNT_MISMATCH": "the amount differs from the FBR record",
    "BUYER_DISPUTED_INVOICE": "the buyer disputed the invoice",
    "BUYER_ACK_NOT_RECEIVED": "the buyer has not confirmed yet",
    "POSSIBLE_DUPLICATE_FOUND": "a very similar invoice is already registered",
    "EXACT_RECEIVABLE_MATCH": "this invoice is already registered",
    "CREDENTIAL_EXPIRED": "the supplier's business credential has expired",
    "CREDENTIAL_REVOKED": "the supplier's business credential was revoked",
}


def _pkr(minor: int | None) -> str:
    return "n/a" if minor is None else f"PKR {minor / 100:,.0f}"


def facts_for_case(case_id: str) -> dict:
    store = get_store()
    c = store.get("verification_cases", case_id)
    if not c:
        raise KeyError(case_id)
    atts = store.find("attestations", case_id=case_id)
    return {
        "kind": "verification_case",
        "status": c["status"],
        "stage": c.get("stage"),
        "invoice_value": _pkr(c["face_value"]),
        "policy": c["policy_id"],
        "policy_reasons": c.get("reasons", []),
        "checks": [{"check": CheckType(int(a["check_type"])).name, "verifier": a["verifier_name"],
                    "result": ["", "PASS", "FAIL", "REVIEW"][int(a["result"])], "reason_codes": a.get("reason_codes", [])}
                   for a in atts],
        "registered_on_chain": c["status"] == "REGISTERED",
        "eligible_capacity": _pkr(c["verified_value"] * c["advance_rate_bps"] // 10_000) if c["status"] == "REGISTERED" else None,
        "buyer_answer": (c.get("buyer_ack") or {}).get("ack", {}).get("decision"),
    }


def facts_for_receivable(rid: str, viewer_org: str) -> dict:
    store = get_store()
    r = store.get("receivables", rid)
    if not r:
        raise KeyError(rid)
    chain = get_chain().receivable(rid) if get_chain().enabled else None
    own = [x for x in store.find("reservations", org_id=viewer_org, receivable_id=rid)]
    rejected = [e for e in store.find("events", receivable_id=rid)
                if e["type"].endswith("_REJECTED") and e.get("org_id") == viewer_org][-3:]
    return {
        "kind": "receivable",
        "invoice_value": _pkr(r["face_value"]),
        "advance_rate_percent": r["advance_rate_bps"] / 100,
        "eligible_capacity": _pkr(r["eligible_capacity"]),
        "financed_total": _pkr(chain["allocated"]) if chain else None,
        "reserved_total": _pkr(chain["reserved"]) if chain else None,
        "available_now": _pkr(chain["available"]) if chain else None,
        "frozen_for_dispute": bool(chain and chain["frozen"]),
        "your_reservations": [{"amount": _pkr(x["amount"]), "status": x["status"]} for x in own],
        "your_recent_rejections": [e["data"].get("message") for e in rejected],
        "verification": "4 independent verifiers signed PASS; the contract re-checked their signatures",
    }


def _fallback(facts: dict, language: str) -> dict:
    if facts["kind"] == "verification_case":
        reasons = [REASON_TEXT.get(r.split(":")[-1], r) for r in facts["policy_reasons"]]
        head = {"REGISTERED": "Verified and registered on the shared registry",
                "REJECTED": "Verification failed", "REVIEW_REQUIRED": "Needs manual review",
                "PENDING": "Waiting for a required check", "DUPLICATE": "Already registered"}.get(facts["status"], facts["status"])
        return {"headline": head, "explanation": reasons or [f"Status: {facts['status']}"],
                "next_steps": ["Check the reasons above and correct the evidence if needed."], "source": "rules",
                "language": "en"}
    return {"headline": f"{facts['available_now']} still available to finance",
            "explanation": [f"Eligible capacity {facts['eligible_capacity']}; financed {facts['financed_total']}; "
                            f"reserved {facts['reserved_total']}."] + [m for m in facts["your_recent_rejections"] if m],
            "next_steps": ["Request at most the available amount."], "source": "rules", "language": "en"}


def explain(facts: dict, language: str = "en") -> dict:
    s = get_settings()
    lang = "Urdu" if language == "ur" else "English"
    if not s.groq_api_key:
        return _fallback(facts, language)
    import json
    try:
        out, meta = chat_json(model=s.groq_text_model, system=SYSTEM.format(language=lang),
                              user_content="FACTS:\n" + json.dumps(facts, ensure_ascii=False),
                              schema=SCHEMA, schema_name="explanation", temperature=0.2)
        return {**out, "source": meta["model"], "language": language, "facts": facts}
    except GroqError:
        return _fallback(facts, language)
