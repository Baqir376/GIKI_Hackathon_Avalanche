"""Hosted mode (small cloud instances): the four verifier nodes in ONE process, each mounted at its own path and
each signing with its OWN key. Signatures and on-chain checks are identical to four separate processes; only
process isolation is traded for memory.

Run:  uvicorn app.verifiers.hosted:app --port 8100
      VERIFIER_IDENTITY_URL=http://127.0.0.1:8100/identity  (… /invoice, /buyer_ack, /duplicate)
Keys: VERIFIER_IDENTITY_PRIVATE_KEY, VERIFIER_INVOICE_PRIVATE_KEY, VERIFIER_BUYER_ACK_PRIVATE_KEY, VERIFIER_DUPLICATE_PRIVATE_KEY
"""
import os

from fastapi import FastAPI

from app.verifiers.service import build_app

app = FastAPI(title="VerityFlow verifier nodes (hosted)")
for vtype in ("identity", "invoice", "buyer_ack", "duplicate"):
    app.mount(f"/{vtype}", build_app(vtype, os.environ.get(f"VERIFIER_{vtype.upper()}_PRIVATE_KEY")))


@app.get("/health")
def health():
    return {"ok": True, "nodes": ["identity", "invoice", "buyer_ack", "duplicate"]}
