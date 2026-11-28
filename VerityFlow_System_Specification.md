# VerityFlow

## Product Requirements, System Architecture & Technical Specification

**Document type:** Product and Engineering Specification\
**Version:** 1.0\
**Status:** Build specification for hackathon MVP; production
considerations explicitly identified\
**Target network:** Avalanche (Fuji testnet for development and
demonstration)\
**Primary domain:** B2B trade receivables and invoice financing\
**Primary users:** Suppliers, buyers, participating banks, authorized
verification providers and network administrators

------------------------------------------------------------------------

## Document control

  -----------------------------------------------------------------------
  Item                                Decision
  ----------------------------------- -----------------------------------
  Product name                        VerityFlow

  Product category                    Privacy-preserving, multi-bank
                                      receivables verification and
                                      financing coordination
                                      infrastructure

  Primary problem                     Banks cannot independently see the
                                      full cross-bank financing state of
                                      a receivable, creating
                                      opportunities for duplicate or
                                      excessive financing and fragmented
                                      verification

  Core proposition                    Share verifiable claims and
                                      receivable state without sharing
                                      banks' underlying customer
                                      databases or internal risk models

  Blockchain role                     Shared, tamper-evident receivable
                                      registry and atomic
                                      financing-capacity coordination
                                      across participating institutions

  AI role                             Document extraction, normalization
                                      assistance, anomaly flagging and
                                      workflow assistance; AI does not
                                      make authoritative financing or
                                      verification decisions

  MVP environment                     Synthetic data, simulated
                                      institutions, Avalanche Fuji

  Production status                   Not production-ready until legal,
                                      privacy, security, governance and
                                      financial integrations are
                                      independently validated
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 1. Executive summary

VerityFlow is a shared trust and coordination layer for
business-to-business (B2B) receivables financing. It enables
participating banks to coordinate around the identity, verification
status and financing state of a trade receivable without exchanging
their confidential customer databases, account statements, internal
credit scores, customer portfolios or proprietary lending models.

A supplier may issue an invoice to a buyer with payment due after an
agreed period, for example 30 days. The supplier may need working
capital before the buyer pays and may seek invoice financing from one or
more banks. If each bank operates in isolation, a supplier may present
the same underlying receivable to multiple banks. Each bank may perform
its own checks correctly while remaining unaware of financing claims
made elsewhere.

VerityFlow addresses this coordination gap through a shared receivable
registry, privacy-preserving matching, independently attributable
verification results and programmable financing-capacity allocation.

The system does **not** impose a simplistic rule that one invoice can be
financed by only one bank. Instead, it models the receivable as a
financial asset with a maximum eligible financing capacity. Multiple
banks may finance different portions, provided the total active
financing claims do not exceed that capacity and the legal financing
rights permit the arrangement.

For a PKR 10 million invoice with an illustrative 80% advance rate, the
eligible financing capacity is PKR 8 million. Bank A may allocate PKR 5
million and Bank B may allocate PKR 3 million. A further request for PKR
2 million must be rejected while the full PKR 8 million remains
committed.

The system separates private institutional data from shared, verifiable
facts:

-   Banks retain their customer records, account statements, internal
    risk models and lending decisions.
-   Authorized issuers and verifiers produce signed claims about
    specific facts.
-   Verification services perform defined checks and return signed
    attestations.
-   The shared registry records receivable identifiers/commitments,
    verification references, financing state transitions and the data
    required to enforce capacity rules.
-   Banks independently verify signatures, issuer authorization, proof
    validity and current registry state before relying on a result.

**Core design principle:**

> Banks should not need to trust each other's private databases. They
> should be able to verify authorized claims, cryptographic proofs and
> shared financial commitments.

VerityFlow is not a replacement for banks' core banking systems, KYC
platforms, credit underwriting systems, payment rails, legal
documentation or regulatory reporting. It is an interoperability and
coordination layer above those systems.

------------------------------------------------------------------------

# 2. Problem definition

## 2.1 Business context

A typical B2B transaction involves:

1.  A supplier agrees to provide goods or services to a buyer.
2.  The supplier delivers the goods or services.
3.  The supplier issues an invoice.
4.  The buyer is obligated to pay the invoice according to agreed terms.
5.  The supplier may seek early payment by financing or assigning the
    receivable to a bank.
6.  The bank evaluates the supplier, buyer, invoice, supporting evidence
    and its own risk appetite.
7.  The buyer pays at maturity or according to an agreed settlement
    arrangement.

The supplier's need for early liquidity is legitimate. Financing by
multiple lenders can also be legitimate if the financing rights are
properly structured and the combined claims remain within the
receivable's eligible capacity.

## 2.2 The cross-bank coordination problem

Banks maintain separate systems and are not generally entitled to
inspect one another's full customer records. This separation is
appropriate for confidentiality, competition, privacy, security and
regulatory reasons.

However, it creates a coordination problem:

-   Bank A may verify and finance an invoice.
-   The supplier may submit the same underlying receivable to Bank B.
-   Bank B may not know that Bank A has already financed part or all of
    the receivable.
-   Bank B may therefore make a financing decision using incomplete
    cross-bank information.
-   The supplier may receive financing beyond the amount that can
    reasonably be supported by the receivable.

The problem is not that banks fail to perform their own checks. The
problem is that no shared, independently verifiable financing state is
available to all participating institutions.

## 2.3 Three connected problems VerityFlow addresses

### Problem A --- Duplicate or excessive financing

The same underlying receivable may be presented to multiple financing
institutions. Different PDF formats, invoice-number variations or
altered document metadata can make simple document-hash matching
unreliable.

**VerityFlow response:**

-   Generate a canonical identity for each receivable from normalized
    business and transaction attributes.
-   Use privacy-preserving matching so participants can detect an
    existing receivable without exchanging entire customer databases.
-   Maintain shared financing allocations and reservations.
-   Enforce the eligible financing-capacity limit atomically through the
    shared registry.
-   Flag ambiguous or near-duplicate records for additional review
    instead of automatically treating every similarity as fraud.

### Problem B --- Legitimate multi-bank financing and cash-flow continuity

A system that locks an invoice to its first financing bank would prevent
some duplicate financing but would also block legitimate partial
financing and reduce liquidity options.

**VerityFlow response:**

-   Represent a receivable as an asset with a defined eligible financing
    capacity.
-   Allow multiple financing claims against the same receivable.
-   Record each claim, reservation, release and settlement event.
-   Permit new financing only when sufficient eligible capacity remains.
-   Enforce the total active commitment invariant:

\[ `\sum`{=tex}\_{i=1}\^{n} C_i `\leq `{=tex}E \]

Where:

-   (C_i) = active financing commitment or outstanding claim for lender
    (i), as defined by the financing policy.
-   \(E\) = maximum eligible financing capacity of the receivable.

The precise treatment of outstanding principal, accrued fees, reserves,
repayments and claim priority must be defined in the financing agreement
and network policy. The MVP will use a simple principal-allocation model
and will not represent a legally complete settlement waterfall.

### Problem C --- Fragmented verification and repeated work

Each bank may repeat identity, invoice and supporting-evidence checks.
Banks may not be able to reuse verification performed by another
authorized participant because the underlying evidence, issuer and
verification policy are not consistently represented.

**VerityFlow response:**

-   Break verification into explicit, independently auditable checks.
-   Allow authorized verifier nodes to perform specialized tasks.
-   Require signed results tied to a particular receivable and evidence
    commitment.
-   Define a policy for combining results into a verification
    certificate.
-   Allow banks to validate the certificate and its provenance without
    receiving the verifier's entire private dataset.
-   Cache or reuse still-valid verification results when the underlying
    evidence and policy version have not changed.

Distributed verification is a separate service layer. Avalanche
consensus does not automatically distribute the invoice-verification
computation. Validators execute and agree on blockchain transactions;
specialized verification work is performed by off-chain verifier
services.

------------------------------------------------------------------------

# 3. Product goals and non-goals

## 3.1 Product goals

VerityFlow must:

1.  Provide a shared receivable identity and lifecycle record across
    participating banks.
2.  Detect exact duplicate receivables and flag likely near-duplicates
    for review.
3.  Keep bank account data, internal credit models and customer
    portfolios private to each institution.
4.  Support independently verifiable business credentials and signed
    verification attestations.
5.  Distribute defined verification tasks across authorized verifier
    nodes.
6.  Allow multiple banks to finance different portions of a receivable
    where legally permitted.
7.  Prevent aggregate financing reservations/allocations from exceeding
    eligible financing capacity.
8.  Prevent concurrent requests from consuming the same remaining
    capacity.
9.  Maintain a traceable history of registration, verification,
    reservation, financing, repayment, release, dispute and revocation
    events.
10. Provide a user interface for suppliers, bank officers, verifiers and
    network administrators.
11. Use Avalanche as the shared registry and programmable coordination
    layer in the MVP.
12. Use AI only where probabilistic extraction or anomaly assistance is
    appropriate, with deterministic controls for authoritative state
    changes.

## 3.2 Non-goals

VerityFlow will not:

-   Replace a bank's core banking system.
-   Replace a bank's KYC, AML, sanctions-screening or customer
    due-diligence obligations.
-   Share or centralize bank account statements, transaction histories
    or internal credit scores.
-   Automatically approve loans or determine a bank's credit appetite.
-   Guarantee that a physical delivery occurred merely because an
    invoice was registered.
-   Guarantee that an invoice is legally enforceable merely because a
    blockchain record exists.
-   Execute actual bank transfers in the hackathon MVP.
-   Provide legal title, assignment priority or enforceability solely
    through a smart contract.
-   Prevent financing by non-participating institutions or outside the
    network.
-   Treat an AI-generated extraction or risk score as proof.
-   Put original invoices, identity documents, bank statements or other
    sensitive documents on a public blockchain.
-   Claim production-grade confidentiality for transparent public
    testnet state.

------------------------------------------------------------------------

# 4. Stakeholders, actors and permissions

## 4.1 Actors

  -------------------------------------------------------------------------
  Actor                   Description               Main responsibilities
  ----------------------- ------------------------- -----------------------
  Supplier                Business that issues the  Submit invoice, provide
                          invoice and seeks         evidence, view
                          financing                 receivable status,
                                                    respond to
                                                    clarification requests

  Buyer                   Business obligated to pay Acknowledge or dispute
                          the invoice               invoice, confirm
                                                    delivery/acceptance
                                                    where applicable,
                                                    provide payment
                                                    evidence

  Bank officer            Authorized user of a      Review evidence,
                          participating bank        request financing,
                                                    approve/reject internal
                                                    credit decision, submit
                                                    financing instructions

  Bank institution        Participating financial   Operate its private
                          institution represented   systems, sign
                          by registered keys and    authorized
                          policies                  attestations, submit
                                                    financing transactions

  Identity issuer         Authorized organization   Issue, renew and revoke
                          that issues               credentials
                          business/representative   
                          credentials               

  Verifier node           Authorized service that   Validate assigned
                          performs a defined        evidence and sign a
                          verification task         result

  Verification policy     Service that combines     Issue a verification
  engine                  signed verifier results   certificate or return a
                          under a versioned policy  review/rejection
                                                    outcome

  Network administrator   Authorized governance     Register institutions
                          operator                  and verifier nodes,
                                                    manage roles and policy
                                                    versions

  Auditor / compliance    Authorized read-only      Inspect permitted audit
  reviewer                participant               records and provenance
  -------------------------------------------------------------------------

