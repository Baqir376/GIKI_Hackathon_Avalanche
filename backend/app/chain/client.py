"""Avalanche (Fuji / local Anvil) client for VerityRegistry.

The contract is authoritative for capacity. This client never reports success before a mined
receipt with status=1. Rejections are decoded from custom errors into readable reasons.
"""
from __future__ import annotations

import json
import threading
import time
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from eth_abi import decode as abi_decode
from eth_account import Account
from eth_utils import keccak, to_bytes, to_checksum_address
from web3 import Web3
from requests.exceptions import ConnectionError as RequestsConnectionError, HTTPError, Timeout
from web3.exceptions import ContractCustomError, ContractLogicError, Web3RPCError
from web3.providers.rpc.utils import ExceptionRetryConfiguration

from app.config import get_settings

ABI_PATH = Path(__file__).resolve().parents[1] / "VerityRegistry.abi.json"
FIXED_GAS = 900_000  # used when deliberately submitting a tx that simulation says will revert

PKR_FMT_ERRORS = {"InsufficientCapacity"}


@dataclass
class TxResult:
    ok: bool
    tx_hash: str | None = None
    explorer_url: str | None = None
    block_number: int | None = None
    error_name: str | None = None
    error_args: dict = field(default_factory=dict)
    message: str = ""
    onchain: bool = False  # True if a tx was actually mined (success or revert)
    events: list[dict] = field(default_factory=list)

    def to_dict(self) -> dict:
        return self.__dict__.copy()


def _hex(v: Any) -> Any:
    if isinstance(v, (bytes, bytearray)):
        return "0x" + bytes(v).hex()
    if isinstance(v, (list, tuple)):
        return [_hex(x) for x in v]
    if isinstance(v, dict):
        return {k: _hex(x) for k, x in v.items()}
    return v


def b32(value: str | bytes) -> bytes:
    if isinstance(value, bytes):
        return value.ljust(32, b"\0")
    if value.startswith("0x") and len(value) == 66:
        return to_bytes(hexstr=value)
    raw = value.encode()
    if len(raw) > 32:
        raise ValueError("value too long for bytes32")
    return raw.ljust(32, b"\0")


