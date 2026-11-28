// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title VerityRegistry
/// @notice Shared receivable registry + atomic multi-bank financing-capacity coordination.
/// @dev Hackathon MVP. Amounts are integer minor units (PKR paisa). Not audited.
///
/// Core invariant, for every receivable, after every successful transaction:
///     reserved + allocated <= eligibleCapacity
///
/// Provenance: a receivable can only be registered with one PASS attestation for every
/// required check type, each EIP-712-signed by a verifier currently authorized for that
/// check type. The registrar (backend relayer) cannot forge verification.
contract VerityRegistry is AccessControl, EIP712 {
    // ───────────────────────────── Roles ─────────────────────────────
    bytes32 public constant BANK_ROLE = keccak256("BANK_ROLE");
    bytes32 public constant VERIFIER_ROLE = keccak256("VERIFIER_ROLE");
    bytes32 public constant REGISTRAR_ROLE = keccak256("REGISTRAR_ROLE");
    bytes32 public constant DISPUTE_ROLE = keccak256("DISPUTE_ROLE");
    /// @notice Authorized settlement actor (FR-FIN-08): records principal repayments against allocations.
    bytes32 public constant SETTLEMENT_ROLE = keccak256("SETTLEMENT_ROLE");

    // ─────────────────────────── Check types ─────────────────────────
    uint8 public constant CHECK_IDENTITY = 1;
    uint8 public constant CHECK_INVOICE = 2;
    uint8 public constant CHECK_BUYER_ACK = 3;
    uint8 public constant CHECK_DUPLICATE = 4;
    uint8 public constant RESULT_PASS = 1;
    /// bits 1..4 set
    uint256 public constant REQUIRED_CHECKS_MASK = (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4);

    bytes32 public constant ATTESTATION_TYPEHASH = keccak256(
        "Attestation(bytes32 receivableId,bytes32 commitment,uint256 verifiedValue,uint8 checkType,uint8 result,bytes32 evidenceHash,bytes32 policyVersion,uint64 issuedAt,uint64 expiresAt)"
    );

    // ───────────────────────────── Types ─────────────────────────────
    enum ReceivableStatus {
        NONE,
        VERIFIED,
        FINANCING_ACTIVE,
        PARTIALLY_SETTLED,
        SETTLED
    }

    enum ReservationStatus {
        NONE,
        ACTIVE,
        FINALIZED,
        CANCELLED,
        EXPIRED
    }

    struct Attestation {
        bytes32 receivableId;
        bytes32 commitment;
        uint256 verifiedValue;
        uint8 checkType;
        uint8 result;
        bytes32 evidenceHash;
        bytes32 policyVersion;
        uint64 issuedAt;
        uint64 expiresAt;
    }

    struct RegisterParams {
        bytes32 receivableId;
        bytes32 commitment;
        bytes3 currency;
        uint256 faceValue;
        uint256 verifiedValue;
        uint16 advanceRateBps;
    }

    struct Receivable {
        bytes32 commitment;
        bytes3 currency;
        ReceivableStatus status;
        bool frozen;
        uint16 advanceRateBps;
        uint64 createdAt;
        address registrar;
        uint256 faceValue;
        uint256 verifiedValue;
        uint256 eligibleCapacity;
        uint256 reserved;
        uint256 allocated;
        bytes32 certificateHash;
    }

    struct Reservation {
        bytes32 receivableId;
        address bank;
        uint256 amount;
        uint64 expiresAt;
        ReservationStatus status;
    }

    // ───────────────────────────── Storage ───────────────────────────
    mapping(bytes32 => Receivable) private _receivables;
    mapping(bytes32 => bytes32) public receivableByCommitment; // commitment => receivableId
    mapping(bytes32 => Reservation) private _reservations;
    mapping(bytes32 => mapping(address => uint256)) public bankAllocated; // receivableId => bank => principal
    mapping(address => uint8) public verifierCheckType;
    mapping(address => bytes32) public institutionName;
    mapping(bytes32 => uint256) public repaidTotal; // receivableId => principal repaid (MVP: principal only)
    mapping(bytes32 => bool) public settlementRefUsed; // replay protection for settlement instructions

    bytes32 public activePolicyVersion;
    uint16 public maxAdvanceRateBps = 9000;
    uint64 public maxReservationTtl = 1 days;

    // ───────────────────────────── Events ────────────────────────────
    event InstitutionRegistered(address indexed account, bytes32 indexed role, bytes32 name, uint8 checkType);
    event InstitutionRevoked(address indexed account, bytes32 indexed role);
    event PolicyUpdated(bytes32 policyVersion, uint16 maxAdvanceRateBps, uint64 maxReservationTtl);
    event ReceivableRegistered(
        bytes32 indexed receivableId,
        bytes32 indexed commitment,
        address indexed registrar,
        uint256 faceValue,
        uint256 verifiedValue,
        uint256 eligibleCapacity,
        bytes32 certificateHash
    );
    event AttestationAccepted(
        bytes32 indexed receivableId, address indexed verifier, uint8 checkType, bytes32 attestationDigest
    );
    event ReservationCreated(
        bytes32 indexed receivableId, bytes32 indexed reservationId, address indexed bank, uint256 amount, uint64 expiresAt
    );
    event ReservationFinalized(bytes32 indexed receivableId, bytes32 indexed reservationId, address indexed bank, uint256 amount);
    event FinancingAllocated(bytes32 indexed receivableId, address indexed bank, uint256 amount, uint256 totalAllocated);
    event ReservationCancelled(bytes32 indexed receivableId, bytes32 indexed reservationId, address indexed by, uint256 amount);
    event ReservationExpired(bytes32 indexed receivableId, bytes32 indexed reservationId, address indexed by, uint256 amount);
    event ReceivableFrozen(bytes32 indexed receivableId, address indexed by, bytes32 reasonHash);
    event ReceivableUnfrozen(bytes32 indexed receivableId, address indexed by, bytes32 reasonHash);
    event RepaymentRecorded(
        bytes32 indexed receivableId, address indexed bank, uint256 amount, uint256 outstanding, bytes32 settlementRef, address by
    );
    event FinancingReleased(bytes32 indexed receivableId, address indexed bank, bytes32 settlementRef);

    // ───────────────────────────── Errors ────────────────────────────
    error ZeroAddress();
    error InvalidCheckType(uint8 checkType);
    error InvalidAmount();
    error InvalidAdvanceRate(uint16 advanceRateBps);
    error InvalidValues();
    error DuplicateReceivable(bytes32 existingReceivableId);
    error ReceivableIdTaken(bytes32 receivableId);
    error ReceivableNotFound(bytes32 receivableId);
    error ReceivableIsFrozen(bytes32 receivableId);
    error AttestationCountMismatch();
    error AttestationSubjectMismatch(uint256 index);
    error AttestationNotPassing(uint256 index);
    error AttestationExpired(uint256 index);
    error AttestationWrongPolicy(uint256 index);
    error UnauthorizedVerifier(uint256 index, address signer);
    error DuplicateCheckType(uint8 checkType);
    error MissingRequiredChecks(uint256 presentMask);
    error ReservationIdUsed(bytes32 reservationId);
    error ReservationNotActive(bytes32 reservationId);
    error ReservationExpiredAlready(bytes32 reservationId);
    error ReservationNotYetExpired(bytes32 reservationId);
    error InvalidExpiry(uint64 expiresAt);
    error InsufficientCapacity(uint256 requested, uint256 available);
    error NotReservationOwner(bytes32 reservationId, address caller);
    error SettlementRefUsed(bytes32 settlementRef);
    error RepaymentExceedsOutstanding(uint256 amount, uint256 outstanding);

    constructor(address admin, bytes32 policyVersion) EIP712("VerityFlow", "1") {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(DISPUTE_ROLE, admin);
        _grantRole(SETTLEMENT_ROLE, admin);
        activePolicyVersion = policyVersion;
        emit PolicyUpdated(policyVersion, maxAdvanceRateBps, maxReservationTtl);
    }

    // ─────────────────────── Institution registry ────────────────────
    function registerBank(address bank, bytes32 name) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (bank == address(0)) revert ZeroAddress();
        institutionName[bank] = name;
        _grantRole(BANK_ROLE, bank);
        emit InstitutionRegistered(bank, BANK_ROLE, name, 0);
    }

    function registerVerifier(address verifier, bytes32 name, uint8 checkType) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (verifier == address(0)) revert ZeroAddress();
        if (checkType < CHECK_IDENTITY || checkType > CHECK_DUPLICATE) revert InvalidCheckType(checkType);
        institutionName[verifier] = name;
        verifierCheckType[verifier] = checkType;
        _grantRole(VERIFIER_ROLE, verifier);
        emit InstitutionRegistered(verifier, VERIFIER_ROLE, name, checkType);
    }

    function registerRegistrar(address registrar, bytes32 name) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (registrar == address(0)) revert ZeroAddress();
        institutionName[registrar] = name;
        _grantRole(REGISTRAR_ROLE, registrar);
        emit InstitutionRegistered(registrar, REGISTRAR_ROLE, name, 0);
    }

    /// @notice Revoke any institutional role (bank, verifier, registrar). Revoked verifier
    ///         signatures are no longer accepted for new registrations.
    function revokeInstitution(address account, bytes32 role) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _revokeRole(role, account);
        if (role == VERIFIER_ROLE) verifierCheckType[account] = 0;
        emit InstitutionRevoked(account, role);
    }

    function setPolicy(bytes32 policyVersion, uint16 maxAdvanceBps, uint64 maxTtl)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (maxAdvanceBps == 0 || maxAdvanceBps > 10_000) revert InvalidAdvanceRate(maxAdvanceBps);
        if (maxTtl == 0) revert InvalidExpiry(maxTtl);
        activePolicyVersion = policyVersion;
        maxAdvanceRateBps = maxAdvanceBps;
        maxReservationTtl = maxTtl;
        emit PolicyUpdated(policyVersion, maxAdvanceBps, maxTtl);
    }

    // ─────────────────────── Receivable registry ─────────────────────
    function registerReceivable(RegisterParams calldata p, Attestation[] calldata atts, bytes[] calldata sigs)
        external
        onlyRole(REGISTRAR_ROLE)
    {
        if (p.receivableId == bytes32(0) || p.commitment == bytes32(0)) revert InvalidValues();
        if (_receivables[p.receivableId].status != ReceivableStatus.NONE) revert ReceivableIdTaken(p.receivableId);
        bytes32 existing = receivableByCommitment[p.commitment];
        if (existing != bytes32(0)) revert DuplicateReceivable(existing);
        if (p.verifiedValue == 0 || p.verifiedValue > p.faceValue) revert InvalidValues();
        if (p.advanceRateBps == 0 || p.advanceRateBps > maxAdvanceRateBps) revert InvalidAdvanceRate(p.advanceRateBps);

        bytes32 certificateHash = _verifyAttestations(p, atts, sigs);
        uint256 capacity = (p.verifiedValue * p.advanceRateBps) / 10_000;

        Receivable storage r = _receivables[p.receivableId];
        r.commitment = p.commitment;
        r.currency = p.currency;
        r.status = ReceivableStatus.VERIFIED;
        r.advanceRateBps = p.advanceRateBps;
        r.createdAt = uint64(block.timestamp);
        r.registrar = msg.sender;
        r.faceValue = p.faceValue;
        r.verifiedValue = p.verifiedValue;
        r.eligibleCapacity = capacity;
        r.certificateHash = certificateHash;
        receivableByCommitment[p.commitment] = p.receivableId;

        emit ReceivableRegistered(
            p.receivableId, p.commitment, msg.sender, p.faceValue, p.verifiedValue, capacity, certificateHash
        );
    }

    function _verifyAttestations(RegisterParams calldata p, Attestation[] calldata atts, bytes[] calldata sigs)
        internal
        returns (bytes32 certificateHash)
    {
        if (atts.length != sigs.length || atts.length == 0) revert AttestationCountMismatch();
        uint256 mask;
        bytes memory digests;
        for (uint256 i = 0; i < atts.length; i++) {
            Attestation calldata a = atts[i];
            if (a.receivableId != p.receivableId || a.commitment != p.commitment || a.verifiedValue != p.verifiedValue)
            {
                revert AttestationSubjectMismatch(i);
            }
            if (a.result != RESULT_PASS) revert AttestationNotPassing(i);
            if (a.policyVersion != activePolicyVersion) revert AttestationWrongPolicy(i);
            if (a.issuedAt > block.timestamp || a.expiresAt <= block.timestamp) revert AttestationExpired(i);

            bytes32 digest = attestationDigest(a);
            address signer = ECDSA.recover(digest, sigs[i]);
            if (!hasRole(VERIFIER_ROLE, signer) || verifierCheckType[signer] != a.checkType) {
                revert UnauthorizedVerifier(i, signer);
            }
            uint256 bit = 1 << a.checkType;
            if (mask & bit != 0) revert DuplicateCheckType(a.checkType);
            mask |= bit;
            digests = abi.encodePacked(digests, digest);
            emit AttestationAccepted(p.receivableId, signer, a.checkType, digest);
        }
        if (mask & REQUIRED_CHECKS_MASK != REQUIRED_CHECKS_MASK) revert MissingRequiredChecks(mask);
        certificateHash = keccak256(digests);
    }

    function attestationDigest(Attestation calldata a) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    ATTESTATION_TYPEHASH,
                    a.receivableId,
                    a.commitment,
                    a.verifiedValue,
                    a.checkType,
                    a.result,
                    a.evidenceHash,
                    a.policyVersion,
                    a.issuedAt,
                    a.expiresAt
                )
            )
        );
    }

    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    // ─────────────────────── Financing coordination ──────────────────
    /// @notice Atomically reserve part of the remaining eligible capacity.
    function reserveFinancing(bytes32 receivableId, bytes32 reservationId, uint256 amount, uint64 expiresAt)
        external
        onlyRole(BANK_ROLE)
    {
        Receivable storage r = _existing(receivableId);
        if (r.frozen) revert ReceivableIsFrozen(receivableId);
        if (reservationId == bytes32(0) || _reservations[reservationId].status != ReservationStatus.NONE) {
            revert ReservationIdUsed(reservationId);
        }
        if (amount == 0) revert InvalidAmount();
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + maxReservationTtl) {
            revert InvalidExpiry(expiresAt);
        }
        uint256 avail = r.eligibleCapacity - r.reserved - r.allocated;
        if (amount > avail) revert InsufficientCapacity(amount, avail);

        r.reserved += amount;
        _reservations[reservationId] = Reservation({
            receivableId: receivableId,
            bank: msg.sender,
            amount: amount,
            expiresAt: expiresAt,
            status: ReservationStatus.ACTIVE
        });
        emit ReservationCreated(receivableId, reservationId, msg.sender, amount, expiresAt);
    }

    function finalizeReservation(bytes32 reservationId) external onlyRole(BANK_ROLE) {
        Reservation storage res = _activeReservation(reservationId);
        if (res.bank != msg.sender) revert NotReservationOwner(reservationId, msg.sender);
        if (block.timestamp >= res.expiresAt) revert ReservationExpiredAlready(reservationId);
        Receivable storage r = _receivables[res.receivableId];
        if (r.frozen) revert ReceivableIsFrozen(res.receivableId);

        res.status = ReservationStatus.FINALIZED;
        r.reserved -= res.amount;
        r.allocated += res.amount;
        bankAllocated[res.receivableId][msg.sender] += res.amount;
        if (r.status != ReceivableStatus.FINANCING_ACTIVE) r.status = ReceivableStatus.FINANCING_ACTIVE;

        emit ReservationFinalized(res.receivableId, reservationId, msg.sender, res.amount);
        emit FinancingAllocated(res.receivableId, msg.sender, res.amount, r.allocated);
    }

    function cancelReservation(bytes32 reservationId) external {
        Reservation storage res = _activeReservation(reservationId);
        if (res.bank != msg.sender && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotReservationOwner(reservationId, msg.sender);
        }
        res.status = ReservationStatus.CANCELLED;
        _receivables[res.receivableId].reserved -= res.amount;
        emit ReservationCancelled(res.receivableId, reservationId, msg.sender, res.amount);
    }

    /// @notice Permissionless: anyone may release an expired reservation. The contract,
    ///         not an off-chain timer, decides whether it has expired.
    function expireReservation(bytes32 reservationId) external {
        Reservation storage res = _activeReservation(reservationId);
        if (block.timestamp < res.expiresAt) revert ReservationNotYetExpired(reservationId);
        res.status = ReservationStatus.EXPIRED;
        _receivables[res.receivableId].reserved -= res.amount;
        emit ReservationExpired(res.receivableId, reservationId, msg.sender, res.amount);
    }

    // ─────────────────────── Settlement (FR-FIN-08/09) ─────────────────
    /// @notice An authorized settlement actor records a principal repayment against one bank's allocation.
    ///         The repaid principal leaves `allocated`, so it becomes available capacity again (MVP rule, spec §5.8).
    ///         When a bank's claim reaches zero it is released. Simulated settlement: a transaction cannot prove that
    ///         money reached a bank account; `settlementRef` commits to the off-chain settlement evidence.
    /// @dev Allowed while frozen: repayment reduces exposure and never erases another lender's rights.
    function recordRepayment(bytes32 receivableId, address bank, uint256 amount, bytes32 settlementRef)
        external
        onlyRole(SETTLEMENT_ROLE)
    {
        Receivable storage r = _existing(receivableId);
        if (settlementRef == bytes32(0) || settlementRefUsed[settlementRef]) revert SettlementRefUsed(settlementRef);
        if (amount == 0) revert InvalidAmount();
        uint256 outstanding = bankAllocated[receivableId][bank];
        if (amount > outstanding) revert RepaymentExceedsOutstanding(amount, outstanding);

        settlementRefUsed[settlementRef] = true;
        outstanding -= amount;
        bankAllocated[receivableId][bank] = outstanding;
        r.allocated -= amount;
        repaidTotal[receivableId] += amount;
        r.status = (r.allocated == 0 && r.reserved == 0) ? ReceivableStatus.SETTLED : ReceivableStatus.PARTIALLY_SETTLED;

        emit RepaymentRecorded(receivableId, bank, amount, outstanding, settlementRef, msg.sender);
        if (outstanding == 0) emit FinancingReleased(receivableId, bank, settlementRef);
    }

    // ─────────────────────────── Disputes ────────────────────────────
    /// @notice Freeze blocks new reservations and finalizations. Existing allocations are preserved.
    function freezeReceivable(bytes32 receivableId, bytes32 reasonHash) external onlyRole(DISPUTE_ROLE) {
        _existing(receivableId).frozen = true;
        emit ReceivableFrozen(receivableId, msg.sender, reasonHash);
    }

    function unfreezeReceivable(bytes32 receivableId, bytes32 reasonHash) external onlyRole(DISPUTE_ROLE) {
        _existing(receivableId).frozen = false;
        emit ReceivableUnfrozen(receivableId, msg.sender, reasonHash);
    }

    // ───────────────────────────── Views ─────────────────────────────
    function getReceivable(bytes32 receivableId) external view returns (Receivable memory) {
        return _receivables[receivableId];
    }

    function getReservation(bytes32 reservationId) external view returns (Reservation memory) {
        return _reservations[reservationId];
    }

    function availableCapacity(bytes32 receivableId) external view returns (uint256) {
        Receivable storage r = _receivables[receivableId];
        return r.eligibleCapacity - r.reserved - r.allocated;
    }

    // ─────────────────────────── Internals ───────────────────────────
    function _existing(bytes32 receivableId) internal view returns (Receivable storage r) {
        r = _receivables[receivableId];
        if (r.status == ReceivableStatus.NONE) revert ReceivableNotFound(receivableId);
    }

    function _activeReservation(bytes32 reservationId) internal view returns (Reservation storage res) {
        res = _reservations[reservationId];
        if (res.status != ReservationStatus.ACTIVE) revert ReservationNotActive(reservationId);
    }
}