## 4.2 Permission model

The system must use role-based access control (RBAC) and
institution-level authorization.

Minimum roles:

-   `SUPPLIER_USER`
-   `BUYER_USER`
-   `BANK_OFFICER`
-   `BANK_ADMIN`
-   `VERIFIER_NODE`
-   `IDENTITY_ISSUER`
-   `NETWORK_ADMIN`
-   `AUDITOR`

Access is restricted by both role and organization. A Bank A user must
not gain access to Bank B's private records merely because both banks
participate in VerityFlow.

## 4.3 Institutional identity

Each participating institution must have:

-   A unique institution identifier.
-   An approved institution status.
-   One or more registered public signing keys.
-   Key activation and revocation metadata.
-   Defined permitted actions.
-   A governance-approved role.
-   An audit trail for key and permission changes.

The MVP may use seeded institution records and test wallets. Production
onboarding requires institutional due diligence and a legally agreed
governance framework.

------------------------------------------------------------------------

# 5. Core domain model and financial definitions

Ambiguity in the financial model can create serious errors. The
following terms must remain distinct throughout the application.

## 5.1 Invoice face value

The invoice face value is the gross amount stated on the invoice.

Example: PKR 10,000,000.

It is not automatically the amount that can be financed.

## 5.2 Verified receivable value

The verified receivable value is the amount accepted by the applicable
verification policy after considering the evidence available to the
network.

It may be lower than the invoice face value due to:

-   Partial delivery.
-   Buyer disputes.
-   Credit notes.
-   Returns.
-   Taxes or deductions.
-   Contractual exclusions.
-   Invalid or unsupported line items.

The MVP may use the invoice face value as the verified receivable value
only after all required synthetic evidence checks pass. The interface
must label this as a demonstration simplification.

## 5.3 Advance rate

The advance rate is a policy parameter defining the maximum fraction of
the verified receivable value that may be financed.

Example: 80%.

The advance rate is not a universal rule. It may depend on the buyer,
supplier, transaction, product, risk policy and legal arrangement.

## 5.4 Eligible financing capacity

For the simplified MVP:

\[ E = V `\times `{=tex}A \]

Where:

-   \(E\) = eligible financing capacity.
-   \(V\) = verified receivable value.
-   \(A\) = advance rate expressed as a decimal.

Example:

\[ E = 10,000,000 `\times 0.80`{=tex} = 8,000,000 \]

Production policies may deduct reserves, prior payments, disputed
amounts, fees, taxes or other exposures before determining capacity.

## 5.5 Reservation

A reservation is a temporary hold on part of the remaining financing
capacity while a bank completes its internal approval or disbursement
process.

A reservation:

-   Must identify the requesting institution.
-   Must specify the amount and expiry time.
-   Must be created atomically.
-   Must not be represented as a completed disbursement.
-   Must either be finalized, cancelled or expire.
-   Must not be reused after finalization/cancellation/expiry.

## 5.6 Financing allocation / claim

A financing allocation records the amount committed to a lender after
the required financing instruction is finalized.

The MVP records an allocation as a ledger state. It does not itself
prove that money was transferred through a bank payment rail.

Production integration must distinguish:

-   Approved financing.
-   Legally effective assignment or security interest.
-   Disbursement initiated.
-   Disbursement confirmed.
-   Outstanding principal.
-   Repayment received.
-   Claim released.

## 5.7 Outstanding claim

The outstanding claim is the amount still owed to a lender under the
applicable financing arrangement. Production treatment may include
principal, interest, fees and other contractually defined amounts.

The MVP will track principal only.

## 5.8 Available capacity

For the MVP:

\[ Available = E - ActiveReservations - ActiveAllocations \]

Where active allocations are measured using the MVP's
principal-commitment definition.

A repayment or release may restore capacity only after an authorized
settlement event is accepted. A user-entered or AI-inferred payment must
not automatically restore capacity.

## 5.9 Required invariant

At every finalized smart-contract state:

\[ ActiveReservations + ActiveAllocations `\leq `{=tex}E \]

All values must use integer minor currency units (for PKR, paisa) or a
clearly defined integer unit. Do not use floating-point arithmetic in
smart contracts.

------------------------------------------------------------------------

# 6. Product features and functional requirements

Priority labels:

-   **P0:** Required for the hackathon MVP.
-   **P1:** Important, but can be simplified or simulated.
-   **P2:** Future / production enhancement.

## 6.1 Business and institutional identity

### FR-ID-01 --- Register a business (P0)

The system shall allow a supplier or buyer business to be represented by
a unique business identifier.

Required MVP fields:

-   Internal business ID.
-   Legal/display name.
-   Business registration reference (synthetic in demo).
-   Country/jurisdiction.
-   Business role(s): supplier, buyer, or both.
-   Credential issuer.
-   Credential status.
-   Created and updated timestamps.

Sensitive documents and full identity records must remain off-chain.

### FR-ID-02 --- Issue a business credential (P0)

An authorized identity issuer shall create a digitally signed credential
containing the approved business claims.

The credential must include:

-   Credential ID.
-   Subject business ID.
-   Issuer ID.
-   Claims and claim types.
-   Issued-at timestamp.
-   Expiry timestamp.
-   Credential schema/version.
-   Signature.
-   Revocation reference.

### FR-ID-03 --- Verify a credential (P0)

A verifier shall validate:

1.  Signature integrity.
2.  Issuer authorization.
3.  Credential expiry.
4.  Revocation status.
5.  Required claim presence.
6.  Subject binding to the submitted transaction.

A valid signature alone is insufficient if the issuer is not trusted or
the credential has expired or been revoked.

### FR-ID-04 --- Revoke a credential (P1)

An authorized issuer shall be able to revoke a credential. The
revocation status must be queryable and auditable. Previously issued
attestations must be evaluated against the applicable validity and
revocation policy.

## 6.2 Invoice ingestion and normalization

### FR-INV-01 --- Upload invoice (P0)

A supplier or authorized bank user shall upload an invoice document or
structured invoice data.

Supported MVP inputs:

-   PDF.
-   PNG/JPG image.
-   Structured JSON form.

### FR-INV-02 --- Extract invoice fields (P0)

An AI/document extraction service may propose:

-   Supplier legal identity.
-   Buyer legal identity.
-   Invoice number.
-   Invoice date.
-   Due date.
-   Currency.
-   Gross amount.
-   Tax amount, if available.
-   Purchase order reference.
-   Delivery/acceptance reference.
-   Line-item summary.

Every extracted field must carry a source reference or confidence value
where available.

### FR-INV-03 --- Human confirmation (P0)

A user must review and confirm extracted fields before receivable
registration. Low-confidence or conflicting fields must be flagged.

AI output must never directly create a financing allocation or bypass
required verification.

### FR-INV-04 --- Canonical normalization (P0)

The backend shall normalize the fields used to identify the underlying
receivable.

Normalization rules must be versioned and deterministic. At minimum:

-   Normalize legal business identifiers using the agreed
    issuer/jurisdiction format.
-   Normalize invoice number using a documented
    case/whitespace/punctuation policy.
-   Normalize currency to a standard currency code.
-   Normalize amounts to integer minor units.
-   Normalize dates to ISO 8601 calendar dates.
-   Include buyer and supplier identifiers.
-   Include purchase-order or delivery references when available.
-   Record the normalization version.

Normalization must not silently merge two different invoices. If the
system cannot confidently distinguish records, it must return
`POSSIBLE_MATCH_REVIEW_REQUIRED`.

### FR-INV-05 --- Canonical receivable commitment (P0)

The backend shall create a privacy-preserving identifier/commitment from
the normalized receivable attributes.

The MVP must not use a plain, publicly visible hash of predictable
invoice attributes as its only privacy mechanism.

MVP acceptable options:

-   A keyed HMAC generated by a backend service with a protected secret,
    with only an opaque reference/commitment stored on-chain; or
-   A synthetic opaque identifier for the demonstration, while
    documenting the production OPRF/PSI design.

Production key material must be stored in an HSM or equivalent managed
key-protection service. Key rotation and versioning must be supported.

The MVP must document that a centralized HMAC service is a trusted
component and does not itself provide decentralized matching.

## 6.3 Invoice and trade-evidence verification

### FR-VER-01 --- Create verification case (P0)

After the user confirms invoice fields, the backend shall create a
verification case with:

-   Verification case ID.
-   Receivable ID / commitment.
-   Evidence references.
-   Required checks.
-   Verification policy ID and version.
-   Case status.
-   Created timestamp.
-   Requesting institution/user.

### FR-VER-02 --- Identity verification (P0)

The identity verifier shall validate the supplier's relevant credential
and the authority of the submitting representative.

### FR-VER-03 --- Invoice integrity verification (P0)

The invoice verifier shall validate:

-   Required fields.
-   Field consistency.
-   Supplier/buyer identity consistency.
-   Invoice signature or issuer evidence, if available.
-   Duplicate identity/matching result.
-   Document/evidence commitment consistency.

A document's existence or hash does not prove that the underlying trade
occurred.

### FR-VER-04 --- Buyer acknowledgment / trade evidence (P0)

The system shall support a buyer acknowledgment record for the invoice
or delivery.

MVP implementation may simulate the buyer's authenticated acknowledgment
using a separate buyer account and signed action.

Production may integrate purchase orders, e-invoices, electronic
delivery records, ERP confirmations or other trusted sources.

The verifier must distinguish: - Buyer acknowledged invoice. - Buyer
acknowledged delivery. - Buyer disputed invoice. - Evidence unavailable.

These states must not be conflated.

### FR-VER-05 --- Duplicate receivable check (P0)

The duplicate-check service shall compare the canonical receivable
identity against registered records.

Possible outcomes:

-   `NO_MATCH`
-   `EXACT_MATCH`
-   `POSSIBLE_MATCH`
-   `MATCH_REQUIRES_REVIEW`

If an exact match exists, the system shall return the existing
receivable reference and its permitted shared financing state. It must
not create a second independent receivable record for the same canonical
identity without an authorized correction/exception process.

### FR-VER-06 --- Signed verifier attestation (P0)

Each verifier result shall include:

-   Attestation ID.
-   Verification case ID.
-   Receivable reference/commitment.
-   Verifier institution/node ID.
-   Check type.
-   Result code.
-   Evidence commitment(s).
-   Policy version, if applicable.
-   Issued-at timestamp.
-   Expiry timestamp or validity duration.
-   Verifier key ID.
-   Digital signature.

The signature must cover all fields whose integrity is required.

### FR-VER-07 --- Combine verification results (P0)

A versioned verification policy shall define the required checks and
acceptable verifier quorum.

MVP default policy:

1.  Identity check must pass.
2.  Invoice integrity check must pass.
3.  Buyer acknowledgment check must pass.
4.  Duplicate check must return `NO_MATCH` for a new receivable, or
    identify the existing receivable for a legitimate subsequent
    financing request.
5.  All required attestations must be signed by currently authorized
    verifier keys.
