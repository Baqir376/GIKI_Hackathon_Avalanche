# Spec compliance: VerityFlow PRD v1.0 → evidence

Mapped against the project's own specification (no separate official problem statement was provided). Legend:
✅ done and tested · 🟡 partial · ❌ not built.

## §21 Acceptance scenarios (11/11 demonstrable)

| # | Scenario | Status | Evidence |
|---|---|---|---|
| 1 | Valid new receivable: signed results → VERIFIED → one registration → capacity | ✅ | `e2e_demo.py` steps 1–3; Playwright `flow.spec.ts`; Fuji [tx](https://testnet.snowtrace.io/tx/0x4ef8a53e0dc28b514f052a981b8d3a0ba3039c613393d5ca7656d974c8487ca2) |
| 2 | Exact duplicate with a different PDF layout → existing reference, no second record | ✅ | Bank B step (layout B, `inv 2026/42`); Attack 01–02; `test_rejectsDuplicateCommitment` |
| 3 | Bank A 5M + Bank B 3M, separately attributable | ✅ | `test_demoScenario_multiBankThenExcessRejected`; `bankAllocated` per bank; UI flow |
| 4 | Bank C 2M rejected, allocation unchanged, reason shown | ✅ | `InsufficientCapacity` decoded in UI; reverted Fuji [tx](https://testnet.snowtrace.io/tx/0xc883e5dee9c2584057b6693d1bb8b1130a4eead175ad18592f765fba9ebec65e) |
| 5 | Concurrent race: at most one succeeds, invariant holds | ✅ | `test_raceSecondRequestReverts`; invariant suite; Attack 06 (live, threaded) |
| 6 | Reservation expiry releases capacity | ✅ | `test_expiryReleasesCapacityAndBlocksFinalize`; UI "2-minute demo expiry" + "Release expired" |
| 7 | Invalid/expired/revoked credential blocks verification | ✅ | `test_identity_rejects_expired_revoked_untrusted_and_unbound`; `test_rejectsRevokedVerifier` |
| 8 | Verifier disagreement → REVIEW_REQUIRED, both kept | ✅ | `test_disagreement_requires_review`; property test "a FAIL is never outvoted" |
| 9 | Buyer dispute → frozen, new reservations blocked, allocations kept | ✅ | `test_freezeBlocksNewFinancingKeepsAllocations`; buyer DISPUTE → case REJECTED; admin Freeze button |
| 10 | Privacy boundary: other bank's private data denied + audited | ✅ | `test_bank_cannot_read_another_banks_private_data_and_it_is_audited`; Playwright; Attack 09; load test |
| 11 | Provenance: signatures, authorization, expiry, binding, policy version | ✅ | on-chain `ecrecover` against the registry; browser re-verification (viem); `test_rejectsTamperedValue`, `test_setPolicyValidatesAndRotatesVersion` |

## §25 Definition of done (19/19)

| Item | Status |
|---|---|
| Three banks with separate users and wallets | ✅ (`.env.fuji`, funded on Fuji) |
| Supplier and buyer identities | ✅ |
| Upload + confirm extracted fields | ✅ AI + QR + text layer, human confirmation |
| Canonical receivable identity | ✅ FBR-anchored HMAC, versioned normalization (`n2`) |
| ≥3 independent verifiers with signed attestations | ✅ 4 processes, own keys, EIP-712 |
| Policy outcomes verified / rejected / pending / review | ✅ unit + property tests |
| Certificate independently signature-checkable | ✅ "Verify in my browser" |
| Registered on Avalanche Fuji | ✅ contract source verified on Snowtrace |
| Eligible capacity calculated and displayed | ✅ |
| Bank A partial allocation · Bank B separate portion · Bank C blocked | ✅ |
| Concurrency cannot violate invariant | ✅ invariant suite + live race |
| Cancellation and expiry release capacity | ✅ |
| Attributable events for state transitions | ✅ indexed contract events + app events, timeline UI |
| Bank-level private API access enforced | ✅ |
| Originals and sensitive documents off-chain | ✅ org-partitioned storage; only commitments on-chain |
| Synthetic data + testnet privacy limits disclosed | ✅ footer, README, FAQ |
| Team can explain blockchain vs verifiers vs AI vs legal | ✅ README "honest limitations", FAQ |

## §6 functional requirements: notable statuses

| Req | Priority | Status | Note |
|---|---|---|---|
| FR-FIN-08 repayment / FR-FIN-09 release | P1 | ✅ | VerityRegistry v2 `recordRepayment` (SETTLEMENT_ROLE only, replay-protected settlement-evidence commitment, cannot exceed a bank's outstanding claim, emits `RepaymentRecorded` / `FinancingReleased`, status `PARTIALLY_SETTLED`/`SETTLED`, restores capacity). 8 Foundry tests + repay in the invariant fuzzer; UI "Repayment & release" card; labelled simulated settlement |
| FR-ID-04 credential revocation | P1 | 🟡 | revocation list honored by the identity verifier and contract `revokeInstitution`; no UI |
| FR-DVN-05 independent re-check | P1 | 🟡 | policy handles disagreement (tested); a second live verifier instance isn't run by default |
| FR-PRV-04/05 OPRF/PSI, ZK capacity | P2 | 🟡 | documented production path; MVP uses HMAC + public testnet (disclosed) |
| §15.4 Verifier dashboard | — | ✅ | `/app/verifier`: per-node check type, minimum evidence received, signing key + on-chain authorization, signed/pass/fail counts, live signing log, review/disagreement, rejected and pending queues |
| §15.5 Admin dashboard | — | ✅ | `/app/network`: institutions + verifier keys with roles read live via `hasRole`, policy version and contract limits, contract/network status, governance events (registrations, revocations, freezes, settlements) |
| Supabase persistence | — | 🟡 | implemented with RLS migration; demo runs on the memory store |

**Contract:** VerityRegistry v2 at `0x268A8E43182714Ecb10dD238a6DF66b8004873E2` (source verified on Snowtrace); v1 `0xd22D…E8C0` remains on-chain with its earlier proof transactions.
A verifier-operator view and an institution registry screen are about 1–2 hours each.
