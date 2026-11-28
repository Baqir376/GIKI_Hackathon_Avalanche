"""One-command local stack: Anvil (or Fuji) + contract deploy + 4 verifier nodes + API.

  python scripts/dev.py            # local Anvil chain, fresh deploy every start
  python scripts/dev.py --fuji     # use Avalanche Fuji; deploys only if REGISTRY_ADDRESS is empty
  python scripts/dev.py --no-api   # chain + verifiers only (used by the e2e test)
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"
FUJI_PATH = ROOT / ".env.fuji"
BACKEND = ROOT / "backend"
PY = str(BACKEND / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python"))
FOUNDRY = Path.home() / ".foundry" / "bin"
VERIFIERS = {"identity": ("VERIFIER_IDENTITY", 8101), "invoice": ("VERIFIER_INVOICE", 8102),
             "buyer_ack": ("VERIFIER_BUYER_ACK", 8103), "duplicate": ("VERIFIER_DUPLICATE", 8104)}


def tool(name: str) -> str:
    p = FOUNDRY / (name + (".exe" if os.name == "nt" else ""))
    return str(p) if p.exists() else (shutil.which(name) or name)


def load_env(path: Path = ENV_PATH) -> dict[str, str]:
    env = {}
    if not path.exists():
        return env
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip()
    return env


def set_env_value(key: str, value: str, path: Path = ENV_PATH) -> None:
    lines = path.read_text(encoding="utf-8").splitlines()
    out, done = [], False
    for line in lines:
        if line.startswith(f"{key}="):
            out.append(f"{key}={value}")
            done = True
        else:
            out.append(line)
    if not done:
        out.append(f"{key}={value}")
    path.write_text("\n".join(out) + "\n", encoding="utf-8")


def wait_http(url: str, timeout: float = 30) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            httpx.get(url, timeout=1)
            return
        except httpx.HTTPError:
            time.sleep(0.3)
    raise RuntimeError(f"timeout waiting for {url}")


def rpc(url: str, method: str, params: list):
    """JSON-RPC with backoff: public endpoints (Fuji) answer 429 when busy."""
    delay = 1.0
    for _ in range(7):
        try:
            r = httpx.post(url, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params}, timeout=15)
            if r.status_code == 200:
                return r.json()
        except httpx.HTTPError:
            pass
        time.sleep(delay)
        delay = min(delay * 2, 20)
    raise SystemExit(f"RPC {url} unavailable (rate-limited?). Wait a minute and retry, or set CHAIN_RPC_URL to another Fuji RPC.")


def deploy(env: dict[str, str], rpc_url: str) -> str:
    denv = {**os.environ, **env}
    cmd = [tool("forge"), "script", "script/Deploy.s.sol:Deploy", "--rpc-url", rpc_url, "--broadcast", "--slow"]
    print("» deploying VerityRegistry …")
    res = subprocess.run(cmd, cwd=ROOT / "contracts", env=denv, capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stdout[-3000:], res.stderr[-3000:])
        raise SystemExit("deploy failed")
    dep = json.loads((ROOT / "contracts" / "deployments" / f"{env['CHAIN_ID']}.json").read_text())
    print(f"  VerityRegistry @ {dep['address']} (block {dep['blockNumber']})")
    return dep["address"]


def check_fuji_balances(env: dict[str, str], rpc_url: str, deploying: bool) -> None:
    """Fail early with a clear message instead of a cryptic out-of-gas error mid-demo."""
    need = {"ADMIN": 0.02 if deploying else 0.002, "REGISTRAR": 0.01, "BANK_A": 0.01, "BANK_B": 0.01, "BANK_C": 0.01}
    short = []
    print("» Fuji balances:")
    for role, min_avax in need.items():
        addr = env[f"{role}_ADDRESS"]
        bal = int(rpc(rpc_url, "eth_getBalance", [addr, "latest"])["result"], 16) / 1e18
        ok = bal >= min_avax
        print(f"  {'OK ' if ok else 'LOW'} {role:10s} {addr}  {bal:.4f} AVAX (need >= {min_avax})")
        if not ok:
            short.append(role)
    if short:
        raise SystemExit("Fund the LOW addresses with Fuji test AVAX "
                         "(https://build.avax.network/console/primary-network/faucet), then re-run.")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--fuji", action="store_true")
    ap.add_argument("--no-api", action="store_true")
    ap.add_argument("--fresh-data", action="store_true", help="wipe data/store.json and verifier indexes")
    args = ap.parse_args()
    if not ENV_PATH.exists():
        raise SystemExit("No .env — run: python scripts/setup_keys.py")
    env = load_env()
    procs: list[subprocess.Popen] = []

    def shutdown(*_):
        for p in procs:
            p.terminate()
        sys.exit(0)
    signal.signal(signal.SIGINT, shutdown)

    if args.fresh_data or not args.fuji:
        for f in (ROOT / "data").glob("*.json"):
            f.unlink()

    if args.fuji:
        if not FUJI_PATH.exists():
            raise SystemExit("No .env.fuji: run  python scripts/setup_keys.py --fuji  and fund the printed addresses")
        env = {**env, **load_env(FUJI_PATH)}
        rpc_url = env["CHAIN_RPC_URL"]
        check_fuji_balances(env, rpc_url, deploying=not env.get("REGISTRY_ADDRESS"))
        if not env.get("REGISTRY_ADDRESS"):
            set_env_value("REGISTRY_ADDRESS", deploy(env, rpc_url), FUJI_PATH)
        # Fuji runs keep their own persistent operational data, separate from local Anvil runs.
        fuji_data = ROOT / "data" / "fuji"
        if not (fuji_data / "reference").exists() and (ROOT / "data" / "reference").exists():
            shutil.copytree(ROOT / "data" / "reference", fuji_data / "reference")
    else:
        rpc_url = "http://127.0.0.1:8545"
        print("» starting anvil (chain 31337) …")
        procs.append(subprocess.Popen([tool("anvil"), "--silent", "--chain-id", "31337", "--block-time", "1"]))
        wait_http(rpc_url)
        for role in ("REGISTRAR", "BANK_A", "BANK_B", "BANK_C"):
            rpc(rpc_url, "anvil_setBalance", [env[f"{role}_ADDRESS"], hex(100 * 10**18)])
        set_env_value("REGISTRY_ADDRESS", deploy(env, rpc_url))
        set_env_value("CHAIN_RPC_URL", rpc_url)
        set_env_value("EXPLORER_TX_URL", "local://tx/")
    env = {**load_env(), **load_env(FUJI_PATH)} if args.fuji else load_env()
    if args.fuji:
        env["DATA_DIR"] = str(ROOT / "data" / "fuji")

    base = {**os.environ, **env, "PYTHONPATH": str(BACKEND)}
    for vtype, (prefix, port) in VERIFIERS.items():
        venv = {**base, "VERIFIER_TYPE": vtype, "VERIFIER_PRIVATE_KEY": env[f"{prefix}_PRIVATE_KEY"]}
        procs.append(subprocess.Popen([PY, "-m", "uvicorn", "app.verifiers.service:app", "--port", str(port),
                                       "--log-level", "warning"], cwd=BACKEND, env=venv))
    for _, port in VERIFIERS.values():
        wait_http(f"http://127.0.0.1:{port}/health")
    print("» verifier nodes up on :8101-8104")

    if not args.no_api:
        procs.append(subprocess.Popen([PY, "-m", "uvicorn", "app.main:app", "--port", "8000"], cwd=BACKEND, env=base))
        wait_http("http://127.0.0.1:8000/api/demo/users", 60)
        print("» API up on http://127.0.0.1:8000  (docs: /docs)")
    print("Ready. Ctrl+C to stop.")
    while True:
        time.sleep(1)
        for p in procs:
            if p.poll() is not None:
                print(f"process exited: {p.args}")
                shutdown()


if __name__ == "__main__":
    main()