6.  No required check may be expired or revoked.
7.  Any critical `FAIL` results in rejection.
8.  Any `REVIEW_REQUIRED` results in manual review rather than automatic
    approval.

The policy must be explicit and versioned. A generic "majority vote"
must not override a critical failed check.

### FR-VER-08 --- Verification certificate (P0)

When the policy is satisfied, the system shall issue a verification
certificate containing references to the signed attestations and
evidence commitments.

The certificate must not contain confidential bank account data or
original private documents.

A bank must be able to verify: - Certificate signature/integrity. -
Issuer/verifier authorization. - Referenced attestation signatures. -
Policy version. - Expiry and revocation status. - Receivable binding.

## 6.4 Shared receivable registry

### FR-REG-01 --- Register receivable (P0)

A receivable may be registered only when:

-   The submitter is authorized.
-   Required fields have been confirmed.
-   A canonical identity/commitment has been generated.
-   The duplicate check has completed.
-   The required verification policy has passed, or the registry
    explicitly records a pending verification state if the
    implementation supports pre-registration.

For the MVP, only a verified receivable may enter the `VERIFIED` state
and become eligible for financing reservations.

### FR-REG-02 --- Shared receivable state (P0)

The registry shall maintain:

-   Opaque receivable ID.
-   Canonical commitment or fingerprint reference.
-   Supplier and buyer references in the chosen privacy model.
-   Currency.
-   Invoice face value.
-   Verified receivable value.
-   Advance rate.
-   Eligible financing capacity.
-   Active reservation total.
-   Active allocation total.
-   Available capacity.
-   Verification certificate reference.
-   Current lifecycle status.
-   Created/updated block or transaction references.

The exact fields exposed publicly depend on the chosen deployment
privacy model. The hackathon testnet will use synthetic data and may
expose amounts for demonstrability.

### FR-REG-03 --- Prevent duplicate registration (P0)

The contract/backend must reject a second registration for the same
canonical receivable identity unless an authorized correction or
supersession workflow is used.

### FR-REG-04 --- State history (P0)

Every state transition must emit an event or append an immutable audit
record with:

-   Receivable ID.
-   Previous state.
-   New state.
-   Actor/institution.
-   Transaction/reference ID.
-   Timestamp/block reference.
-   Reason code.
-   Related evidence or certificate reference.

## 6.5 Financing coordination and multi-bank allocation

### FR-FIN-01 --- Query receivable eligibility (P0)

An authorized bank shall be able to query the receivable's financing
eligibility and available capacity under its access permissions.

The MVP may expose exact values to all demo banks. This is a deliberate
testnet simplification, not the final privacy design.

### FR-FIN-02 --- Create financing reservation (P0)

A bank shall request a reservation by specifying:

-   Receivable ID.
-   Bank/institution ID.
-   Requested amount.
-   Unique request ID/idempotency key.
-   Reservation expiry.
-   Financing application reference.

The contract shall atomically verify:

1.  Receivable exists.
2.  Receivable is in a financing-eligible state.
3.  Bank is authorized.
4.  Amount is positive and in the correct currency unit.
5.  Request ID has not already been used.
6.  Requested amount does not exceed available capacity.
7.  Reservation expiry is within configured limits.

If all checks pass, the contract shall reserve the amount and emit
`ReservationCreated`.

### FR-FIN-03 --- Atomic capacity enforcement (P0)

The capacity check and reservation update must occur in the same
smart-contract transaction.

The contract must not implement a read-then-write workflow in which two
banks can reserve the same capacity based on stale off-chain reads.

The invariant must hold after every successful transaction:

\[ Reserved + Allocated `\leq `{=tex}EligibleCapacity \]

### FR-FIN-04 --- Finalize reservation (P0)

An authorized bank signer shall finalize a valid reservation after its
internal approval and disbursement process has reached the agreed MVP
milestone.

The MVP shall label this transition `FINANCING_CONFIRMED` or
`ALLOCATION_FINALIZED` and clearly state that it is a simulated ledger
confirmation, not proof of a real bank transfer.

Finalization shall: - Confirm the reservation is active and unexpired. -
Confirm the caller is the reserving institution or an explicitly
authorized operator. - Move the amount from reserved to allocated. -
Mark the reservation as finalized. - Prevent reuse of the reservation. -
Emit `FinancingAllocated`.

### FR-FIN-05 --- Cancel reservation (P0)

The reserving bank or authorized administrator may cancel a reservation
according to policy. The reserved amount is returned to available
capacity. Cancellation must be auditable.

### FR-FIN-06 --- Expire reservation (P0)

Expired reservations must not remain counted as active reservations.

The MVP may implement permissionless expiry execution, provided the
contract checks the expiry timestamp. No trusted server timer may be the
sole authority for determining expiry.

### FR-FIN-07 --- Multiple banks / partial financing (P0)

The registry shall permit multiple banks to hold separate allocations
against one receivable, provided the total active reserved and allocated
amount remains within eligible capacity.

Example:

-   Verified receivable value: PKR 10,000,000.
-   Advance rate: 80%.
-   Eligible capacity: PKR 8,000,000.
-   Bank A allocation: PKR 5,000,000.
-   Bank B allocation: PKR 3,000,000.
-   Remaining capacity: PKR 0.
-   Bank C request: PKR 2,000,000 --- rejected.

### FR-FIN-08 --- Repayment / settlement evidence (P1)

A repayment event shall require an authorized settlement attestation or
approved integration evidence.

A user-entered payment claim or AI extraction alone must not release
financing capacity.

The system shall record: - Amount received. - Currency. - Settlement
reference commitment. - Receiving/confirming institution. - Timestamp. -
Allocation(s) to which payment is applied. - Authorized signers. -
Resulting outstanding claim and available capacity.

The production settlement waterfall must be legally agreed. The MVP may
demonstrate a simplified principal repayment and release process.

### FR-FIN-09 --- Release financing claim (P1)

A claim may be released only after an authorized release/settlement
condition is satisfied. The release must identify the claim, amount,
evidence and authorized actor.

### FR-FIN-10 --- Dispute / freeze (P1)

A buyer dispute, evidence challenge, suspected fraud or legal injunction
may place a receivable or claim into a restricted state.

A freeze must: - Be authorized under network policy. - Record reason and
issuer. - Prevent new financing reservations while active. - Preserve
existing audit history. - Define who can resolve or lift the freeze.

A freeze must not silently erase existing lender rights.

## 6.6 Privacy and selective disclosure

### FR-PRV-01 --- Data minimization (P0)

Only information necessary for shared coordination may be stored in the
shared registry.

Original invoices, account statements, KYC documents, proprietary credit
models and detailed transaction histories must remain off-chain.

### FR-PRV-02 --- Bank data isolation (P0)

Each bank's private application data must be partitioned by institution.
All API queries must enforce organization-level authorization.

### FR-PRV-03 --- Signed claims instead of raw records (P0)

Where possible, the network shall exchange signed assertions such as: -
Business credential valid. - Representative authorized. - Invoice
integrity check passed. - Buyer acknowledgment received. - No matching
receivable found under the current matching protocol. - Verification
certificate valid.

The assertion must identify its issuer, subject, scope, timestamp,
expiry and signature.

### FR-PRV-04 --- Privacy-preserving duplicate matching (P0 MVP / P2 production)

MVP: - Use a protected HMAC service or synthetic opaque matching
identifier. - Do not publish the HMAC key. - Do not expose raw
normalized invoice attributes to other banks. - Clearly document the
HMAC service as a trusted component.

Production: - Evaluate OPRF/PSI-based matching or another reviewed
privacy-preserving protocol. - Define who operates the protocol, how
keys are managed, how participants authenticate and how malicious inputs
are handled. - Test leakage from repeated queries and frequency
analysis.

### FR-PRV-05 --- Exact capacity confidentiality (P2)

The initial hackathon contract may expose financing amounts to
participating demo banks.

A production confidentiality design must decide whether to use: - A
permissioned network with restricted data visibility. - A private
execution environment. - ZK proofs of capacity constraints. - MPC or
another reviewed privacy-preserving computation protocol. - A hybrid
architecture.

A ZK proof should prove a precisely defined statement, for example that
a proposed allocation does not exceed the remaining capacity, without
disclosing all other banks' allocations. The system must still define
how the contract or verifier obtains and updates the committed state
securely.

Do not claim that exact allocation confidentiality is solved merely
because data is stored off-chain.

## 6.7 Distributed verification network

### FR-DVN-01 --- Independent verifier services (P0)

The MVP shall implement at least three logically independent verifier
services:

1.  Identity verifier.
2.  Invoice-integrity/normalization verifier.
3.  Buyer-evidence verifier.
4.  Duplicate-check service may be a fourth service or a distinct
    module.

They may run as separate processes or containers for the demonstration.
Separate processes on one laptop demonstrate service separation, not
independent institutional governance or fault tolerance.

### FR-DVN-02 --- Verifier registration (P0)

Each verifier must have: - Verifier ID. - Institution/operator ID. -
Supported check types. - Public signing key. - Authorization status. -
Key ID and revocation status.

### FR-DVN-03 --- Signed outputs (P0)

Every verifier result must be signed and verifiable independently.

### FR-DVN-04 --- Policy and quorum (P0)

The verification policy must specify mandatory checks, optional checks,
quorum rules, expiry, failure handling and manual-review conditions.

The MVP shall use mandatory checks rather than a vague majority vote.

### FR-DVN-05 --- Independent re-checks (P1)

At least one critical check may be repeated by a second verifier to
demonstrate cross-checking. The system must record both results and
handle disagreement by returning `REVIEW_REQUIRED`.

### FR-DVN-06 --- Verifier disagreement (P0)

If two required verifiers produce conflicting results: - Do not silently
select one result. - Mark the case `REVIEW_REQUIRED`. - Preserve both
signed attestations. - Identify the conflicting claim. - Require an
authorized resolution or additional evidence.

### FR-DVN-07 --- Verifier availability (P1)

A production deployment must define timeout, retry, failover, verifier
replacement and key revocation policies. The MVP may return a pending
state if a required verifier is unavailable.

------------------------------------------------------------------------

# 7. System architecture

## 7.1 Logical architecture

