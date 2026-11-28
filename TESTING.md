# Testing

Twelve layers, each automated and wired into CI (`.github/workflows/ci.yml`). Results below are from the last local run
against the **live Avalanche Fuji deployment**; CI repeats them on a fresh local Anvil chain.

| # | Layer | Tool | What it proves | Result |
|---|---|---|---|---|
| 1 | Smart-contract unit | Foundry | every function, role and revert path, incl. settlement | **42/42 pass** |
| 2 | Fuzz | Foundry `testFuzz_*` | random amounts never over-allocate | pass (512 runs) |
| 3 | Invariant | Foundry handler | `reserved + allocated ≤ capacity`, ghost accounting, per-bank sums over random reserve/finalize/cancel/expire/**repay**: 256 runs × 64 random calls | **3/3 invariants hold** |
| 4 | Contract coverage | `forge coverage` | | **100% lines · 100% statements · 100% branches · 100% functions** |
| 5 | Static analysis (Solidity) | Slither 0.11 (`crytic/slither-action` in CI) | 100 detectors | **0 findings** after triage (2 informational classes reviewed; see `contracts/slither.config.json`) |
| 6 | Backend unit | pytest | normalization, commitments, EIP-712, policy VF-BASE-1, 4 verifier checks, WhatsApp | pass |
| 7 | Property-based | Hypothesis | invariants over *generated* inputs: separator/case-insensitive IDs, idempotent normalization, exact paisa round-trip, a FAIL is never outvoted | pass (**found 1 real bug**, below) |
| 8 | API integration | FastAPI TestClient | auth 401, RBAC 403 matrix, org isolation + audit, upload validation, webhook secret + Meta HMAC signature, buyer flow, admin reset | pass. **Backend total: 57 tests, 62% line coverage** (chain/attack paths are covered by layers 10–11 instead) |
| 9 | Frontend unit | Vitest | money parsing without floats, formatting, guided-flow state machine | **14/14 pass** |
| 10 | E2E (API) | `scripts/e2e_demo.py` | full scenario + **9 live attacks** on Fuji | **ALL CHECKS PASSED** |
| 11 | E2E (browser) | Playwright (Edge locally, Chromium in CI) | marketing, workspace, seat switching, and the **entire demo through the UI on Fuji**: supplier → WhatsApp page → verification → Bank A → Bank B (different PDF, matched) → Bank C refused, with **zero page errors** | **all pass** (full flow 1.7 min) |
| 12 | Accessibility | axe-core (WCAG 2.1 A/AA) on 8 pages + Lighthouse | | **0 serious/critical violations · Lighthouse a11y 100/100** |
| 13 | Visual regression | Playwright `toHaveScreenshot` | supplier intake, buyer inbox | baselines committed (`e2e/visual.spec.ts-snapshots`) |
| 14 | Performance / SEO | Lighthouse 12 (production build) | | **Desktop: home 97 · app 94** performance; 100 a11y / 100 best-practices / 100 SEO. Mobile-throttled: 53 / 71 |
| 15 | Load | Locust, 50 users × 30 s | dashboard polling + cross-bank denial under load | **1,400 req, 0 failures, avg 3 ms, p99 ≤ 25 ms**; the 403 check held on every request |
| 16 | Dependency & code security | pip-audit, `npm audit --omit=dev`, Bandit, Ruff | | **0 known vulnerabilities · 0 Bandit issues · 0 lint issues** |

## Real bugs these tests caught (all fixed)

| Found by | Bug | Fix |
|---|---|---|
| Hypothesis | invoice-number normalization not idempotent: `0-0 → 00 → 0`; joining digit groups invented new numbers (`12-034` vs `12034`) | keep a `-` where two digit groups meet; bumped normalization version `n1 → n2` |
| Playwright | a bookmarked seat link (`?as=`) silently overrode a later seat switch | apply `?as=` once per URL |
| Playwright | invisible (faded) hero layer intercepted clicks over the scroll story | pointer-events follow opacity |
| Playwright (pageerror) | mouse handlers touched unmounted cards → `Cannot read properties of null` | null-guarded every ref handler |
| Playwright (pageerror) | scroll animation offset `1.01` crashed the homepage | ranges clamped to [0,1] |
| axe-core | Attack Mode's scrolling log was not keyboard-reachable (only visible after a run) | `tabIndex`, `role="log"`, `aria-live` |
| axe-core | footer wordmark contrast 1.1:1; `<ol>`/`<dl>` with invalid children; unnamed logo link; heading order | decorative SVG, valid list markup, aria-label, h2 |
| Lighthouse | LCP 8.6 s: hero text started at opacity 0; 234 KB Urdu font preloaded everywhere; three.js on the critical path | near-zero start opacity, font preload off, 3D loads on first interaction |
| Bandit | `random` used for demo IDs | `secrets` |
| Ruff | `zip()` without `strict=` when decoding contract tuples | `strict=True` (fails loudly on ABI drift) |
| E2E on Fuji | public RPC rate-limits bursts (HTTP 429) | 2 s read cache + exponential backoff + slower indexer |
| E2E on Fuji | Attack Mode's sandbox invoices tripped the fuzzy duplicate matcher for the real demo invoice | dedicated sandbox counterparty + random amounts |

## Run everything

```bash
# contracts
cd contracts && forge test && forge coverage --report summary --no-match-coverage "script|test"
PATH="$HOME/.foundry/bin:$PATH" slither . --config-file slither.config.json

# backend
cd backend && .venv/Scripts/python -m pytest -q --cov=app
.venv/Scripts/ruff check app tests && .venv/Scripts/bandit -q -r app && .venv/Scripts/pip-audit -r requirements.txt

# frontend
cd frontend && npx vitest run && npx tsc --noEmit && npx eslint src && npm audit --omit=dev

# live stack (python scripts/dev.py [--fuji]; cd frontend && npm run dev), then:
python scripts/e2e_demo.py --api http://localhost:3000 --attack --fresh --reset
cd frontend && PW_CHANNEL=msedge npx playwright test            # marketing, workspace, a11y, visual, full UI flow
locust -f tests/load/locustfile.py --headless -u 50 -r 10 -t 30s --host http://127.0.0.1:8000
npx lighthouse http://localhost:3100/ --preset=desktop          # against `next build && next start -p 3100`
```

Reports: `docs/reports/lighthouse-*.html`, `docs/reports/load_stats.csv`, `frontend/playwright-report/`.

## Not covered (honest)

- **Mutation testing**: not run (tooling is poor on Windows). Hypothesis + 100% branch coverage on the contract partly compensate.
- **Supabase store**: implemented, but all tests use the in-memory store.
- **Real-GPU rendering**: 3D screenshots come from a software renderer; check on the demo laptop.
- **Cross-browser**: Edge/Chromium only (no Firefox/Safari run).
