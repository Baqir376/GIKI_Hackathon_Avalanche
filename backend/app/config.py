"""Runtime configuration. All values come from environment / .env (see .env.example)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(ROOT / ".env", ".env"), extra="ignore")

    # ── App ──────────────────────────────────────────────────────────
    app_env: str = "dev"
    public_app_url: str = "http://localhost:3000"
    demo_auth: bool = True  # accept X-Demo-User header (hackathon demo only)
    data_dir: Path = ROOT / "data"
    cors_origins: str = "http://localhost:3000"

    # ── Chain ────────────────────────────────────────────────────────
    chain_rpc_url: str = "http://127.0.0.1:8545"
    chain_id: int = 31337
    registry_address: str = ""
    explorer_tx_url: str = "https://testnet.snowtrace.io/tx/"
    submit_reverting_txs: bool = True  # send rejected txs on-chain so the revert is publicly visible
    policy_version: str = "VF-BASE-1"
    advance_rate_bps: int = 8000
    attestation_ttl_seconds: int = 6 * 3600

    admin_private_key: str = ""
    registrar_private_key: str = ""
    bank_a_private_key: str = ""
    bank_b_private_key: str = ""
    bank_c_private_key: str = ""
    issuer_private_key: str = ""
    buyer_custodial_private_key: str = ""

    # ── Verifiers ────────────────────────────────────────────────────
    verifier_identity_url: str = "http://127.0.0.1:8101"
    verifier_invoice_url: str = "http://127.0.0.1:8102"
    verifier_buyer_ack_url: str = "http://127.0.0.1:8103"
    verifier_duplicate_url: str = "http://127.0.0.1:8104"
    verifier_type: str = ""  # set only inside a verifier process
    verifier_private_key: str = ""

    # ── Privacy ──────────────────────────────────────────────────────
    hmac_secret: str = "dev-only-change-me"
    hmac_key_version: str = "k1"

    # ── AI (Groq) ────────────────────────────────────────────────────
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_vision_model: str = "qwen/qwen3.8-27b"
    groq_text_model: str = "openai/gpt-oss-120b"

    # ── Storage ──────────────────────────────────────────────────────
    store_backend: str = "memory"  # memory | supabase
    supabase_url: str = ""
    supabase_service_role_key: str = ""

    # ── WhatsApp (direct Cloud API; n8n optional) ────────────────────
    whatsapp_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_verify_token: str = ""
    whatsapp_app_secret: str = ""
    whatsapp_template_name: str = "verityflow_invoice_confirm"
    whatsapp_template_lang: str = "en"

    # ── WhatsApp via n8n (alternative) ───────────────────────────────
    n8n_buyer_ack_webhook: str = ""
    n8n_shared_secret: str = "dev-n8n-secret"
    buyer_demo_phone: str = ""

    @property
    def bank_keys(self) -> dict[str, str]:
        return {"bank_a": self.bank_a_private_key, "bank_b": self.bank_b_private_key, "bank_c": self.bank_c_private_key}

    @property
    def verifier_urls(self) -> dict[int, str]:
        return {
            1: self.verifier_identity_url,
            2: self.verifier_invoice_url,
            3: self.verifier_buyer_ack_url,
            4: self.verifier_duplicate_url,
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