``` mermaid
flowchart TB
    subgraph Actors["Participants"]
        S[Supplier]
        B[Buyer]
        BA[Bank A]
        BB[Bank B]
        BC[Bank C]
        ADM[Network Administrator]
    end

    subgraph Apps["Application Layer"]
        UI[Web Application]
        API[API Gateway / Backend]
        AUTH[Authentication and RBAC]
        WF[Workflow Orchestrator]
    end

    subgraph Private["Institutional Private Systems"]
        CORE_A[Bank A Private Systems]
        CORE_B[Bank B Private Systems]
        CORE_C[Bank C Private Systems]
    end

    subgraph Verify["Off-chain Verification Network"]
        IDV[Identity Verifier]
        INV[Invoice Integrity Verifier]
        BUY[Buyer Evidence Verifier]
        DUP[Privacy-preserving Duplicate Matcher]
        POLICY[Verification Policy Engine]
    end

    subgraph Data["Off-chain Data Layer"]
        DB[(Application Database)]
        OBJ[(Private Document Storage)]
        KEY[Key Management / HSM]
        AUD[(Operational Audit Store)]
    end

    subgraph Chain["Avalanche Shared Registry"]
        IDREG[Institution and Credential Registry]
        REC[Receivable Registry]
        FIN[Financing Allocation Registry]
        EVENTS[Events and State History]
    end

    S --> UI
    B --> UI
    BA --> UI
    BB --> UI
    BC --> UI
    ADM --> UI

    UI --> API
    API --> AUTH
    API --> WF
    WF --> DB
    WF --> OBJ
    WF --> IDV
    WF --> INV
    WF --> BUY
    WF --> DUP
    IDV --> POLICY
    INV --> POLICY
    BUY --> POLICY
    DUP --> POLICY

    CORE_A -. private claims .-> API
    CORE_B -. private claims .-> API
    CORE_C -. private claims .-> API

    IDV --> KEY
    INV --> KEY
    BUY --> KEY
    POLICY --> DB
    API --> AUD

    API --> IDREG
    API --> REC
    API --> FIN
    REC --> EVENTS
    FIN --> EVENTS
```

## 7.2 Architecture layers

### Layer 1 --- User and institutional applications

Web interfaces for suppliers, buyers, bank officers, verifier operators
and network administrators.

Responsibilities: - Authentication. - Role- and organization-scoped
views. - Invoice submission and review. - Verification status display. -
Financing request and approval workflow. - Receivable lifecycle
display. - Audit and event history.

### Layer 2 --- Backend/API and workflow orchestration

Responsibilities: - Validate user permissions. - Accept documents and
structured input. - Store private documents off-chain. - Coordinate AI
extraction and human confirmation. - Create verification cases. - Call
verifier services. - Validate signatures and policy outcomes. - Submit
authorized transactions to Avalanche. - Index chain events for the UI. -
Enforce idempotency and application-level business rules.

The backend must not be the sole authority for financing capacity. The
smart contract is authoritative for the on-chain capacity reservation
and allocation invariant.

### Layer 3 --- Off-chain verification network

Responsibilities: - Perform identity, invoice, buyer-evidence and
duplicate checks. - Generate signed attestations. - Return
proof/evidence references. - Support independent re-checking and
disagreement handling.

Verifier nodes must not receive bank account statements or unrelated
private data merely because they are part of the network. Each verifier
receives only the data necessary for its assigned check.

### Layer 4 --- Private data and key management

Responsibilities: - Store original documents and sensitive records. -
Enforce institution-level access control. - Store encrypted document
references. - Protect signing and HMAC keys. - Retain operational audit
records. - Apply retention and deletion policies where legally required.

### Layer 5 --- Avalanche shared registry

Responsibilities: - Register participating institutions and authorized
keys. - Maintain receivable identity references and status. - Record
verification certificate references. - Maintain eligible financing
capacity. - Atomically reserve and finalize allocations. - Record
cancellations, expiries, settlements, releases and freezes. - Emit
events for independent indexing and audit.

The chain must not store original private documents.

------------------------------------------------------------------------

# 8. End-to-end workflows

## 8.1 Workflow A --- Business onboarding

``` mermaid
sequenceDiagram
    participant Biz as Supplier/Buyer
    participant App as VerityFlow App
    participant Issuer as Credential Issuer
    participant Ver as Identity Verifier
    participant Chain as Avalanche Registry

    Biz->>App: Submit business registration information
    App->>Issuer: Request credential issuance
    Issuer->>Issuer: Validate source records
    Issuer->>Biz: Issue signed business credential
    Biz->>App: Present credential
    App->>Ver: Request credential verification
    Ver->>Ver: Check signature, issuer, expiry and revocation
    Ver->>Chain: Read issuer/key/revocation state
    Ver-->>App: Signed verification result
    App->>Chain: Record permitted credential reference/status
    Chain-->>App: Transaction confirmation
```

Detailed steps:

1.  Business creates an account.
2.  Business submits the required identity information to an authorized
    issuer.
3.  Issuer performs its own validation.
4.  Issuer creates and signs a credential.
5.  Business presents the credential to VerityFlow.
6.  Identity verifier checks signature, issuer authorization, expiry and
    revocation.
7.  The system stores the private credential off-chain and records only
    the permitted commitment/status reference on-chain.
8.  The application marks the business credential as valid, invalid,
    expired or review-required.

The MVP uses synthetic issuer validation. Production requires approved
credential issuers and legally meaningful identity evidence.

## 8.2 Workflow B --- Invoice submission and verification

``` mermaid
sequenceDiagram
    participant S as Supplier
    participant App as VerityFlow
    participant AI as Extraction Service
    participant DB as Private Storage
    participant V1 as Identity Verifier
    participant V2 as Invoice Verifier
    participant V3 as Buyer Evidence Verifier
    participant V4 as Duplicate Matcher
    participant PE as Policy Engine
    participant Chain as Avalanche

    S->>App: Upload invoice and supporting evidence
    App->>DB: Store encrypted documents
    App->>AI: Extract invoice fields
    AI-->>App: Proposed normalized fields and confidence
    App-->>S: Display fields for confirmation
    S->>App: Confirm/correct fields
    App->>V1: Verify supplier credential/authority
    App->>V2: Verify invoice integrity and canonical identity
    App->>V3: Verify buyer acknowledgment/evidence
    App->>V4: Check privacy-preserving duplicate match
    V1-->>PE: Signed attestation
    V2-->>PE: Signed attestation
    V3-->>PE: Signed attestation
    V4-->>PE: Signed match result
    PE->>PE: Apply versioned verification policy
    PE-->>App: Certificate / review / rejection
    App->>Chain: Register verified receivable reference
    Chain-->>App: Registration transaction result
    App-->>S: Show receivable status
```

Detailed steps:

1.  Supplier uploads an invoice.
2.  Backend stores the original document in private storage.
3.  AI extraction proposes structured fields.
4.  Supplier or authorized bank officer reviews and confirms the fields.
5.  Backend creates a canonical normalized representation.
6.  A privacy-preserving receivable identity/commitment is generated.
7.  The workflow orchestrator sends only the required evidence to each
    verifier.
8.  Each verifier independently performs its assigned checks and signs
    its result.
9.  Policy engine validates signatures, issuer authorization, expiry and
    check outcomes.
10. If a mandatory check fails, the case is rejected.
11. If evidence is ambiguous or verifiers disagree, the case enters
    manual review.
12. If all mandatory checks pass, a verification certificate is
    generated.
13. The receivable is registered on Avalanche with the permitted shared
    fields.
14. The application displays the certificate status and registry
    transaction reference.

## 8.3 Workflow C --- Bank A requests financing

``` mermaid
sequenceDiagram
    participant A as Bank A
    participant API as VerityFlow API
    participant Reg as Receivable Registry
    participant Fin as Financing Contract
    participant Chain as Avalanche

    A->>API: Submit financing application
    API->>Reg: Read receivable and verification state
    Reg-->>API: Status, capacity and certificate reference
    API->>API: Check Bank A permissions
    API->>Fin: reserve(receivableId, amount, requestId, expiry)
    Fin->>Fin: Check status, role, amount and available capacity
    Fin->>Fin: Atomically increase reserved amount
    Fin->>Chain: Emit ReservationCreated
    Chain-->>API: Transaction receipt
    API-->>A: Reservation result
    A->>A: Complete internal credit and legal approvals
    A->>Fin: finalizeReservation(reservationId)
    Fin->>Fin: Move reserved amount to allocated amount
    Fin->>Chain: Emit FinancingAllocated
    Chain-->>A: Finalization receipt
```

Bank A still performs its own credit underwriting. VerityFlow does not
approve the loan.

## 8.4 Workflow D --- Bank B finances a portion of the same receivable

1.  Bank B receives a financing application for the same underlying
    receivable.
2.  Bank B submits the invoice identity or proof to the matching
    service.
3.  The service identifies the existing receivable rather than creating
    a new independent record.
4.  Bank B verifies the receivable's current verification certificate
    and status.
5.  Bank B queries the shared financing state according to its access
    rights.
6.  Bank B makes its own credit decision.
7.  Bank B requests a reservation for its proposed amount.
8.  Smart contract checks remaining capacity and reserves atomically.
9.  Bank B finalizes or cancels the reservation.

Example:

  Item                                        Amount
  --------------------------------- ----------------
  Invoice face value                  PKR 10,000,000
  Verified receivable value           PKR 10,000,000
  Advance rate                                   80%
  Eligible capacity                    PKR 8,000,000
  Bank A allocation                    PKR 5,000,000
  Bank B requested allocation          PKR 3,000,000
  Remaining capacity after Bank B              PKR 0

A later PKR 2 million request must fail until a valid repayment, release
or capacity adjustment changes the available amount.

## 8.5 Workflow E --- Concurrent financing requests

The contract must protect against race conditions.

Example: available capacity is PKR 3 million. Bank B requests PKR 2
million while Bank C requests PKR 2 million at nearly the same time.

Both requests may be submitted, but Avalanche processes transactions in
an ordered state transition. The first successful transaction reserves
PKR 2 million. The second transaction then sees only PKR 1 million
available and reverts.

The backend must treat the contract result as authoritative and must not
tell a bank that a reservation succeeded merely because an earlier
off-chain read showed sufficient capacity.

## 8.6 Workflow F --- Reservation expiry and cancellation

1.  Bank requests a reservation with a unique request ID and expiry.
2.  Contract reserves capacity.
3.  Bank does not finalize before expiry.
4.  An authorized participant calls the expiry function.
5.  Contract checks the current timestamp.
6.  Contract marks the reservation expired and releases the reserved
    amount.
7.  Contract emits an expiry event.
8.  The amount becomes available for subsequent valid requests.

A reservation must never be finalized after expiry or reused after
cancellation.

## 8.7 Workflow G --- Repayment and release

Production settlement requires a legally agreed payment waterfall and
reliable evidence that payment has occurred.

MVP demonstration flow:

1.  A simulated buyer payment is recorded.
2.  An authorized settlement actor submits a signed settlement
    instruction.
3.  The system validates the settlement actor and referenced allocation.
4.  The contract records the principal repayment/release amount.
5.  The allocation's outstanding principal is reduced.
6.  Available capacity is updated according to the MVP rule.
7.  A settlement event is emitted.

The MVP must clearly label this as simulated settlement. A blockchain
transaction cannot independently prove that money reached a bank
account.

## 8.8 Workflow H --- Dispute or suspected fraud

1.  Buyer or authorized party submits a dispute with evidence reference
    and reason code.
2.  Authorized reviewer checks the dispute.
3.  If policy permits, an authorized actor freezes the receivable or
    blocks new reservations.
4.  Existing allocations remain visible in the audit history.
5.  Resolution requires an authorized decision and supporting evidence.
6.  The registry records the resolution and any resulting
    capacity/status changes.

A dispute must not silently delete or rewrite existing claims.

------------------------------------------------------------------------

# 9. Verification design in detail

## 9.1 Verification is claim-based

VerityFlow must not use a single vague field such as `verified = true`
without explaining what was verified.

Each check must produce a claim with a defined meaning.

Examples:

