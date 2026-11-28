# VerityFlow

**A shared trust layer that lets several banks finance parts of the same B2B invoice. An Avalanche smart contract
guarantees the total never exceeds what the invoice can support, and no bank sees another bank's data.**

> MonetaGo tells a bank whether an invoice was seen before. VerityFlow tells every bank how much of it is still safe to
> finance, enforces that limit when banks compete for it, and shows who verified what, with signatures.

All businesses, banks, invoices and amounts are **synthetic**. Testnet state is public. Confidential allocation processing
is a production design item and is **not** claimed by this MVP.

---

## Live on Avalanche Fuji

| | |
|---|---|
| Contract (source verified) | [`0x268A8E43182714Ecb10dD238a6DF66b8004873E2`](https://testnet.snowtrace.io/address/0x268A8E43182714Ecb10dD238a6DF66b8004873E2) |
| PKR 10M receivable registered (4 verifier signatures checked on-chain) | [tx](https://testnet.snowtrace.io/tx/0x4ef8a53e0dc28b514f052a981b8d3a0ba3039c613393d5ca7656d974c8487ca2) |
| Bank C's PKR 2M request **reverted**: `InsufficientCapacity` | [tx](https://testnet.snowtrace.io/tx/0xc883e5dee9c2584057b6693d1bb8b1130a4eead175ad18592f765fba9ebec65e) |
| Attack: forged verifier signatures → `UnauthorizedVerifier` | [tx](https://testnet.snowtrace.io/tx/0x7de9801f788ef0a6401b3fd6688ac959780ebf7ce757feb420d494c456378d62) |
| Attack: value inflated after verification → `AttestationSubjectMismatch` | [tx](https://testnet.snowtrace.io/tx/0x1b45ec3d88dac4933a7e5f2b06d0c46b2f25b000218ca42ea847229dccc76d81) |
| Attack: two banks race for the last capacity → loser reverted | [tx](https://testnet.snowtrace.io/tx/0x018d9ef79fd44924ddc5a9f41f63c301654ef4cffbb127d96e08fc455ce9e9f6) |
| Attack: replayed reservation → `ReservationIdUsed` | [tx](https://testnet.snowtrace.io/tx/0xcb419445c9cbfcb4634a48ee10bf92a7e982bb899678fdd0b98768a73f536ce6) |
| Attack: rival bank finalizes another's reservation → `NotReservationOwner` | [tx](https://testnet.snowtrace.io/tx/0xc592f271a735b963c15573517485abae99773347760ad866cc2df7fa56e77202) |

The full end-to-end script (22 checks + 9 attacks) passes against this deployment. On today's Fuji gas prices, the entire
run cost less than 0.000001 test AVAX.

## What's proven, and how

| Claim | Evidence |
|---|---|
| `reserved + allocated ≤ eligibleCapacity` always holds | Foundry invariant suite: 256 runs × 64 random reserve/finalize/cancel/expire/warp calls by 3 banks (`contracts/test/CapacityInvariant.t.sol`) |
| Concurrent requests can't over-allocate | Check-and-reserve happen in one contract transaction; Attack Mode races two banks live |
| The registrar/backend can't fake verification | `registerReceivable` re-verifies **every** EIP-712 verifier signature on-chain against the verifier registry and the signer's authorized check type |
| Signed values can't be inflated later | Attestations bind receivable ID, commitment, verified value and policy version |
| Same invoice, different PDF → same receivable | FBR digital-invoice number + versioned normalization → keyed HMAC commitment |
| A FAIL can't be outvoted | Policy `VF-BASE-1`: any critical FAIL → REJECTED; disagreement → REVIEW_REQUIRED |
| Banks can't read each other's data | Org-scoped API + Supabase row-level security; denials are audited |
| Tampered printed amounts are caught | Extraction cross-checks the printed total against the FBR QR payload |

**Test totals:** 23 Solidity tests (unit + fuzz + invariant), 32 Python unit tests, and 1 end-to-end script (22 checks + 9 live attacks).
All of them run in GitHub Actions (`.github/workflows/ci.yml`): contracts, backend, frontend typecheck/build, and a full
end-to-end job against a fresh Anvil chain.

## Architecture

```
Next.js (role seats) ──► FastAPI orchestrator ──► 4 verifier nodes (separate processes, own keys)
   ▲   viem: browser re-verifies     │  Groq extraction            identity │ invoice+FBR │ buyer ack │ duplicate
   │   certificate signatures        │  HMAC commitments           each returns an EIP-712-signed attestation
   │                                 │  policy VF-BASE-1
   │   event timeline ◄── indexer ◄──┤
   │                                 ▼
   │                       Avalanche (Fuji): VerityRegistry.sol
   │                         institution + verifier registry · on-chain signature checks ·
   │                         atomic reserve / finalize / cancel / expire · freeze · events
   │
Supabase (Postgres + RLS): private, org-partitioned records   ·   n8n: WhatsApp buyer confirmation
```

| Concern | Who is authoritative |
|---|---|
| Financing capacity | **Smart contract** (never the backend) |
| Verification claims | Individual verifiers' signatures, which the contract checks |
| Credit decision | Each bank, privately (VerityFlow never approves loans) |
| Invoice fields | A human confirms them. AI only proposes. |

## AI: what it does and what it doesn't

Extraction pipeline (`backend/app/extraction/extractor.py`):

1. **FBR QR code** decoded with OpenCV gives the FBR number, NTNs, date and total (deterministic, confidence 0.99).
2. **PDF text layer** + label rules give deterministic candidates.
3. **Groq vision model** (`qwen/qwen3.8-27b`, strict JSON schema) reads the page image and text, quoting its evidence.
4. **Groq text model** (`openai/gpt-oss-120b`) runs an independent cross-check on the text layer.
5. **Reconciliation:** grounding (does the value appear in the document?), agreement between sources, QR-vs-printed tamper
   check, and arithmetic (subtotal + tax = total, line items = subtotal).

Every field gets a confidence, its sources and warnings. Anything not confidently corroborated is flagged for the human.
AI can't register, finance or override a check.

Design choices that came out of measuring failures:
- **Tamper alerts need deterministic evidence.** A "printed value differs from FBR QR" alert fires only when the
  conflicting value is literally present in the PDF text layer. On scans, an AI misread of a 23-character FBR number is
  reported as a soft `SCAN_READING_DIFFERS_FROM_FBR_QR` and the QR value is kept. Without this rule, scans produced
  false fraud alerts.
- **Arithmetic corroboration.** A QR-verified total that equals subtotal + tax independently confirms both parts.
- **Robust QR decoding.** Otsu, adaptive thresholding, denoise, rescale, plus OpenCV's Aruco-based detector: 30/30 decoded,
  including noisy scans (previously 27/30).

**Workflow assistant (§14.3).** "Explain this" (English / اردو) on verification cases and receivables. It's read-only
and grounded: `openai/gpt-oss-120b` sees only a facts bundle built from the system's own records and must not invent
amounts or reasons. It falls back to rule-based text if Groq is unavailable.

**Measured accuracy** (`python scripts/eval_extraction.py`, 30 synthetic docs including 6 noisy scans):

| Mode | Field accuracy | Precision of auto-accepted fields | Review rate |
|---|---|---|---|
| Deterministic only (no AI), text PDFs | 100% | **100%** | 0% |
| Deterministic only (no AI), noisy scans | 41.7% | **100%** | 58.3% |
| Deterministic only (no AI), overall | 88.3% | **100%** | 11.7% |
| **With Groq** (vision + cross-check), text PDFs | **100%** | **100%** | 0% |
| **With Groq**, noisy scans | **100%** | **100%** | 63.9%* |
| **With Groq**, overall: **30/30 documents fully correct** | **100%** | **100%** | 12.8%* |

\* Measured before two later tuning changes (QR-trusting soft warning, arithmetic corroboration). On a re-checked scan,
review fields dropped from 7 to 5 of 12. A full re-run wasn't possible the same day because of Groq's free-tier
daily cap (below). Re-run with `python scripts/eval_extraction.py --pace 45`.

**Groq free-tier budget (measured):** ~8K tokens/minute and **200K tokens/day per model**. One invoice costs ~2.8K tokens
on the vision model, plus ~2.8K on the text model only when the adaptive cross-check is needed. That's roughly 70
vision extractions per day. When a model hits its daily cap, the client fails fast, a circuit breaker skips that model
until Groq says it's available again, and extraction continues on `openai/gpt-oss-120b` + QR + text layer (~3.5 s per
invoice). Scanned images fall back to QR-only fields plus human review. `/api/health` reports which model is cooling down.

Caveat: the evaluation set uses two synthetic layouts. The rule-based results are therefore optimistic for real-world
invoices with unseen layouts, which is where the vision model and the cross-check matter. The metric that
generalizes is the **precision of auto-accepted fields**: anything uncorroborated is routed to a human.

Groq has no self-serve fine-tuning (its LoRA support is inference-only and Enterprise-only), so accuracy comes from
pipeline design rather than training: deterministic anchors, constrained decoding, cross-model agreement and grounding.

## Two areas: marketing site and workspace

| Route | What it is |
|---|---|
| `/` | Marketing site: 3D hero, pinned scroll story, features, proof on chain, FAQ. No app controls. |
| `/app` | **Guided demo**: 7 steps that tick off from real backend/chain state, with "go as Bank B"-style buttons, a fresh-invoice generator and a reset. |
| `/app/supplier`, `/app/buyer`, `/app/bank`, `/app/registry`, `/app/receivables/[id]`, `/app/attack`, `/app/audit` | The working screens. A **Next-step pill** at the top always shows what to do and switches seats for you. |
| `/ack/[token]` | Buyer's WhatsApp landing page (mobile, light). |

## Design & motion

Dark premium fintech system: Geist + Instrument Serif, one mint→iris brand gradient, and green/red reserved for real outcomes.
Built with Next.js 16, Tailwind 4 and Motion. Every animation is driven by real state; nothing pretends.

- **Intro loader** (≈1.5 s, once per session, any key skips; `?nointro` disables it) and soft-blur page transitions.
- **"The Vault": real-time 3D (React Three Fiber).** A glass invoice slab, four verifier orbs that orbit, drift away from the
  cursor and fire signature beams, a contract diamond, and a glass capacity cylinder that Bank A and B fill while Bank C's slice
  bounces off. One progress value drives it, so the same scene is the hero and the **pinned Apple-style scroll story** (4 chapters).
  Lazy-loaded after first paint, paused off-screen, DPR-capped, and with procedural lighting (no network assets). It falls back to the
  2D story in Lite mode, under reduced motion, or without WebGL.
- **Live 3D capacity vessel** on every receivable, filled from contract state.
- **Mouse:** custom blend-mode cursor with contextual labels (desktop only), magnetic CTAs, 3D tilt cards with moving glare,
  a cursor-revealed "flashlight" grid. A **3D & motion on / Lite mode** toggle is in the nav, sidebar and footer.
- **Hero story loop (2D fallback):** invoice scan → 4 verifier signatures → contract → Bank A / B fill the capacity vessel → Bank C bounces
  off as `InsufficientCapacity`. It pauses off-screen, and real Fuji transactions for each step are linked below it.
- **Extraction X-ray:** the uploaded page with a scan line and FBR-QR target; pipeline stages resolve to what actually happened
  (models, latency, skipped cross-check); confidence rings; tampered totals pulse red.
- **Verification theater:** 4 verifier nodes beam their signatures to the VerityRegistry node as they actually arrive;
  the WhatsApp wait state is shown live.
- **Capacity bar with spring physics:** a rejected request shakes the bar and flashes the revert.
- **Attack Mode war room:** shield meter, streaming terminal log, BLOCKED stamps with explorer links.
- **⌘K command palette** for seats, a live Fuji block ticker, spotlight cards, a scroll-linked "how it works" beam, and
  in-browser signature verification with a staged reveal.
- `prefers-reduced-motion` is respected everywhere (MotionConfig + CSS).

## Demo-day runbook

```bash
backend/.venv/Scripts/python scripts/dev.py --fuji          # backend on Fuji (reuses the deployed contract)
cd frontend && npm run dev                                   # http://localhost:3000
backend/.venv/Scripts/python scripts/new_demo_invoice.py     # FRESH invoice pair for this run -> demo-data/live/
```
1. As **Admin** (⌘K) → Audit → **Reset off-chain demo data**. Rehearsal invoices from the same day would otherwise
   (correctly) be flagged `POSSIBLE_DUPLICATE` by the fuzzy matcher. Chain history is kept.
2. Upload `demo-data/live/invoice_<n>_classic.pdf` as Supplier, confirm as Buyer, then finance as Bank A (5M).
3. Upload `invoice_<n>_modern.pdf` as Bank B: it's matched to the same receivable, then Bank B finances 3M.
4. Bank C requests 2M: it's reverted on-chain. Then run Attack Mode (it uses its own sandbox buyer, so it never interferes).
5. Bookmark one tab per seat: `/bank?as=bank_a`, `/bank?as=bank_b`, `/bank?as=bank_c`, `/buyer?as=buyer`.
6. Automated check of the whole flow on Fuji: `python scripts/e2e_demo.py --api http://localhost:3000 --attack --fresh --reset`.

The public Fuji RPC rate-limits bursts; the backend caches reads (≈2 s) and retries with backoff. If it's still flaky on
event Wi-Fi, set `CHAIN_RPC_URL` in `.env.fuji` to another Fuji RPC endpoint.

## Quick start (local, ~2 minutes)

Prereqs: Python 3.12, Node 20+, [Foundry](https://getfoundry.sh).

```bash
cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt && cd ..   # (bin/ on macOS/Linux)
cd frontend && npm install && cd ..   # the UI proxies /api to the backend; no frontend env needed
cd contracts && forge install && forge test && cd ..

backend/.venv/Scripts/python scripts/setup_keys.py        # demo keys -> .env  (add GROQ_API_KEY afterwards)
backend/.venv/Scripts/python scripts/make_invoices.py     # synthetic invoices + mock FBR registry
backend/.venv/Scripts/python scripts/dev.py               # anvil + deploy + 4 verifiers + API on :8000
cd frontend && npm run dev                                # UI on :3000 (open this; it proxies /api to :8000)

backend/.venv/Scripts/python scripts/e2e_demo.py --attack # full scenario + Attack Mode, exits non-zero on failure
```

## Deploy to Avalanche Fuji

Fuji uses its own key file (`.env.fuji`) and data folder (`data/fuji/`), so the local Anvil demo keeps working.

```bash
python scripts/setup_keys.py --fuji          # writes .env.fuji, prints 5 addresses
# Claim test AVAX from https://build.avax.network/console/primary-network/faucet for the ADMIN address (>= 0.1 AVAX is plenty)
python scripts/fund_fuji.py                  # ADMIN tops up REGISTRAR + 3 banks to 0.02 AVAX each
python scripts/dev.py --fuji                 # checks balances, deploys VerityRegistry once, starts verifiers + API
# optional: verify the source on the explorer
cd contracts && forge verify-contract <address> src/VerityRegistry.sol:VerityRegistry   --verifier-url 'https://api.routescan.io/v2/network/testnet/evm/43113/etherscan' --etherscan-api-key verifyContract   --constructor-args $(cast abi-encode "constructor(address,bytes32)" <admin> 0x56462d424153452d310000000000000000000000000000000000000000000000)
```

Rejected financing requests are submitted on-chain on purpose (`SUBMIT_REVERTING_TXS=true`), so judges can open the
reverted transaction on Snowtrace. Each bank action costs a fraction of a cent in test AVAX.

## WhatsApp buyer confirmation (direct, no n8n required)

The backend talks to the WhatsApp Cloud API directly:

1. **Public URL** for the phone and Meta webhooks: `cloudflared tunnel --url http://localhost:3000` (free, no account;
   ngrok also works). The UI proxies `/api` to the backend, so one tunnel covers everything.
2. In `.env`: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` (any random string),
   `WHATSAPP_APP_SECRET`, `BUYER_DEMO_PHONE` (E.164 without `+`, e.g. `923001234567`) and
   `PUBLIC_APP_URL=https://<your-tunnel>`. Restart `scripts/dev.py`.
3. In the Meta app → WhatsApp → Configuration → Webhook: callback `https://<your-tunnel>/api/webhooks/whatsapp`, the same
   verify token, and subscribe to **messages**.
4. **Messages without template approval:** from the buyer phone, send any message (e.g. "hi") to your business number
   first. That opens WhatsApp's 24-hour customer-service window, and VerityFlow sends interactive Confirm/Dispute buttons.
   Outside the window it falls back to the approved template `verityflow_invoice_confirm` (4 body variables: supplier,
   invoice no., amount, due date; 2 quick-reply buttons: Confirm, Dispute).

Attack Mode never messages a real phone. Without WhatsApp configured, the same signed flow works through the in-app
link (`/ack/<token>`).

**n8n (optional, free):** if you prefer the workflow in n8n, run the free self-hosted Community Edition
(`docker compose --profile n8n up` or `npx n8n`), import `n8n/whatsapp_buyer_ack_*.json`, and set
`N8N_BUYER_ACK_WEBHOOK` instead of `WHATSAPP_TOKEN`. No n8n Cloud subscription is needed.

## Supabase

`supabase/migrations/0001_init.sql` creates the tables with RLS: bank-private tables are readable only by the owning org,
the shared registry by any participant, and the audit log by admins/auditors. Clients have no write policies; only the backend
(service role) writes, after API-level authorization. Set `STORE_BACKEND=supabase`. The default `memory` store is
what the automated tests exercise.

## Repository map

```
contracts/   VerityRegistry.sol · unit/fuzz/invariant tests · Deploy script
backend/     FastAPI orchestrator, verifier node service, extraction, policy, chain client · pytest
frontend/    Next.js 16 app: supplier, buyer (WhatsApp landing), banks, registry, receivable, Attack Mode, audit
scripts/     setup_keys · make_invoices · dev (one-command stack) · e2e_demo · eval_extraction
supabase/    schema + row-level security
n8n/         WhatsApp send/receive workflows
```

## Honest limitations

- A signature proves **who** made a claim, not that it's true. Trust rests on verifier authorization, evidence and governance.
- The HMAC commitment service is a trusted component. Production: OPRF/PSI matching.
- Public testnet exposes amounts. Production: a permissioned Avalanche L1 and/or ZK/MPC capacity proofs.
- The buyer acknowledgment uses a custodial demo key. Production: the buyer's own key or ERP/e-invoice confirmation.
- FBR integration is mocked (real access requires a licensed integrator). The QR payload format is synthetic.
- Finalization is a ledger milestone, not proof of a bank transfer. A registry record is not legal assignment or priority.
- VerityFlow only coordinates participating institutions.
