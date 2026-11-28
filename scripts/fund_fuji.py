"""Distribute test AVAX from the ADMIN wallet to REGISTRAR and the three banks (Fuji only).

Fund ADMIN once from the faucet (>= 0.1 AVAX is plenty), then:
  python scripts/fund_fuji.py            # tops each account up to 0.02 AVAX
"""
from __future__ import annotations

import sys
from pathlib import Path

from eth_account import Account
from web3 import Web3

ROOT = Path(__file__).resolve().parents[1]
TARGET = Web3.to_wei(0.02, "ether")  # Fuji gas is ~0.0000002 gwei-scale today; 0.02 AVAX covers hundreds of txs


def load(path: Path) -> dict[str, str]:
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def main() -> None:
    env = load(ROOT / ".env.fuji")
    w3 = Web3(Web3.HTTPProvider(env["CHAIN_RPC_URL"]))
    admin = Account.from_key(env["ADMIN_PRIVATE_KEY"])
    bal = w3.eth.get_balance(admin.address)
    print(f"ADMIN {admin.address}: {w3.from_wei(bal, 'ether'):.4f} AVAX")
    nonce = w3.eth.get_transaction_count(admin.address, "pending")
    for role in ("REGISTRAR", "BANK_A", "BANK_B", "BANK_C"):
        to = env[f"{role}_ADDRESS"]
        have = w3.eth.get_balance(to)
        if have >= TARGET:
            print(f"  {role:10s} already {w3.from_wei(have, 'ether'):.4f} AVAX")
            continue
        # legacy gasPrice: avoids maxPriorityFee > maxFee errors when the base fee is near zero
        tx = {"to": to, "value": TARGET - have, "nonce": nonce, "chainId": int(env["CHAIN_ID"]), "gas": 21_000,
              "gasPrice": max(w3.eth.gas_price * 2, 1)}
        if w3.eth.get_balance(admin.address) < tx["value"] + 21_000 * tx["gasPrice"]:
            sys.exit(f"ADMIN has too little AVAX to fund {role}. Claim more from the faucet.")
        h = w3.eth.send_raw_transaction(admin.sign_transaction(tx).raw_transaction)
        w3.eth.wait_for_transaction_receipt(h, timeout=120)
        nonce += 1
        print(f"  {role:10s} funded -> https://testnet.snowtrace.io/tx/0x{h.hex().removeprefix('0x')}")
    print(f"ADMIN remaining: {w3.from_wei(w3.eth.get_balance(admin.address), 'ether'):.4f} AVAX")


if __name__ == "__main__":
    main()