-   `BUSINESS_CREDENTIAL_VALID`
-   `REPRESENTATIVE_AUTHORIZED`
-   `INVOICE_FIELDS_COMPLETE`
-   `INVOICE_SIGNATURE_VALID`
-   `BUYER_ACKNOWLEDGMENT_CONFIRMED`
-   `DELIVERY_EVIDENCE_CONFIRMED`
-   `NO_EXACT_RECEIVABLE_MATCH_FOUND`
-   `POSSIBLE_DUPLICATE_FOUND`
-   `EXISTING_FINANCING_STATE_RETRIEVED`

A bank must be able to inspect which claims passed and which were not
checked.

## 9.2 Verification policy example

MVP policy `VF-BASE-1`:

  -----------------------------------------------------------------------
  Check             Required?         Pass condition    Failure handling
  ----------------- ----------------- ----------------- -----------------
  Supplier          Yes               Valid signature,  Reject
  credential                          trusted issuer,   
                                      unexpired and not 
                                      revoked           

  Representative    Yes               Credential binds  Reject or review
  authority                           representative to 
                                      supplier and      
                                      permitted action  

  Invoice structure Yes               Required fields   Review/reject
                                      present and       
                                      normalized        

  Invoice identity  Yes               Canonical         Review
                                      identity          
                                      generated without 
                                      unresolved        
                                      conflict          

  Buyer             Yes               Authenticated     Review/reject
  acknowledgment                      buyer             
                                      acknowledgment    
                                      for the invoice   

  Duplicate check   Yes               No exact          Review or link
                                      conflicting       existing record
                                      receivable;       
                                      existing record   
                                      handled as same   
                                      receivable        

  Verifier          Yes               All required      Reject
  signatures                          results signed by 
                                      authorized keys   

  Attestation       Yes               All required      Re-verify
  freshness                           attestations      
                                      within configured 
                                      validity          
  -----------------------------------------------------------------------

The policy engine must produce one of:

-   `VERIFIED`
-   `REJECTED`
-   `REVIEW_REQUIRED`
-   `PENDING`

No automatic financing is permitted solely from `VERIFIED`. The bank
still performs its own credit and legal checks.

## 9.3 Provenance model

Every attestation must bind to:

-   One verification case.
-   One receivable identity/commitment.
-   One specific check.
-   One verifier identity and key.
-   One evidence commitment or evidence reference.
-   One policy version, where relevant.
-   One timestamp and validity period.

If any bound input changes, the relevant check must be rerun or
explicitly invalidated.

## 9.4 What verification does not prove

VerityFlow must communicate these limits:

-   A valid business credential does not prove that every transaction by
    that business is legitimate.
-   A signed invoice does not prove goods were delivered.
-   A buyer acknowledgment may be fraudulent if the buyer's account or
    signing key is compromised.
-   A hash proves integrity relative to a known input; it does not prove
    the input is truthful.
-   A verifier signature proves who made a statement; it does not make
    the statement true.
-   Blockchain immutability preserves recorded events; it does not
    correct false off-chain evidence.
-   A matching result does not itself establish legal ownership or
    assignment priority.

------------------------------------------------------------------------

# 10. Privacy architecture and data disclosure model

## 10.1 Data classification

  ------------------------------------------------------------------------
  Classification          Examples                 Storage rule
  ----------------------- ------------------------ -----------------------
  Highly confidential     Account statements,      Bank-controlled systems
  bank data               transaction histories,   only; never shared by
                          customer balances,       default
                          internal credit scores,  
                          risk models              

  Confidential business   Full invoice, purchase   Encrypted off-chain
  data                    order, delivery note,    storage with explicit
                          contracts, tax documents access controls

  Selectively disclosable Credential valid,        Signed claims/proofs
  claims                  representative           disclosed to authorized
                          authorized, buyer        parties
                          acknowledgment status    

  Shared coordination     Receivable reference,    Shared registry
  state                   verification status,     according to network
                          reservation/allocation   privacy policy
                          state, settlement events 

  Public technical        Contract address, code   On-chain/public as
  metadata                version, public          appropriate
                          institution keys where   
                          intended                 
  ------------------------------------------------------------------------

## 10.2 Data flow rule

Each service must receive the minimum data necessary to perform its
assigned task.

Examples:

-   Identity verifier receives credential and issuer/revocation
    references, not account statements.
-   Invoice verifier receives the invoice fields and document evidence
    needed for integrity checks, not the bank's internal credit model.
-   Buyer-evidence verifier receives the buyer acknowledgment and
    relevant evidence, not unrelated supplier account history.
-   Duplicate matcher receives the minimum normalized matching inputs or
    cryptographic protocol messages, not complete customer portfolios.
-   Smart contract receives only the fields necessary for shared state
    and deterministic capacity enforcement.

## 10.3 MVP privacy level

The hackathon MVP will use synthetic data and a simplified privacy
implementation.

Required: - Original documents off-chain. - Bank data partitioned by
organization. - No real account statements or real customer
identifiers. - No plaintext sensitive documents on Avalanche. - Opaque
IDs wherever practical. - Synthetic bank accounts and test wallets. -
Clearly disclose which testnet fields are publicly visible.

The MVP may expose financing amounts to all demo participants to make
the capacity invariant demonstrable. This must not be described as
confidential allocation processing.

## 10.4 Production privacy options

The production architecture must select and security-review one or more
of:

1.  Permissioned network with access-controlled data distribution.
2.  Private execution environment or application-specific chain.
3.  ZK proof that a proposed allocation preserves the capacity
    invariant.
4.  MPC/OPRF/PSI for private matching and joint computation.
5.  Encrypted off-chain data exchange with institution-specific access
    grants.

A production ZK design must specify: - Public inputs. - Private
witness. - Circuit constraints. - Commitment scheme. - Proof
verification location. - State-update mechanism. - Replay protection. -
Key/setup assumptions. - Upgrade and audit strategy.

Do not claim that a generic ZK proof solves privacy until the exact
statement and data flow have been specified and implemented.

------------------------------------------------------------------------

# 11. Blockchain and smart-contract specification

## 11.1 Network

MVP: - Avalanche Fuji testnet. - EVM-compatible Solidity contracts. -
Separate test wallets for Bank A, Bank B, Bank C, verifier operators and
network administrator. - Synthetic businesses, invoices and financing
amounts.

Production: - Network selection and public/private visibility require a
formal architecture and governance decision. - Public Avalanche C-Chain
state is transparent. Do not put confidential allocations or identifying
metadata there without an approved privacy design.

## 11.2 Proposed contracts

### A. InstitutionRegistry

Responsibilities: - Register participating institutions. - Maintain
institution status. - Register authorized signing addresses/keys. -
Revoke or rotate keys. - Assign institution roles. - Emit authorization
events.

### B. CredentialRegistry

Responsibilities: - Record issuer authorization. - Record credential
commitment/reference. - Record expiry and revocation status. - Avoid
storing full credentials or identity documents.

### C. ReceivableRegistry

Responsibilities: - Register unique receivable IDs. - Prevent duplicate
registration for the same canonical commitment. - Store permitted
receivable attributes. - Link verification certificate references. -
Maintain receivable lifecycle status. - Allow authorized freeze/dispute
transitions.

### D. FinancingRegistry

Responsibilities: - Track eligible capacity. - Track active
reservations. - Track finalized allocations. - Enforce atomic capacity
invariant. - Expire/cancel reservations. - Record repayments/releases
according to policy. - Emit financing events.

For a small MVP, ReceivableRegistry and FinancingRegistry may be
combined into one contract to reduce integration complexity. The logical
responsibilities must remain separate in code and documentation.

## 11.3 Contract authorization

Every state-changing function must enforce authorization.

Examples: - Only network admin can register or revoke an institution. -
Only approved issuers can publish credential status. - Only approved
submitters can register receivables. - Only approved banks can reserve
financing. - Only the reserving bank or an authorized role can
finalize/cancel its reservation. - Only authorized settlement actors can
record repayment/release. - Only authorized dispute roles can
freeze/unfreeze a receivable.

Never rely solely on frontend button visibility for authorization.

## 11.4 Smart-contract state model

Receivable lifecycle:

``` mermaid
stateDiagram-v2
    [*] --> SUBMITTED
    SUBMITTED --> UNDER_VERIFICATION
    UNDER_VERIFICATION --> VERIFIED
    UNDER_VERIFICATION --> REVIEW_REQUIRED
    UNDER_VERIFICATION --> REJECTED
    REVIEW_REQUIRED --> UNDER_VERIFICATION
    REVIEW_REQUIRED --> REJECTED
    VERIFIED --> FINANCING_ACTIVE
    FINANCING_ACTIVE --> PARTIALLY_SETTLED
    FINANCING_ACTIVE --> SETTLED
    PARTIALLY_SETTLED --> FINANCING_ACTIVE
    PARTIALLY_SETTLED --> SETTLED
    VERIFIED --> DISPUTED
    FINANCING_ACTIVE --> DISPUTED
    DISPUTED --> VERIFIED
    DISPUTED --> FINANCING_ACTIVE
    DISPUTED --> SETTLED
```

Reservation lifecycle:

``` mermaid
stateDiagram-v2
    [*] --> ACTIVE
    ACTIVE --> FINALIZED
    ACTIVE --> CANCELLED
    ACTIVE --> EXPIRED
    FINALIZED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
```

A receivable can have multiple financing reservations/allocations. The
receivable's lifecycle status must not be used as a substitute for
individual claim status.

## 11.5 Suggested smart-contract data structures

Illustrative Solidity-oriented model:

``` solidity
struct Receivable {
    bytes32 receivableId;
    bytes32 canonicalCommitment;
    address supplier;
    address buyer;
    uint256 faceValue;
    uint256 verifiedValue;
    uint256 eligibleCapacity;
    uint256 reservedAmount;
    uint256 allocatedAmount;
    uint8 status;
    bytes32 verificationCertificateHash;
    uint64 createdAt;
}

struct Reservation {
    bytes32 reservationId;
    bytes32 receivableId;
    address bank;
    uint256 amount;
    uint64 expiresAt;
    uint8 status;
}

struct FinancingAllocation {
    bytes32 allocationId;
    bytes32 receivableId;
    bytes32 reservationId;
    address bank;
    uint256 originalPrincipal;
    uint256 outstandingPrincipal;
    uint8 status;
}
```

This is a conceptual schema, not audited production Solidity. Production
must review whether supplier/buyer addresses and exact amounts are
appropriate for the selected network privacy model.

## 11.6 Required contract functions

Minimum MVP interface:

``` solidity
function registerInstitution(
    address institution,
    uint8 institutionRole
) external;

function registerReceivable(
    bytes32 receivableId,
    bytes32 canonicalCommitment,
    uint256 faceValue,
    uint256 verifiedValue,
    uint256 eligibleCapacity,
    bytes32 certificateHash
) external;

function reserveFinancing(
    bytes32 receivableId,
    bytes32 reservationId,
    uint256 amount,
    uint64 expiresAt
) external;

function finalizeReservation(
    bytes32 reservationId
) external;

function cancelReservation(
    bytes32 reservationId
) external;

function expireReservation(
    bytes32 reservationId
) external;

function recordRepayment(
    bytes32 allocationId,
    uint256 amount,
    bytes32 settlementEvidenceHash
) external;

function freezeReceivable(
    bytes32 receivableId,
    bytes32 reasonHash
) external;
```