class ChainClient:
    def __init__(self) -> None:
        s = get_settings()
        self.settings = s
        # Public RPCs (Fuji) rate-limit with HTTP 429: retry read calls with real exponential backoff.
        # Only read methods are on web3's retry allowlist, so a transaction is never sent twice.
        retry = ExceptionRetryConfiguration(errors=(RequestsConnectionError, HTTPError, Timeout), retries=6, backoff_factor=0.6)
        self.w3 = Web3(Web3.HTTPProvider(s.chain_rpc_url, request_kwargs={"timeout": 30}, exception_retry_configuration=retry))
        self._cache: dict[tuple, tuple[float, Any]] = {}
        self.abi = json.loads(ABI_PATH.read_text())
        self.address = to_checksum_address(s.registry_address) if s.registry_address else None
        self.contract = self.w3.eth.contract(address=self.address, abi=self.abi) if self.address else None
        self._locks: dict[str, threading.Lock] = {}
        self._errors = self._build_error_map()
        self._event_topics = {
            "0x" + keccak(text=f"{e['name']}({','.join(i['type'] for i in e['inputs'])})").hex(): e["name"]
            for e in self.abi if e["type"] == "event"
        }

    # ─────────────────────────── helpers ───────────────────────────
    def _cached(self, key: tuple, ttl: float, fn):
        """Tiny TTL cache for read calls, so UI polling doesn't hammer a rate-limited public RPC."""
        hit = self._cache.get(key)
        if hit and time.monotonic() - hit[0] < ttl:
            return hit[1]
        val = fn()
        self._cache[key] = (time.monotonic(), val)
        return val

    def invalidate(self, receivable_id: str | None = None) -> None:
        for k in list(self._cache):
            if receivable_id is None or (len(k) > 1 and k[1] == receivable_id) or k[0] == "now":
                self._cache.pop(k, None)

    def block_number(self) -> int:
        return self._cached(("block",), 2.0, lambda: self.w3.eth.block_number)

    @property
    def enabled(self) -> bool:
        return self.contract is not None

    def _build_error_map(self) -> dict[str, tuple[str, list[str], list[str]]]:
        out = {}
        for e in self.abi:
            if e["type"] != "error":
                continue
            types = [i["type"] for i in e["inputs"]]
            sel = "0x" + keccak(text=f"{e['name']}({','.join(types)})")[:4].hex()
            out[sel] = (e["name"], [i["name"] for i in e["inputs"]], types)
        # OpenZeppelin AccessControl / ECDSA errors are in the ABI already via inheritance.
        return out

    def decode_error(self, data: str | bytes | None) -> tuple[str, dict]:
        if not data:
            return "Reverted", {}
        if isinstance(data, (bytes, bytearray)):
            data = "0x" + bytes(data).hex()
        if not isinstance(data, str):
            data = str(data)
        sel, body = data[:10], data[10:]
        if sel in self._errors:
            name, names, types = self._errors[sel]
            values = abi_decode(types, bytes.fromhex(body)) if types else ()
            return name, {n: _hex(v) for n, v in zip(names, values, strict=True)}
        return "Reverted", {"data": data}

    @staticmethod
    def _extract_revert_data(exc: Exception) -> str | None:
        data = getattr(exc, "data", None)
        if isinstance(data, dict):
            data = data.get("data")
        if data:
            return data if isinstance(data, str) else "0x" + bytes(data).hex()
        if exc.args and isinstance(exc.args[0], str) and exc.args[0].startswith("0x"):
            return exc.args[0]
        if len(exc.args) > 1 and isinstance(exc.args[1], str) and exc.args[1].startswith("0x"):
            return exc.args[1]
        return None

    def _lock(self, address: str) -> threading.Lock:
        return self._locks.setdefault(address, threading.Lock())

    def tx_url(self, tx_hash: str) -> str:
        return f"{self.settings.explorer_tx_url}{tx_hash}"

    # ─────────────────────────── core send ──────────────────────────
    def send(self, fn, private_key: str, *, force_onchain: bool | None = None) -> TxResult:
        """Simulate, then submit. If simulation reverts and force_onchain, submit anyway with a fixed
        gas limit so the rejection is recorded publicly on-chain."""
        if not self.enabled:
            return TxResult(False, message="Chain not configured (REGISTRY_ADDRESS empty)")
        acct = Account.from_key(private_key)
        force = self.settings.submit_reverting_txs if force_onchain is None else force_onchain
        sim_error: tuple[str, dict] | None = None
        gas: int | None = None
        try:
            gas = int(fn.estimate_gas({"from": acct.address}) * 1.25)
        except (ContractCustomError, ContractLogicError, Web3RPCError, ValueError) as exc:
            sim_error = self.decode_error(self._extract_revert_data(exc))
            if not force:
                return TxResult(False, error_name=sim_error[0], error_args=sim_error[1],
                                message=self.humanize(*sim_error))
            gas = FIXED_GAS

        with self._lock(acct.address):
            tx = fn.build_transaction({
                "from": acct.address,
                "nonce": self.w3.eth.get_transaction_count(acct.address, "pending"),
                "chainId": self.settings.chain_id,
                "gas": gas,
            })
            signed = acct.sign_transaction(tx)
            tx_hash = self.w3.eth.send_raw_transaction(signed.raw_transaction)
        receipt = self.w3.eth.wait_for_transaction_receipt(tx_hash, timeout=120)
        self.invalidate()  # state changed (or a revert was mined): drop cached reads
        h = "0x" + receipt["transactionHash"].hex().removeprefix("0x")
        if receipt["status"] == 1:
            return TxResult(True, h, self.tx_url(h), receipt["blockNumber"], onchain=True,
                            message="Confirmed on-chain", events=self.decode_receipt_events(receipt))
        name, args = sim_error or self._replay_revert(tx, receipt["blockNumber"])
        return TxResult(False, h, self.tx_url(h), receipt["blockNumber"], name, args, self.humanize(name, args),
                        onchain=True)

    def _replay_revert(self, tx: dict, block: int) -> tuple[str, dict]:
        try:
            self.w3.eth.call({k: tx[k] for k in ("from", "to", "data")}, block)
        except (ContractCustomError, ContractLogicError, Web3RPCError, ValueError) as exc:
            return self.decode_error(self._extract_revert_data(exc))
        return "Reverted", {}

    @staticmethod
    def humanize(name: str, args: dict) -> str:
        def pkr(v: int) -> str:
            return f"PKR {int(v) / 100:,.0f}"
        return {
            "InsufficientCapacity": lambda: f"Rejected: requested {pkr(args.get('requested', 0))} but only "
                                            f"{pkr(args.get('available', 0))} of eligible capacity remains.",
            "DuplicateReceivable": lambda: "Rejected: this receivable is already registered "
                                           f"({str(args.get('existingReceivableId'))[:10]}…).",
            "UnauthorizedVerifier": lambda: f"Rejected: attestation #{args.get('index')} was signed by "
                                            f"{args.get('signer')}, which is not an authorized verifier for that check.",
            "AttestationSubjectMismatch": lambda: "Rejected: submitted values differ from what the verifiers signed.",
            "AttestationExpired": lambda: "Rejected: a verifier attestation has expired; re-verification needed.",
            "AttestationNotPassing": lambda: "Rejected: a required check did not pass.",
            "MissingRequiredChecks": lambda: "Rejected: not all required verification checks are present.",
            "ReservationIdUsed": lambda: "Rejected: this reservation/request ID was already used (replay blocked).",
            "ReservationExpiredAlready": lambda: "Rejected: the reservation has expired and cannot be finalized.",
            "ReservationNotActive": lambda: "Rejected: the reservation is not active.",
            "NotReservationOwner": lambda: "Rejected: only the reserving bank can do this.",
            "ReceivableIsFrozen": lambda: "Rejected: the receivable is frozen due to a dispute.",
            "AccessControlUnauthorizedAccount": lambda: "Rejected: caller lacks the required on-chain role.",
            "InvalidExpiry": lambda: "Rejected: reservation expiry outside policy window.",
            "SettlementRefUsed": lambda: "Rejected: this settlement reference was already used (replay blocked).",
            "RepaymentExceedsOutstanding": lambda: f"Rejected: repayment {pkr(args.get('amount', 0))} exceeds the bank's "
                                                   f"outstanding claim of {pkr(args.get('outstanding', 0))}.",
            "InvalidAmount": lambda: "Rejected: amount must be positive.",
        }.get(name, lambda: f"Rejected by contract: {name}")()

    # ─────────────────────────── events ─────────────────────────────
    def decode_log(self, log) -> dict | None:
        topic0 = "0x" + bytes(log["topics"][0]).hex()
        name = self._event_topics.get(topic0)
        if not name:
            return None
        ev = self.contract.events[name]().process_log(log)
        return {
            "event": name,
            "args": _hex(dict(ev["args"])),
            "tx_hash": "0x" + bytes(log["transactionHash"]).hex(),
            "block_number": log["blockNumber"],
            "log_index": log["logIndex"],
        }

    def decode_receipt_events(self, receipt) -> list[dict]:
        out = []
        for log in receipt["logs"]:
            if self.address and to_checksum_address(log["address"]) == self.address:
                d = self.decode_log(log)
                if d:
                    out.append(d)
        return out

    def get_logs(self, from_block: int, to_block: int) -> list[dict]:
        logs = self.w3.eth.get_logs({"address": self.address, "fromBlock": from_block, "toBlock": to_block})
        return [d for d in (self.decode_log(log_) for log_ in logs) if d]

    # ─────────────────────────── contract API ───────────────────────
    def register_receivable(self, params: dict, attestations: list[dict], signatures: list[str], private_key: str,
                            force_onchain: bool | None = None) -> TxResult:
        p = (b32(params["receivable_id"]), b32(params["commitment"]), params["currency"].encode()[:3],
             int(params["face_value"]), int(params["verified_value"]), int(params["advance_rate_bps"]))
        atts = [(b32(a["receivable_id"]), b32(a["commitment"]), int(a["verified_value"]), int(a["check_type"]),
                 int(a["result"]), b32(a["evidence_hash"]), b32(a["policy_version"]), int(a["issued_at"]),
                 int(a["expires_at"])) for a in attestations]
        sigs = [to_bytes(hexstr=s) for s in signatures]
        return self.send(self.contract.functions.registerReceivable(p, atts, sigs), private_key,
                         force_onchain=force_onchain)

    def reserve(self, receivable_id: str, reservation_id: str, amount: int, expires_at: int, private_key: str,
                force_onchain: bool | None = None) -> TxResult:
        fn = self.contract.functions.reserveFinancing(b32(receivable_id), b32(reservation_id), int(amount), int(expires_at))
        return self.send(fn, private_key, force_onchain=force_onchain)

    def finalize(self, reservation_id: str, private_key: str) -> TxResult:
        return self.send(self.contract.functions.finalizeReservation(b32(reservation_id)), private_key)

    def cancel(self, reservation_id: str, private_key: str) -> TxResult:
        return self.send(self.contract.functions.cancelReservation(b32(reservation_id)), private_key)

    def expire(self, reservation_id: str, private_key: str) -> TxResult:
        return self.send(self.contract.functions.expireReservation(b32(reservation_id)), private_key)

    def freeze(self, receivable_id: str, reason: str, private_key: str) -> TxResult:
        return self.send(self.contract.functions.freezeReceivable(b32(receivable_id), keccak(text=reason)), private_key)

    def unfreeze(self, receivable_id: str, reason: str, private_key: str) -> TxResult:
        return self.send(self.contract.functions.unfreezeReceivable(b32(receivable_id), keccak(text=reason)), private_key)

    def record_repayment(self, receivable_id: str, bank: str, amount: int, settlement_ref: str, private_key: str) -> TxResult:
        """FR-FIN-08: an authorized settlement actor records a principal repayment against one bank's allocation."""
        fn = self.contract.functions.recordRepayment(b32(receivable_id), to_checksum_address(bank), int(amount), b32(settlement_ref))
        return self.send(fn, private_key)

    # views
    def repaid_total(self, receivable_id: str) -> int:
        if not any(e.get("name") == "repaidTotal" for e in self.abi):
            return 0
        try:
            return self._cached(("repaid", receivable_id), 2.0, lambda: self.contract.functions.repaidTotal(b32(receivable_id)).call())
        except Exception:  # an older deployment without settlement support
            return 0

    def supports_settlement(self) -> bool:
        """True when the deployed contract has recordRepayment (V2)."""
        def probe() -> bool:
            try:
                role = self.contract.functions.SETTLEMENT_ROLE().call()
                return bool(role)
            except Exception:
                return False
        return self._cached(("supports_settlement",), 300, probe)

    def network_state(self, accounts: dict[str, str]) -> dict:
        """Governance view: policy + on-chain role of each known account (cached; the public RPC rate-limits)."""
        return self._cached(("network",), 20.0, lambda: self._network_state(accounts))

    def _network_state(self, accounts: dict[str, str]) -> dict:
        c = self.contract.functions
        roles = {name: getattr(c, name)().call() for name in ("BANK_ROLE", "VERIFIER_ROLE", "REGISTRAR_ROLE", "DISPUTE_ROLE")}
        roles["DEFAULT_ADMIN_ROLE"] = b"\0" * 32
        if self.supports_settlement():
            roles["SETTLEMENT_ROLE"] = c.SETTLEMENT_ROLE().call()
        out = []
        for label, addr in accounts.items():
            a = to_checksum_address(addr)
            held = [r for r, h in roles.items() if c.hasRole(h, a).call()]
            name = c.institutionName(a).call().rstrip(b"\0").decode(errors="ignore")
            out.append({"label": label, "address": a, "roles": held, "name": name,
                        "check_type": c.verifierCheckType(a).call() if "VERIFIER_ROLE" in held else 0})
        pv = c.activePolicyVersion().call().rstrip(b"\0").decode(errors="ignore")
        return {"accounts": out, "policy_version": pv, "max_advance_rate_bps": c.maxAdvanceRateBps().call(),
                "max_reservation_ttl": c.maxReservationTtl().call(), "settlement_supported": self.supports_settlement()}

    def receivable(self, receivable_id: str) -> dict | None:
        return self._cached(("receivable", receivable_id), 2.0, lambda: self._receivable(receivable_id))

    def _receivable(self, receivable_id: str) -> dict | None:
        r = self.contract.functions.getReceivable(b32(receivable_id)).call()
        keys = ("commitment", "currency", "status", "frozen", "advance_rate_bps", "created_at", "registrar",
                "face_value", "verified_value", "eligible_capacity", "reserved", "allocated", "certificate_hash")
        d = dict(zip(keys, _hex(list(r)), strict=True))
        if d["status"] == 0:
            return None
        d["status"] = ["NONE", "VERIFIED", "FINANCING_ACTIVE", "PARTIALLY_SETTLED", "SETTLED"][d["status"]]
        d["available"] = d["eligible_capacity"] - d["reserved"] - d["allocated"]
        return d

    def reservation(self, reservation_id: str) -> dict:
        r = self.contract.functions.getReservation(b32(reservation_id)).call()
        d = dict(zip(("receivable_id", "bank", "amount", "expires_at", "status"), _hex(list(r)), strict=True))
        d["status"] = ["NONE", "ACTIVE", "FINALIZED", "CANCELLED", "EXPIRED"][d["status"]]
        return d

    def receivable_by_commitment(self, commitment: str) -> str | None:
        rid = self.contract.functions.receivableByCommitment(b32(commitment)).call()
        return None if rid == b"\0" * 32 else "0x" + rid.hex()

    def bank_allocated(self, receivable_id: str, bank: str) -> int:
        return self._cached(("bank_allocated", receivable_id, bank), 2.0,
                            lambda: self.contract.functions.bankAllocated(b32(receivable_id), to_checksum_address(bank)).call())

    def authorized_verifiers(self, candidates: list[str]) -> dict[str, int]:
        return self._cached(("verifiers", tuple(sorted(a.lower() for a in candidates))), 30.0,
                            lambda: self._authorized_verifiers(candidates))

    def _authorized_verifiers(self, candidates: list[str]) -> dict[str, int]:
        role = self._cached(("role",), 3600, lambda: self.contract.functions.VERIFIER_ROLE().call())
        out = {}
        for addr in candidates:
            a = to_checksum_address(addr)
            if self.contract.functions.hasRole(role, a).call():
                out[a.lower()] = self.contract.functions.verifierCheckType(a).call()
        return out

    def now(self) -> int:
        return self._cached(("now",), 1.0, lambda: int(self.w3.eth.get_block("latest")["timestamp"]))


@lru_cache
def get_chain() -> ChainClient:
    return ChainClient()
