"""Core domain types shared by the orchestrator and verifier services."""
from __future__ import annotations

from enum import IntEnum, StrEnum

from pydantic import BaseModel, Field


class CheckType(IntEnum):
    IDENTITY = 1
    INVOICE = 2
    BUYER_ACK = 3
    DUPLICATE = 4


class ResultCode(IntEnum):
    PASS = 1
    FAIL = 2
    REVIEW = 3


class CaseStatus(StrEnum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"
    REVIEW_REQUIRED = "REVIEW_REQUIRED"
    REGISTERED = "REGISTERED"
    DUPLICATE = "DUPLICATE"


class MatchOutcome(StrEnum):
    NO_MATCH = "NO_MATCH"
    EXACT_MATCH = "EXACT_MATCH"
    POSSIBLE_MATCH = "POSSIBLE_MATCH"


class LineItem(BaseModel):
    description: str
    quantity: float
    unit_price_minor: int
    amount_minor: int


class InvoiceFields(BaseModel):
    """Human-confirmed invoice fields. Amounts in integer minor units (paisa)."""

    supplier_name: str
    supplier_ntn: str
    buyer_name: str
    buyer_ntn: str
    invoice_number: str
    fbr_invoice_number: str | None = None
    invoice_date: str  # ISO 8601
    due_date: str  # ISO 8601
    currency: str = "PKR"
    subtotal_minor: int
    tax_minor: int
    total_minor: int
    po_reference: str | None = None
    line_items: list[LineItem] = Field(default_factory=list)


class Attestation(BaseModel):
    """Mirror of the on-chain EIP-712 Attestation struct + off-chain metadata."""

    receivable_id: str  # 0x bytes32
    commitment: str  # 0x bytes32
    verified_value: int
    check_type: CheckType
    result: ResultCode
    evidence_hash: str  # 0x bytes32
    policy_version: str  # 0x bytes32
    issued_at: int
    expires_at: int
    # off-chain
    verifier_address: str
    verifier_name: str
    signature: str
    reason_codes: list[str] = Field(default_factory=list)
    details: dict = Field(default_factory=dict)