The final interface may differ. All functions must have tests for
authorization, invalid state, duplicate request IDs, overflow/underflow,
expiry and capacity invariants.

## 11.7 Contract events

Minimum events:

-   `InstitutionRegistered`
-   `InstitutionKeyAdded`
-   `InstitutionKeyRevoked`
-   `CredentialStatusUpdated`
-   `ReceivableRegistered`
-   `ReceivableStatusChanged`
-   `VerificationCertificateLinked`
-   `ReservationCreated`
-   `ReservationFinalized`
-   `ReservationCancelled`
-   `ReservationExpired`
-   `FinancingAllocated`
-   `RepaymentRecorded`
-   `FinancingReleased`
-   `ReceivableFrozen`
-   `ReceivableUnfrozen`

Events must not contain confidential document contents or unnecessary
personal data.

## 11.8 Smart-contract security requirements

-   Use checks-effects-interactions where applicable.
-   Use reentrancy protection for external-call paths.
-   Use safe access-control patterns.
-   Use checked arithmetic and integer units.
-   Validate zero addresses and zero amounts.
-   Enforce unique IDs and idempotency.
-   Prevent replay of signed messages.
-   Validate signature domain, chain ID and contract address where
    relevant.
-   Use expiry for signed authorizations.
-   Emit events for state transitions.
-   Avoid arbitrary administrator ability to rewrite financing
    allocations.
-   Use multisig governance for production administrative actions.
-   Conduct independent review and security testing before production
    deployment.

------------------------------------------------------------------------

# 12. Off-chain services and API design

The following is a proposed REST API boundary. Exact routes may be
adjusted during implementation, but equivalent functionality and
authorization must exist.

## 12.1 Authentication

-   `POST /api/auth/login`
-   `POST /api/auth/logout`
-   `GET /api/auth/me`

Authentication may use a conventional identity provider for the MVP.
Wallet signing is used for institutional blockchain actions; a wallet
address alone is not a complete user identity or authorization policy.

## 12.2 Business and credentials

-   `POST /api/businesses`
-   `GET /api/businesses/:businessId`
-   `POST /api/credentials/issue`
-   `POST /api/credentials/verify`
-   `POST /api/credentials/:credentialId/revoke`

## 12.3 Invoice ingestion

-   `POST /api/invoices/upload`
-   `POST /api/invoices/:invoiceId/extract`
-   `GET /api/invoices/:invoiceId`
-   `PATCH /api/invoices/:invoiceId/fields`
-   `POST /api/invoices/:invoiceId/confirm`

## 12.4 Verification

-   `POST /api/verification-cases`
-   `GET /api/verification-cases/:caseId`
-   `POST /api/verification-cases/:caseId/run`
-   `GET /api/verification-cases/:caseId/attestations`
-   `GET /api/verification-cases/:caseId/certificate`
-   `POST /api/verification-cases/:caseId/review-decision`

## 12.5 Receivables

-   `POST /api/receivables`
-   `GET /api/receivables/:receivableId`
-   `POST /api/receivables/match`
-   `GET /api/receivables/:receivableId/history`
-   `POST /api/receivables/:receivableId/freeze`
-   `POST /api/receivables/:receivableId/unfreeze`

## 12.6 Financing

-   `GET /api/receivables/:receivableId/capacity`
-   `POST /api/financing/reservations`
-   `POST /api/financing/reservations/:reservationId/finalize`
-   `POST /api/financing/reservations/:reservationId/cancel`
-   `POST /api/financing/reservations/:reservationId/expire`
-   `GET /api/financing/allocations/:allocationId`
-   `POST /api/financing/allocations/:allocationId/repayments`
-   `POST /api/financing/allocations/:allocationId/release`

## 12.7 Audit and institution management

-   `GET /api/audit/events`
-   `GET /api/institutions`
-   `POST /api/institutions`
-   `POST /api/institutions/:institutionId/keys`
-   `POST /api/institutions/:institutionId/keys/:keyId/revoke`

All endpoints must enforce authentication, role authorization,
organization scope, input validation, rate limiting and audit logging.

------------------------------------------------------------------------

# 13. Suggested database schema

The off-chain database is an operational store, not the shared source of
truth for financing capacity.

Suggested relational entities:

## 13.1 `organizations`

-   `id`
-   `organization_type`
-   `legal_name`
-   `jurisdiction`
-   `status`
-   `created_at`
-   `updated_at`

## 13.2 `users`

-   `id`
-   `organization_id`
-   `email_or_username`
-   `auth_subject`
-   `role`
-   `status`
-   `created_at`

## 13.3 `institution_keys`

-   `id`
-   `organization_id`
-   `key_id`
-   `public_key`
-   `purpose`
-   `status`
-   `valid_from`
-   `valid_until`
-   `revoked_at`

## 13.4 `credentials`

-   `id`
-   `subject_organization_id`
-   `issuer_organization_id`
-   `credential_type`
-   `credential_version`
-   `private_storage_reference`
-   `commitment`
-   `issued_at`
-   `expires_at`
-   `status`

## 13.5 `documents`

-   `id`
-   `owner_organization_id`
-   `document_type`
-   `encrypted_storage_key`
-   `content_hash`
-   `mime_type`
-   `uploaded_by`
-   `created_at`
-   `retention_until`

## 13.6 `invoices`

-   `id`
-   `supplier_organization_id`
-   `buyer_organization_id`
-   `invoice_number_normalized`
-   `invoice_date`
-   `due_date`
-   `currency`
-   `face_value_minor`
-   `tax_value_minor`
-   `purchase_order_reference`
-   `normalization_version`
-   `canonical_commitment`
-   `document_id`
-   `status`

## 13.7 `receivables`

-   `id`
-   `canonical_commitment`
-   `invoice_id`
-   `face_value_minor`
-   `verified_value_minor`
-   `advance_rate_bps`
-   `eligible_capacity_minor`
-   `verification_certificate_id`
-   `chain_id`
-   `contract_address`
-   `transaction_hash`
-   `status`

## 13.8 `verification_cases`

-   `id`
-   `receivable_id`
-   `policy_id`
-   `policy_version`
-   `status`
-   `created_by`
-   `created_at`
-   `completed_at`

## 13.9 `verifier_attestations`

-   `id`
-   `verification_case_id`
-   `verifier_id`
-   `check_type`
-   `result_code`
-   `evidence_commitment`
-   `key_id`
-   `issued_at`
-   `expires_at`
-   `signature`
-   `payload_hash`

## 13.10 `verification_certificates`

-   `id`
-   `receivable_id`
-   `verification_case_id`
-   `policy_id`
-   `policy_version`
-   `status`
-   `certificate_hash`
-   `issued_at`
-   `expires_at`

## 13.11 `financing_requests`

-   `id`
-   `receivable_id`
-   `bank_organization_id`
-   `requested_amount_minor`
-   `currency`
-   `idempotency_key`
-   `status`
-   `created_at`

## 13.12 `chain_transactions`

-   `id`
-   `chain_id`
-   `contract_address`
-   `transaction_hash`
-   `function_name`
-   `submitted_by`
-   `status`
-   `block_number`
-   `created_at`
-   `confirmed_at`

## 13.13 `audit_events`

-   `id`
-   `organization_id`
-   `actor_user_id`
-   `event_type`
-   `resource_type`
-   `resource_id`
-   `reason_code`
-   `event_payload_reference`
-   `created_at`

Store only the minimum audit payload necessary. Do not copy sensitive
document contents into audit logs.

------------------------------------------------------------------------

# 14. AI component specification

AI is an assistive component, not the authority for verification, legal
validity or financing allocation.

## 14.1 Invoice extraction

Input: - Invoice PDF/image.

Output: - Structured invoice fields. - Confidence per field. - Source
location/page reference where available. - Extraction warnings.

Requirements: - Human confirmation before registration. - No silent
guessing of missing values. - Currency and amount normalization. -
Validation of date and arithmetic consistency. - Clear handling of
low-quality scans.

## 14.2 Anomaly detection

AI/rule-based checks may flag: - Unusual invoice-number patterns. -
Inconsistent supplier/buyer names. - Amount mismatch between invoice and
purchase order. - Duplicate-like invoice descriptions. - Unusual changes
in due dates or line items. - Conflicting metadata.

AI flags must be classified as advisory signals. Deterministic rules and
human review decide whether the case is blocked or escalated.

## 14.3 AI workflow assistant

The assistant may: - Explain why a verification case is pending. -
Summarize missing evidence. - Prepare a review checklist. - Explain a
financing-capacity rejection. - Summarize the receivable's event history
for an authorized user.

It must not: - Create or finalize a financing allocation without an
authorized transaction. - Override a failed signature. - Override a
revoked credential. - Change eligible capacity without an authorized
policy action. - Mark a disputed invoice verified based only on
language-model output.

## 14.4 AI auditability

For every AI-assisted extraction or recommendation, store: -
Model/service identifier. - Model version where available. - Input
document reference. - Output fields. - Confidence/warnings. - Human
corrections. - Timestamp.

Avoid storing unnecessary copies of sensitive input data in third-party
AI services. Production use requires a privacy and data-processing
review.

------------------------------------------------------------------------

# 15. User interface requirements

## 15.1 Supplier dashboard

Must show: - Submitted invoices. - Extraction and confirmation status. -
Verification status. - Missing evidence. - Receivable registration
status. - Financing applications and their status. - Financing
allocation summary where the supplier is authorized to see it. - Dispute
and settlement notifications.

## 15.2 Buyer dashboard

Must show: - Invoices awaiting acknowledgment. - Invoice and delivery
details relevant to the buyer. - Acknowledge / dispute actions. -
Evidence submission. - Acknowledgment history.

The buyer must not see bank-only internal underwriting information.

## 15.3 Bank dashboard

Must show: - Financing applications. - Verification certificates and
claim-level results. - Receivable registry status. - Available financing
capacity permitted by the privacy policy. - Bank's own reservations and
allocations. - Reservation expiry. - Transaction history. - Rejection
reasons. - Dispute/freeze warnings.

It must not expose other banks' private customer records or internal
credit decisions.

## 15.4 Verifier dashboard

Must show: - Assigned verification cases. - Required check type. -
Minimum evidence needed. - Result submission interface. - Signing
status. - Key status. - Disagreement and retry queues.

A verifier should not see unrelated documents or bank-specific credit
data.

## 15.5 Network administrator dashboard

Must show: - Registered institutions. - Registered verifier nodes. -
Public keys and key status. - Policy versions. - Contract/network
status. - Revocation events. - Audit history.

Administrative functions must require strong authentication and be
auditable.

------------------------------------------------------------------------

# 16. Non-functional requirements

## 16.1 Security

-   TLS for all network communications.
-   Encryption at rest for private documents and sensitive records.
-   Institution-level authorization on every private API.
-   Key separation between signing, HMAC and encryption purposes.
-   Secrets stored in a secret manager; production signing keys in
    HSM-backed infrastructure where appropriate.
