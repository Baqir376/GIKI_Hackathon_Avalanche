# VerityFlow — Team1 Pakistan Basecamp Hackathon submission (copy-paste fields)

## Project name
VerityFlow

## Short description (≤280)
VerityFlow lets several banks finance parts of the same invoice without anyone over-lending. Four independent verifiers sign the invoice, an Avalanche contract enforces one shared financing limit atomically, and no bank ever shares its private data.

## Project stage
Prototype / MVP (live on Avalanche Fuji testnet)

## Categories
Enterprise · RWA · DeFi

## Tech (chips)
Solidity · TypeScript · React · Next.js · Python · Foundry · viem

## Code repository
https://github.com/Baqir376/GIKI_Hackathon_Avalanche

## Website or demo link
https://verityflow-rust.vercel.app

---

## Full description (Markdown, paste into "Full description")

## The problem
A supplier with an unpaid PKR 10M invoice needs cash now, so it goes to banks for invoice financing. Each bank checks the invoice correctly — but **no bank can see what the others have lent**. The same invoice can be financed by Bank A, then Bank B, then Bank C, for far more than it is worth. Matching PDFs fails the moment the layout changes, and "first bank locks the invoice" kills legitimate partial financing.

## What VerityFlow does
VerityFlow is a shared trust layer for receivables finance. Banks share **signed facts and one financing limit**, never their databases.

1. **Submit once.** The supplier uploads the invoice. AI (Groq) extracts the fields; the FBR QR code, the PDF text layer and arithmetic independently re-check every figure, and a person confirms. AI never decides anything.
2. **Four independent checks sign.** Identity, invoice + FBR, buyer acknowledgment (the buyer taps *Confirm* on WhatsApp) and a privacy-preserving duplicate check run as **separate verifier nodes**, each with its own key, each receiving only the evidence it needs. Each returns an EIP-712 signed attestation.
3. **Avalanche registers it.** The `VerityRegistry` contract re-verifies all four signatures on-chain (unauthorized keys, tampered values and expired attestations revert) and opens **80% of the verified value as shared financing capacity**.
4. **Banks finance in parts.** Bank A finances 5M. Bank B receives the *same invoice as a different-looking PDF*; it is matched to the same receivable (keyed HMAC commitment over normalized FBR/invoice identity) and finances 3M. Bank C asks for 2M and the contract **reverts with `InsufficientCapacity`** — publicly.
5. **Repayment releases capacity.** An authorized settlement actor records the buyer's repayment on-chain; repaid principal becomes capacity again, so Bank C's same request now succeeds. Over-repayment and replayed settlement references revert.

The core invariant, enforced atomically in one transaction: **reserved + allocated ≤ eligible capacity**. Two banks racing for the last capacity cannot both win.

