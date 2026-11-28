import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Deterministic, isolated test configuration (never touches the real .env keys or data/).
_TMP = tempfile.mkdtemp(prefix="vf-test-")
os.environ.update({
    "CHAIN_ID": "31337",
    "REGISTRY_ADDRESS": "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    "HMAC_SECRET": "test-secret",
    "ISSUER_PRIVATE_KEY": "0x" + "11" * 32,
    "BUYER_CUSTODIAL_PRIVATE_KEY": "0x" + "22" * 32,
    "REGISTRAR_PRIVATE_KEY": "0x" + "33" * 32,
    "BANK_A_PRIVATE_KEY": "0x" + "44" * 32,
    "BANK_B_PRIVATE_KEY": "0x" + "55" * 32,
    "BANK_C_PRIVATE_KEY": "0x" + "66" * 32,
    "GROQ_API_KEY": "",
    "N8N_SHARED_SECRET": "test-n8n-secret",
    "WHATSAPP_TOKEN": "",
    "DATA_DIR": _TMP,
    "STORE_BACKEND": "memory",
    # verifier URLs point nowhere: API tests exercise the orchestrator, not the verifier processes
    "VERIFIER_IDENTITY_URL": "http://127.0.0.1:9", "VERIFIER_INVOICE_URL": "http://127.0.0.1:9",
    "VERIFIER_BUYER_ACK_URL": "http://127.0.0.1:9", "VERIFIER_DUPLICATE_URL": "http://127.0.0.1:9",
})