-   Rate limits on matching and verification endpoints.
-   Replay protection for signed messages.
-   Secure file-upload validation and malware scanning.
-   Audit logs for privileged operations.
-   Dependency and container vulnerability scanning.
-   Smart-contract unit, integration and invariant tests.

## 16.2 Privacy

-   Data minimization.
-   No sensitive documents on public chain.
-   No bank-to-bank access to internal account records.
-   Purpose-limited disclosure.
-   Document retention and deletion policy.
-   Access logs for private evidence.
-   Explicit production review of metadata leakage.

## 16.3 Reliability

-   Idempotent API operations.
-   Retry-safe transaction submission.
-   Chain transaction status tracking.
-   Recovery from RPC outage.
-   Verifier timeout and retry policy.
-   Database backups.
-   Reconciliation between indexed chain events and contract state.

## 16.4 Performance targets for the demo

These are engineering targets, not claims about Avalanche guarantees:

  -----------------------------------------------------------------------
  Operation                           MVP target
  ----------------------------------- -----------------------------------
  Invoice field extraction            Under 30 seconds for ordinary demo
                                      documents

  Verification workflow               Under 60 seconds when all local
                                      verifier services respond

  API read request                    Under 1 second for ordinary indexed
                                      reads

  Reservation submission              User receives
                                      pending/success/failure state based
                                      on actual chain receipt

  Event indexing                      UI reflects confirmed chain event
                                      within 10 seconds under normal
                                      testnet conditions
  -----------------------------------------------------------------------

Do not show a reservation as successful before the chain transaction has
succeeded and reached the chosen confirmation threshold.

## 16.5 Observability

Log: - Request ID. - User/institution ID. - Verification case ID. -
Receivable ID. - Verifier ID. - Chain transaction hash. - Error code. -
Duration. - Policy version.

Do not log raw documents, private keys, credentials or bank account
data.

------------------------------------------------------------------------

# 17. Threat model and failure handling

  -----------------------------------------------------------------------------
  Threat / failure        Risk                    Required control
  ----------------------- ----------------------- -----------------------------
  Same invoice submitted  Duplicate not detected  Canonical field normalization
  with changed PDF        by file hash            and privacy-preserving
  formatting                                      matching

  Malicious supplier      Duplicate evasion       Multi-attribute matching and
  changes invoice number                          review workflow

  False buyer             False verification      Authenticated buyer identity,
  acknowledgment                                  signed acknowledgment and
                                                  supporting evidence

  Compromised verifier    False attestations      Key revocation, expiry,
  key                                             issuer registry and audit

  Malicious verifier node Incorrect result        Authorized verifier set,
                                                  independent checks,
                                                  quorum/policy and dispute
                                                  handling

  Verifier collusion      False certificate       Governance diversity,
                                                  independent evidence sources
                                                  and audits

  Two banks reserve at    Over-allocation         Atomic smart-contract
  once                                            reservation

  Replay of old           Duplicate allocation    Unique request IDs, state
  reservation request                             checks and replay protection

  Stale verification      Reliance on outdated    Expiry, revocation and
  certificate             evidence                evidence-version binding

  Buyer disputes invoice  Credit/legal exposure   Dispute state, freeze policy
  after financing                                 and preserved lender claims

  False repayment report  Premature capacity      Authorized settlement
                          release                 attestation and payment
                                                  evidence

  Public chain metadata   Commercial              Minimize on-chain data;
  analysis                confidentiality leakage private network/ZK/MPC design

  Backend compromise      Private data leakage or Encryption, least privilege,
                          unauthorized API use    isolation, monitoring and key
                                                  separation

  Chain/RPC outage        Workflow interruption   Retry, pending state,
                                                  transaction reconciliation

  Non-participating bank  Network cannot see      Clearly state network
  finances same invoice   external claim          boundary;
                                                  onboarding/interoperability
                                                  agreements
  -----------------------------------------------------------------------------

## 17.1 Fundamental trust boundary

VerityFlow cannot cryptographically prove every real-world fact. It can
preserve the integrity and provenance of claims made by identified,
authorized issuers and verifiers.

Trust therefore depends on: - Reliable source evidence. - Issuer
identity and accountability. - Verifier independence and governance. -
Key security. - Legal agreements. - Audit and dispute processes.

------------------------------------------------------------------------

# 18. Governance and legal operating model

A shared registry between competing banks requires rules beyond code.

The consortium/network governance framework must define:

1.  Who may join as a bank or verifier.
2.  Who may issue business credentials.
3.  Which evidence sources are accepted.
4.  Verification policies and policy upgrades.
5.  Key issuance, rotation, compromise and revocation.
6.  Data access and confidentiality obligations.
7.  Liability for false attestations.
8.  Dispute resolution and correction procedures.
9.  Settlement and repayment rules.
10. Smart-contract upgrade authority.
11. Emergency pause/freeze authority.
12. Audit rights and retention.
13. Exit procedures for a participating institution.

A blockchain record alone does not create legal title to a receivable,
establish assignment priority or replace required contracts. Each
financing arrangement must be supported by enforceable legal
documentation under the relevant jurisdiction.

The product must distinguish: - A technical registry record. - A
verification attestation. - A financing reservation. - A contractual
assignment/security interest. - A confirmed disbursement. - A legal
repayment/release.

These are not interchangeable.

------------------------------------------------------------------------

# 19. Technology stack recommendation

The following stack is a practical implementation recommendation, not a
mandatory protocol standard.

  -----------------------------------------------------------------------
  Layer                   Recommended technology  Purpose
  ----------------------- ----------------------- -----------------------
  Frontend                Next.js + TypeScript    Role-based web
                                                  application

  UI                      Tailwind CSS +          Dashboard and workflow
                          component library       UI

  Backend                 Node.js/NestJS or       API and orchestration
                          FastAPI                 

  Database                PostgreSQL              Operational records and
                                                  indexing

  Private file storage    S3-compatible object    Invoice and evidence
                          storage or local        files
                          encrypted storage for   
                          demo                    

  Smart contracts         Solidity                Shared registry and
                                                  financing coordination

  Development framework   Foundry or Hardhat      Contract
                                                  build/test/deploy

  Blockchain              Avalanche Fuji testnet  MVP shared registry

  Wallet integration      EVM wallet library      Institutional test
                                                  wallets

  AI extraction           OCR/document            Invoice field proposals
                          extraction + LLM        
                          structured extraction   

  Verifier services       Separate Node.js/Python Independent
                          services                verification checks

  Cryptography            Audited libraries for   Attestation and
                          signatures, HMAC and    matching
                          commitments             

  Event indexing          Backend event           UI state
                          listener/indexer        synchronization

  Deployment              Docker Compose for MVP  Repeatable local
                                                  services
  -----------------------------------------------------------------------

Do not implement custom cryptographic primitives. Use reviewed libraries
and obtain cryptographic review before production.

------------------------------------------------------------------------

# 20. MVP scope and implementation plan

## 20.1 MVP objective

Demonstrate that multiple simulated banks can coordinate around one
receivable, independently validate its verification evidence and reserve
different portions of its eligible financing capacity without exceeding
the shared limit.

The MVP must demonstrate the three core pillars:

1.  Duplicate receivable detection and shared identity.
2.  Legitimate multi-bank partial financing with atomic capacity
    enforcement.
3.  Distributed, signed verification with privacy-aware information
    exchange.

## 20.2 P0 --- Must build

### Identity

-   Synthetic business onboarding.
-   Synthetic credential issuer.
-   Credential signature validation.
-   Issuer key registration.

### Invoice

-   Invoice upload.
-   AI/OCR field extraction.
-   Human confirmation.
-   Canonical normalization.
-   Opaque receivable identifier or protected HMAC reference.

### Verification

-   Identity verifier.
-   Invoice verifier.
-   Buyer acknowledgment verifier.
-   Duplicate matcher.
-   Signed attestations.
-   Versioned policy engine.
-   Verification certificate.
-   Review/rejection states.

### Blockchain

-   Institution registry.
-   Receivable registration.
-   Eligible capacity.
-   Reservation.
-   Finalization.
-   Cancellation/expiry.
-   Multiple bank allocations.
-   Capacity invariant.
-   Event history.

### User interface

-   Supplier invoice submission.
-   Buyer acknowledgment.
-   Bank dashboard.
-   Verifier result view.
-   Shared receivable view.
-   Financing allocation flow.
-   Audit/event timeline.

## 20.3 P1 --- Build if time permits

-   Dispute and freeze workflow.
-   Repayment and release demonstration.
-   Credential revocation.
-   Second verifier re-check for a critical claim.
-   Better fuzzy matching and review queue.
-   Admin governance dashboard.
-   Merkle commitment anchoring for batches.

## 20.4 P2 --- Future production/research work

-   Production OPRF/PSI duplicate matching.
-   ZK proof of financing-capacity constraints.
-   MPC-based private allocation computation.
-   Permissioned Avalanche architecture or application-specific L1.
-   HSM-backed institutional key management.
-   Real ERP/e-invoice integrations.
-   Bank payment and settlement integrations.
-   Legal assignment/priority workflow.
-   Formal verification and independent smart-contract audit.
-   Privacy leakage evaluation and red-team testing.

## 20.5 Suggested build sequence

### Phase 1 --- Domain and contract foundation

1.  Define receivable and financing data model.
2.  Define state transitions and authorization matrix.
3.  Implement InstitutionRegistry.
4.  Implement ReceivableRegistry and FinancingRegistry.
5.  Write unit tests for all state transitions.
6.  Prove the capacity invariant with property/invariant tests.
7.  Deploy to Avalanche Fuji.

### Phase 2 --- Backend and database

1.  Create PostgreSQL schema.
2.  Implement authentication and RBAC.
3.  Implement organization-level data isolation.
4.  Implement document upload/storage.
5.  Implement chain transaction service.
6.  Implement event indexer.
7.  Add idempotency and transaction reconciliation.

### Phase 3 --- Invoice and verification

1.  Implement extraction pipeline.
2.  Add human confirmation UI.
3.  Implement normalization and canonical commitment.
4.  Implement identity verifier.
5.  Implement invoice verifier.
6.  Implement buyer-evidence verifier.
7.  Implement duplicate matcher.
8.  Implement signed attestations.
9.  Implement policy engine and certificate.

### Phase 4 --- Multi-bank financing

1.  Create Bank A, Bank B and Bank C test institutions.
2.  Give each a separate wallet and user account.
3.  Implement reservation request.
4.  Implement finalization/cancellation/expiry.
5.  Test concurrent reservations.
6.  Verify all bank actions are recorded and attributable.

### Phase 5 --- End-to-end demo and hardening

1.  Implement dashboards.
2.  Add complete event timeline.
3.  Add failure/review states.
4.  Run the acceptance scenarios in Section 21.
5.  Test unauthorized access.
6.  Test duplicate and race conditions.
7.  Prepare synthetic demo data.
8.  Document MVP limitations.

------------------------------------------------------------------------

# 21. Acceptance criteria and demonstration scenarios

The MVP is not complete until the following scenarios pass.

## Scenario 1 --- Valid new receivable

Given: - A registered supplier. - A registered buyer. - A valid supplier
credential. - A confirmed invoice. - Buyer acknowledgment. - No matching
receivable.

