"""EIP-712 typed-data signing that matches VerityRegistry.attestationDigest() byte-for-byte."""
from __future__ import annotations

from eth_account import Account
from eth_account.messages import encode_typed_data
from eth_utils import to_bytes, to_checksum_address

from app.config import get_settings

ATTESTATION_TYPES = {
    "Attestation": [
        {"name": "receivableId", "type": "bytes32"},
        {"name": "commitment", "type": "bytes32"},
        {"name": "verifiedValue", "type": "uint256"},
        {"name": "checkType", "type": "uint8"},
        {"name": "result", "type": "uint8"},
        {"name": "evidenceHash", "type": "bytes32"},
        {"name": "policyVersion", "type": "bytes32"},
        {"name": "issuedAt", "type": "uint64"},
        {"name": "expiresAt", "type": "uint64"},
    ]
}

CREDENTIAL_TYPES = {
    "BusinessCredential": [
        {"name": "credentialId", "type": "bytes32"},
        {"name": "subjectNtn", "type": "string"},
        {"name": "legalName", "type": "string"},
        {"name": "role", "type": "string"},
        {"name": "holder", "type": "address"},
        {"name": "issuedAt", "type": "uint64"},
        {"name": "expiresAt", "type": "uint64"},
    ]
}

BUYER_ACK_TYPES = {
    "BuyerAcknowledgment": [
        {"name": "commitment", "type": "bytes32"},
        {"name": "buyerNtn", "type": "string"},
        {"name": "totalMinor", "type": "uint256"},
        {"name": "decision", "type": "string"},
        {"name": "channel", "type": "string"},
        {"name": "timestamp", "type": "uint64"},
    ]
}


def policy_bytes32(version: str) -> str:
    """Solidity `bytes32 x = "VF-BASE-1"` → left-aligned, zero-padded."""
    raw = version.encode()
    if len(raw) > 32:
        raise ValueError("policy version too long")
    return "0x" + raw.hex().ljust(64, "0")


def registry_domain() -> dict:
    s = get_settings()
    return {
        "name": "VerityFlow",
        "version": "1",
        "chainId": s.chain_id,
        "verifyingContract": to_checksum_address(s.registry_address) if s.registry_address else "0x" + "00" * 20,
    }


def issuer_domain() -> dict:
    return {"name": "VerityFlow Credential Issuer", "version": "1", "chainId": get_settings().chain_id}


def ack_domain() -> dict:
    return {"name": "VerityFlow Buyer Acknowledgment", "version": "1", "chainId": get_settings().chain_id}


def attestation_message(a: dict) -> dict:
    return {
        "receivableId": to_bytes(hexstr=a["receivable_id"]),
        "commitment": to_bytes(hexstr=a["commitment"]),
        "verifiedValue": int(a["verified_value"]),
        "checkType": int(a["check_type"]),
        "result": int(a["result"]),
        "evidenceHash": to_bytes(hexstr=a["evidence_hash"]),
        "policyVersion": to_bytes(hexstr=a["policy_version"]),
        "issuedAt": int(a["issued_at"]),
        "expiresAt": int(a["expires_at"]),
    }


def _sign(domain: dict, types: dict, message: dict, private_key: str) -> str:
    signed = Account.sign_typed_data(private_key, domain, types, message)
    return "0x" + signed.signature.hex().removeprefix("0x")


def _recover(domain: dict, types: dict, message: dict, signature: str) -> str:
    encoded = encode_typed_data(domain_data=domain, message_types=types, message_data=message)
    return Account.recover_message(encoded, signature=signature)


def sign_attestation(a: dict, private_key: str) -> str:
    return _sign(registry_domain(), ATTESTATION_TYPES, attestation_message(a), private_key)


def recover_attestation_signer(a: dict, signature: str) -> str:
    return _recover(registry_domain(), ATTESTATION_TYPES, attestation_message(a), signature)


def credential_message(c: dict) -> dict:
    return {
        "credentialId": to_bytes(hexstr=c["credential_id"]),
        "subjectNtn": c["subject_ntn"],
        "legalName": c["legal_name"],
        "role": c["role"],
        "holder": to_checksum_address(c["holder"]),
        "issuedAt": int(c["issued_at"]),
        "expiresAt": int(c["expires_at"]),
    }


def sign_credential(c: dict, private_key: str) -> str:
    return _sign(issuer_domain(), CREDENTIAL_TYPES, credential_message(c), private_key)


def recover_credential_signer(c: dict, signature: str) -> str:
    return _recover(issuer_domain(), CREDENTIAL_TYPES, credential_message(c), signature)


def ack_message(ack: dict) -> dict:
    return {
        "commitment": to_bytes(hexstr=ack["commitment"]),
        "buyerNtn": ack["buyer_ntn"],
        "totalMinor": int(ack["total_minor"]),
        "decision": ack["decision"],
        "channel": ack["channel"],
        "timestamp": int(ack["timestamp"]),
    }


def sign_buyer_ack(ack: dict, private_key: str) -> str:
    return _sign(ack_domain(), BUYER_ACK_TYPES, ack_message(ack), private_key)


def recover_buyer_ack_signer(ack: dict, signature: str) -> str:
    return _recover(ack_domain(), BUYER_ACK_TYPES, ack_message(ack), signature)


def address_of(private_key: str) -> str:
    return Account.from_key(private_key).address