## What's built on Avalanche
- `VerityRegistry` (Solidity 0.8.28, OpenZeppelin AccessControl + EIP-712) on **Avalanche Fuji**, source verified: [0x268A8E43182714Ecb10dD238a6DF66b8004873E2](https://testnet.snowtrace.io/address/0x268A8E43182714Ecb10dD238a6DF66b8004873E2)
- On-chain: institution/verifier key registry and roles, receivable registration with 4-signature verification, atomic reserve / finalize / cancel / permissionless expiry, dispute freeze, repayment & release, events for every state change.
- Live proof transactions (Fuji):
  - Receivable registered (4 signatures checked): [0xc48ac9c2…](https://testnet.snowtrace.io/tx/0xc48ac9c28a663d0b0641b15433a08d98e793d1bcef9f5badaaaaa071dd4a7745)
  - Bank C refused, `InsufficientCapacity`: [0x6ffb35bc…](https://testnet.snowtrace.io/tx/0x6ffb35bca444806ef1a4f2bc537e4fb2e611856b789809793a4aeb53b6c4d306)
  - Repayment recorded, capacity released: [0xeca41e33…](https://testnet.snowtrace.io/tx/0xeca41e33f60098ced2ea82aef43fbdf7b4731a0798e85cd6f13e9e5c9c395924)
  - Bank C's same request now fits: [0x9ab43f0e…](https://testnet.snowtrace.io/tx/0x9ab43f0e53f543ff7b2e153aa2be5cf57f3a0cbcf0a774c19f45070a26b6c007)
  - Forged verifier signature rejected: [0xb50bed1d…](https://testnet.snowtrace.io/tx/0xb50bed1ddf2393903f7e4f0c011693f5328b098fe639b4d1aba11618dbd0e395)
  - Two banks race, loser reverted: [0x4275c88e…](https://testnet.snowtrace.io/tx/0x4275c88e0ff058f7d2f47297bf1fdf407bee9288adeec019c090f4619b04ea0f)

## Try it
Open [verityflow-rust.vercel.app](https://verityflow-rust.vercel.app) → **Live demo**. (The free-tier backend sleeps when idle; the first load can take ~40 seconds.) A 30-second tour explains the workspace; a dark "Up next" card walks you through seven steps and switches seats (Supplier, Buyer, Banks A–C, Verifier ops, Network admin) for you. **Attack Mode** runs nine real attacks against the live API and contract — forged signatures, value inflation, races, replays, hijacking another bank's reservation, peeking at a rival's data — all blocked.

## Privacy, honestly
Original invoices, bank statements and credit models never leave their owner; only commitments, signed claims and capacity are shared, and cross-bank data requests are denied and audited. All data is synthetic, FBR is mocked and finalize/settlement are simulated ledger milestones, not bank transfers. Fuji state is public, so confidential allocations (permissioned L1 / ZK) are production work and not claimed here.

---

## How it's made (Markdown, paste into "How it's made")

**Smart contract — Solidity 0.8.28 + Foundry.** One `VerityRegistry` contract with separate logical responsibilities (institution registry, receivable registry, financing registry, settlement). Integer paisa units, custom errors, checks-effects, role-gated functions, replay protection for reservation IDs and settlement references. **42 Foundry tests, fuzz tests, and stateful invariant tests** (256 runs × 64 random reserve/finalize/cancel/expire/repay calls by three banks) prove `reserved + allocated ≤ capacity` and exact per-bank accounting; **100% line/branch/function coverage**; Slither: 0 findings.

**Verification network — Python/FastAPI.** Four verifier nodes run as separate processes with separate keys and sign EIP-712 attestations; a versioned policy (VF-BASE-1) requires every check, never majority-votes over a FAIL, and sends disagreements to review. Duplicate matching uses a keyed HMAC over normalized identity (FBR digital-invoice number + parties + amount), so a re-laid-out PDF or renumbered invoice still matches.

**AI — Groq** (vision model + GPT-OSS cross-check) extracts invoice fields with per-field sources and confidence; deterministic sources (FBR QR, PDF text, arithmetic) decide, a human confirms, and a circuit breaker falls back gracefully on free-tier limits.

**Buyer confirmation — WhatsApp Cloud API.** The buyer's tap becomes a signed acknowledgment.

**Backend → chain** with web3.py: transactions are signed per institution, reverts are decoded into human reasons, a read cache + exponential backoff handle Fuji's public-RPC rate limits, and an indexer mirrors contract events into the audit timeline.

**Frontend — Next.js 16, React 19, Tailwind 4, Motion, React Three Fiber, viem.** Signatures in the certificate can be **re-verified in the browser with viem**. Role-based workspace: guided demo driven by real backend + chain state, verifier console, network admin (roles read live via `hasRole`), bank desk with capacity vessel, Attack Mode. The landing page's hero invoice is rubber-stamped by the four verifiers and sealed on Avalanche as you watch; a "play the contract" toy lets visitors try to over-lend.

**Hacky / notable bits:** the opening sequence actually pings the four verifier nodes and the Fuji block before the page opens; Hypothesis property tests found a real normalization bug (non-idempotent invoice numbers) that we fixed and versioned (`n1 → n2`); Attack Mode uses a dedicated sandbox counterparty so attacks never collide with the real demo receivable.

**Testing:** Foundry unit/fuzz/invariant, pytest + Hypothesis + API integration (RBAC matrix, org isolation), Vitest, Playwright end-to-end of the whole demo on Fuji, axe-core accessibility, visual regression, Lighthouse, Locust load test, Bandit / pip-audit / npm audit — wired into GitHub Actions.