When the supplier submits the invoice and verification runs:

Then: - Required verifiers return signed results. - Policy engine
validates the signatures. - Certificate status becomes `VERIFIED`. - One
receivable is registered. - Eligible capacity is calculated correctly. -
An audit trail is visible.

## Scenario 2 --- Exact duplicate invoice

Given: - A receivable already registered with a canonical commitment.

When the same underlying invoice is submitted again, even with a
different PDF layout:

Then: - Matching service identifies the same receivable. - The system
does not create a second independent receivable. - The existing
receivable reference is returned. - Existing financing state remains
intact. - The event is logged.

## Scenario 3 --- Legitimate multi-bank financing

Given: - Invoice face value = PKR 10,000,000. - Verified receivable
value = PKR 10,000,000. - Advance rate = 80%. - Eligible capacity = PKR
8,000,000.

When: - Bank A finalizes PKR 5,000,000. - Bank B finalizes PKR
3,000,000.

Then: - Both allocations are recorded. - Total allocation equals PKR
8,000,000. - Available capacity equals zero. - Both claims remain
separately attributable to their banks.

## Scenario 4 --- Excess financing rejection

Given: - Eligible capacity = PKR 8,000,000. - Active allocations = PKR
8,000,000.

When Bank C requests PKR 2,000,000:

Then: - Contract rejects the request. - No reservation is created. -
Allocated amount remains unchanged. - Failure reason is displayed.

## Scenario 5 --- Concurrent reservation race

Given: - Available capacity = PKR 3,000,000.

When Bank B and Bank C each request PKR 2,000,000:

Then: - At most one request succeeds. - The second request fails because
remaining capacity is insufficient. - The capacity invariant remains
true. - The UI reflects actual transaction results, not stale reads.

## Scenario 6 --- Reservation expiry

Given: - Bank A has reserved PKR 2,000,000. - Reservation has expired
and is not finalized.

When an authorized participant calls expiry:

Then: - Reservation status becomes `EXPIRED`. - Reserved amount is
released. - Available capacity increases by PKR 2,000,000. - The expiry
event is recorded.

## Scenario 7 --- Invalid or revoked credential

Given: - Supplier credential is expired, revoked or signed by an
unauthorized issuer.

When identity verification runs:

Then: - Identity check fails. - Policy does not issue a `VERIFIED`
certificate. - Financing reservation is blocked. - The reason is
recorded.

## Scenario 8 --- Verifier disagreement

Given: - One required verifier returns `PASS`. - Another required
verifier returns a conflicting `FAIL`.

Then: - The case becomes `REVIEW_REQUIRED`. - Both signed results remain
available. - No financing reservation is permitted until resolved under
policy.

## Scenario 9 --- Buyer dispute

Given: - A verified receivable has an active allocation.

When an authorized dispute is accepted:

Then: - Receivable is marked disputed/frozen according to policy. - New
reservations are blocked. - Existing allocations are not erased. - The
dispute and its resolution remain auditable.

## Scenario 10 --- Privacy boundary

Given: - Bank A and Bank B are separate institutions.

When Bank B queries a receivable:

Then: - Bank B can access only permitted shared claims and state. - Bank
B cannot access Bank A's account statements, internal credit score,
customer portfolio or private risk model. - API attempts to access
another bank's private resources are denied and audited.

## Scenario 11 --- Provenance verification

Given: - A verification certificate contains multiple signed
attestations.

When Bank B validates the certificate:

Then: - Each signature is checked. - Each issuer/verifier is checked
against the authorized registry. - Expiry and revocation are checked. -
Evidence commitments and receivable binding are checked. - The policy
version is identified. - Invalid or stale attestations cause rejection
or re-verification.

------------------------------------------------------------------------

# 22. Demo script

A clear demonstration should take approximately 5--7 minutes.

1.  **Introduce the problem:** A supplier has a PKR 10 million invoice
    and needs working capital. Banks cannot inspect one another's
    customer databases.
2.  **Submit invoice:** Supplier uploads the invoice.
3.  **AI extraction:** Show extracted fields and human confirmation.
4.  **Distributed verification:** Show separate identity, invoice,
    buyer-evidence and duplicate checks. Show signed results and the
    final certificate.
5.  **Register receivable:** Show the shared registry reference and
    eligible capacity.
6.  **Bank A financing:** Bank A reserves and finalizes PKR 5 million.
7.  **Bank B financing:** Bank B finds the same receivable and finances
    another PKR 3 million.
8.  **Bank C attempt:** Bank C requests PKR 2 million and is rejected
    because no capacity remains.
9.  **Privacy explanation:** Show that Bank B sees the shared receivable
    state and verification claims, not Bank A's account statement or
    credit model.
10. **Race-condition demonstration:** Optionally submit two concurrent
    requests against limited remaining capacity.
11. **Provenance:** Open the certificate and show verifier identities,
    signatures, policy version and timestamps.

All amounts, businesses, banks and evidence in the hackathon demo must
be synthetic.

------------------------------------------------------------------------

# 23. Key design decisions and explicit limitations

## 23.1 Blockchain is a coordination mechanism, not a truth oracle

Blockchain provides shared state, transaction ordering, tamper-evident
history and deterministic contract execution. It does not prove that a
buyer received goods or that a bank transferred funds. Those facts
require trusted evidence and authorized attestations.

## 23.2 Distributed verification is not the same as blockchain consensus

Verification nodes perform off-chain work. Avalanche provides shared
state and consensus over transactions submitted to the registry. Running
multiple verifier processes on one laptop is a demo of modular
verification, not proof of independent decentralization.

## 23.3 A signed attestation is attributable, not automatically truthful

A signature identifies the key that made a claim. Trust in the claim
depends on issuer authorization, evidence quality, key security,
verifier governance and accountability.

## 23.4 A canonical fingerprint is not a legal identity

A matching token helps identify records that likely refer to the same
receivable. It does not establish legal ownership, assignment priority
or enforceability.

## 23.5 Multi-bank financing requires legal structure

Partial financing must be supported by enforceable legal arrangements.
The product must not imply that a smart-contract allocation
automatically creates a valid assignment or priority right.

## 23.6 Privacy must be demonstrated honestly

A public testnet exposes public contract state. Hiding original
documents off-chain does not hide exact amounts or transaction metadata
stored on-chain. The MVP uses synthetic data and demonstrates the
architecture, not production bank secrecy.

## 23.7 Network coverage is limited to participants

VerityFlow can coordinate participating institutions that use the
registry and follow the network rules. It cannot prevent a
non-participating lender from financing the same receivable outside the
network.

## 23.8 Existing solutions must be acknowledged

Blockchain-based trade-finance and duplicate-invoice screening systems
already exist. VerityFlow should not claim that it is the first system
to use blockchain for duplicate invoice detection.

Its proposed product differentiation is the integrated lifecycle model:
privacy-aware identity and evidence verification, independently
attributable verification, shared receivable state, atomic partial
financing capacity, and multi-bank coordination.

------------------------------------------------------------------------

# 24. Open decisions before production

The hackathon MVP can proceed using the defaults below. These decisions
must be resolved with participating banks, legal counsel, security
reviewers and regulators before production.

  --------------------------------------------------------------------------------
  Decision                MVP default             Production decision required
  ----------------------- ----------------------- --------------------------------
  Network visibility      Avalanche Fuji public   Public, permissioned or
                          testnet with synthetic  application-specific network
                          data                    

  Exact allocation        Visible to demo         Whether amounts are private,
  visibility              participants            selectively disclosed or
                                                  ZK-proven

  Duplicate matching      Protected HMAC/opaque   OPRF/PSI protocol and governance
                          identifier              

  Identity issuer         Synthetic issuer        Approved issuer ecosystem and
                                                  legal assurance

  Buyer evidence          Authenticated demo      Trusted
                          acknowledgment          ERP/e-invoice/delivery/payment
                                                  evidence

  Advance rate            Configurable demo value Bank-specific or consortium
                                                  policy

  Repayment waterfall     Simplified principal    Legal priority and waterfall
                          reduction               rules

  Settlement proof        Simulated signed event  Payment rail/bank integration

  Verifier governance     Seeded authorized       Independent operators, quorum
                          verifiers               and liability

  Contract upgrades       Admin-controlled test   Multisig/consortium governance
                          deployment              and audit

  Legal receivable rights Simulated references    Enforceable assignment, security
                                                  and priority agreements

  Data retention          Demo configuration      Jurisdiction-specific policy
  --------------------------------------------------------------------------------

------------------------------------------------------------------------

# 25. Definition of done for the hackathon MVP

The MVP is ready to present when all of the following are true:

-   [ ] Three distinct bank institutions exist with separate users and
    wallets.
-   [ ] Supplier and buyer demo identities exist.
-   [ ] Supplier can upload an invoice and confirm extracted fields.
-   [ ] Canonical receivable identity is generated.
-   [ ] At least three independent verifier services return signed
    attestations.
-   [ ] Verification policy produces verified, rejected, pending and
    review-required outcomes.
-   [ ] A verification certificate can be independently
    signature-checked.
-   [ ] A verified receivable can be registered on Avalanche Fuji.
-   [ ] Eligible capacity is calculated and displayed correctly.
-   [ ] Bank A can reserve and finalize a partial allocation.
-   [ ] Bank B can allocate a separate portion of the same receivable.
-   [ ] Bank C cannot allocate beyond remaining capacity.
-   [ ] Concurrent requests cannot violate the capacity invariant.
-   [ ] Reservation cancellation and expiry release reserved capacity.
-   [ ] All important state transitions have attributable events.
-   [ ] Bank-level private API access is enforced.
-   [ ] Original invoices and sensitive documents are not stored
    on-chain.
-   [ ] The demo clearly identifies synthetic data and testnet privacy
    limitations.
-   [ ] The team can explain what blockchain does, what the verifiers
    do, what AI does and what remains a legal/off-chain trust
    responsibility.

------------------------------------------------------------------------

# 26. Final product definition

**VerityFlow is a privacy-preserving, decentralized receivables
verification and financing coordination network that allows
participating banks to establish trust in shared B2B receivables, detect
duplicate financing attempts, and finance different portions of the same
receivable within a common eligible capacity---without exchanging their
confidential banking databases or proprietary credit models.**

Its three core capabilities are:

1.  **Duplicate financing prevention:** identify the same underlying
    receivable across participating institutions and enforce a shared
    financing-capacity limit.
2.  **Continuous, legitimate multi-bank financing:** allow partial
    financing by multiple banks while atomically preventing aggregate
    commitments from exceeding eligible capacity.
3.  **Decentralized, provenance-preserving verification:** distribute
    defined checks across authorized verifier nodes and return signed,
    independently verifiable claims instead of exposing private source
    databases.

The central engineering objective is to make the receivable's shared
identity, verification provenance and financing state interoperable
while keeping each institution's private data under that institution's
control.

**Build the MVP around one end-to-end scenario first:** one supplier,
one buyer, one PKR 10 million invoice, three banks, independent
verification services, an 80% eligible financing capacity, two valid
partial allocations and one rejected excess allocation. Once this works
reliably, extend the system to more complex privacy proofs, settlement
and governance.
