"""Polls VerityRegistry logs and mirrors them into the event store for the UI timeline."""
from __future__ import annotations

import json
import logging
import threading
import time

from app.chain.client import get_chain
from app.config import ROOT, get_settings
from app.services import demo
from app.services.events import log_event
from app.store import get_store

log = logging.getLogger("indexer")
MAX_RANGE = 90  # the public Fuji RPC rejects eth_getLogs spans over 100 blocks


def _start_block(chain) -> int:
    dep = ROOT / "contracts" / "deployments" / f"{get_settings().chain_id}.json"
    if dep.exists():
        return int(json.loads(dep.read_text()).get("blockNumber", 0))
    return max(0, chain.w3.eth.block_number - MAX_RANGE)


class Indexer(threading.Thread):
    daemon = True

    def __init__(self, interval: float = 2.0):
        super().__init__(name="chain-indexer")
        self.interval = interval
        self.stop_flag = threading.Event()
        self.last_block: int | None = None
        self.healthy = False

    def run(self) -> None:
        chain = get_chain()
        if not chain.enabled:
            return
        store = get_store()
        state = store.get("events", "_indexer_state")
        self.last_block = state["data"]["last_block"] if state else _start_block(chain) - 1
        banks = demo.bank_address_map()
        backoff = self.interval
        while not self.stop_flag.is_set():
            try:
                head = chain.block_number()
                while self.last_block < head:
                    to = min(head, self.last_block + MAX_RANGE)
                    for ev in chain.get_logs(self.last_block + 1, to):
                        args = ev["args"]
                        actor = next((banks[str(v).lower()] for v in args.values()
                                      if isinstance(v, str) and str(v).lower() in banks), None)
                        log_event(ev["event"], source="chain", receivable_id=args.get("receivableId"),
                                  tx_hash=ev["tx_hash"], actor=actor, data={**args, "block": ev["block_number"]},
                                  id=f"chain_{ev['tx_hash']}_{ev['log_index']}")
                    self.last_block = to
                    store.put("events", {"id": "_indexer_state", "type": "_state", "data": {"last_block": to}})
                    time.sleep(0.4)  # pace catch-up: the public RPC rate-limits bursts (429)
                self.healthy = True
                backoff = self.interval
            except Exception as exc:  # RPC hiccup: keep going, surface health, back off on rate limits
                self.healthy = False
                log.warning("indexer error: %s", exc)
                backoff = min(backoff * 2, 30.0)
            time.sleep(backoff)
