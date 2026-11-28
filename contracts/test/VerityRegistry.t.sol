// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {BaseTest} from "./Base.t.sol";
import {VerityRegistry} from "../src/VerityRegistry.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";

contract RegistrationTest is BaseTest {
    function test_registersVerifiedReceivableWithCapacity() public {
        _register(RID, COMMIT);
        VerityRegistry.Receivable memory r = reg.getReceivable(RID);
        assertEq(uint8(r.status), uint8(VerityRegistry.ReceivableStatus.VERIFIED));
        assertEq(r.eligibleCapacity, CAPACITY);
        assertEq(reg.availableCapacity(RID), CAPACITY);
        assertEq(reg.receivableByCommitment(COMMIT), RID);
        assertTrue(r.certificateHash != bytes32(0));
    }

    function test_rejectsDuplicateCommitment() public {
        _register(RID, COMMIT);
        bytes32 rid2 = keccak256("receivable-2");
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(rid2, COMMIT);
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.DuplicateReceivable.selector, RID));
        reg.registerReceivable(_params(rid2, COMMIT), atts, sigs);
    }

    function test_rejectsMissingCheck() public {
        (VerityRegistry.Attestation[] memory all, bytes[] memory allSigs) = _fullBundle(RID, COMMIT);
        VerityRegistry.Attestation[] memory atts = new VerityRegistry.Attestation[](3);
        bytes[] memory sigs = new bytes[](3);
        for (uint256 i = 0; i < 3; i++) {
            atts[i] = all[i];
            sigs[i] = allSigs[i];
        }
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.MissingRequiredChecks.selector, uint256(0xE)));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsForgedSignature() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        uint256 attackerPk = 0xBAD;
        sigs[1] = _sign(attackerPk, atts[1]);
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.UnauthorizedVerifier.selector, 1, vm.addr(attackerPk)));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsVerifierSigningOutsideItsCheckType() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        sigs[0] = _sign(verifierPk[2], atts[0]); // invoice verifier signs identity check
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.UnauthorizedVerifier.selector, 0, verifier[2]));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsRevokedVerifier() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        bytes32 role = reg.VERIFIER_ROLE();
        vm.prank(admin);
        reg.revokeInstitution(verifier[1], role);
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.UnauthorizedVerifier.selector, 0, verifier[1]));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsTamperedValue() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        VerityRegistry.RegisterParams memory p = _params(RID, COMMIT);
        p.verifiedValue = FACE - 1; // registrar tries to change the value verifiers saw
        p.faceValue = FACE;
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.AttestationSubjectMismatch.selector, 0));
        reg.registerReceivable(p, atts, sigs);
    }

    function test_rejectsExpiredAttestation() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        vm.warp(block.timestamp + 2 days);
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.AttestationExpired.selector, 0));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsFailingAttestationEvenIfSigned() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        atts[2].result = 2; // FAIL
        sigs[2] = _sign(verifierPk[3], atts[2]);
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.AttestationNotPassing.selector, 2));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsDuplicateCheckTypeInBundle() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        atts[3] = atts[0];
        sigs[3] = sigs[0];
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.DuplicateCheckType.selector, uint8(1)));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }

    function test_rejectsAdvanceRateAbovePolicy() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        VerityRegistry.RegisterParams memory p = _params(RID, COMMIT);
        p.advanceRateBps = 9500;
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidAdvanceRate.selector, uint16(9500)));
        reg.registerReceivable(p, atts, sigs);
    }

    function test_onlyRegistrarCanRegister() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        bytes32 role = reg.REGISTRAR_ROLE();
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, bankA, role));
        reg.registerReceivable(_params(RID, COMMIT), atts, sigs);
    }
}

contract FinancingTest is BaseTest {
    function setUp() public override {
        super.setUp();
        _register(RID, COMMIT);
    }

    /// Spec scenario 3 + 4: A takes 5M, B takes 3M, C's 2M is rejected.
    function test_demoScenario_multiBankThenExcessRejected() public {
        _reserve(bankA, "A-1", 5_000_000 * PKR);
        vm.prank(bankA);
        reg.finalizeReservation("A-1");

        _reserve(bankB, "B-1", 3_000_000 * PKR);
        vm.prank(bankB);
        reg.finalizeReservation("B-1");

        assertEq(reg.availableCapacity(RID), 0);
        assertEq(reg.bankAllocated(RID, bankA), 5_000_000 * PKR);
        assertEq(reg.bankAllocated(RID, bankB), 3_000_000 * PKR);
        assertEq(uint8(reg.getReceivable(RID).status), uint8(VerityRegistry.ReceivableStatus.FINANCING_ACTIVE));

        vm.prank(bankC);
        vm.expectRevert(
            abi.encodeWithSelector(VerityRegistry.InsufficientCapacity.selector, 2_000_000 * PKR, uint256(0))
        );
        reg.reserveFinancing(RID, "C-1", 2_000_000 * PKR, uint64(block.timestamp + 1 hours));
        assertEq(reg.getReceivable(RID).allocated, CAPACITY);
    }

    /// Spec scenario 5: two requests for 2M against 3M remaining; second reverts.
    function test_raceSecondRequestReverts() public {
        _reserve(bankA, "A-1", 5_000_000 * PKR);
        _reserve(bankB, "B-1", 2_000_000 * PKR);
        vm.prank(bankC);
        vm.expectRevert(
            abi.encodeWithSelector(VerityRegistry.InsufficientCapacity.selector, 2_000_000 * PKR, 1_000_000 * PKR)
        );
        reg.reserveFinancing(RID, "C-1", 2_000_000 * PKR, uint64(block.timestamp + 1 hours));
    }

    function test_replayedReservationIdRejected() public {
        _reserve(bankA, "A-1", 1_000_000 * PKR);
        vm.prank(bankA);
        reg.cancelReservation("A-1");
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationIdUsed.selector, bytes32("A-1")));
        reg.reserveFinancing(RID, "A-1", 1_000_000 * PKR, uint64(block.timestamp + 1 hours));
    }

    /// Spec scenario 6.
    function test_expiryReleasesCapacityAndBlocksFinalize() public {
        _reserve(bankA, "A-1", 2_000_000 * PKR);
        vm.prank(bankC);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationNotYetExpired.selector, bytes32("A-1")));
        reg.expireReservation("A-1");

        vm.warp(block.timestamp + 1 hours);
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationExpiredAlready.selector, bytes32("A-1")));
        reg.finalizeReservation("A-1");

        vm.prank(bankC); // permissionless
        reg.expireReservation("A-1");
        assertEq(reg.availableCapacity(RID), CAPACITY);
        assertEq(uint8(reg.getReservation("A-1").status), uint8(VerityRegistry.ReservationStatus.EXPIRED));
    }

    function test_onlyOwnerCanFinalizeOrCancel() public {
        _reserve(bankA, "A-1", 1_000_000 * PKR);
        vm.prank(bankB);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.NotReservationOwner.selector, bytes32("A-1"), bankB));
        reg.finalizeReservation("A-1");
        vm.prank(bankB);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.NotReservationOwner.selector, bytes32("A-1"), bankB));
        reg.cancelReservation("A-1");
        vm.prank(admin); // admin may cancel
        reg.cancelReservation("A-1");
        assertEq(reg.availableCapacity(RID), CAPACITY);
    }

    function test_cannotFinalizeTwice() public {
        _reserve(bankA, "A-1", 1_000_000 * PKR);
        vm.startPrank(bankA);
        reg.finalizeReservation("A-1");
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationNotActive.selector, bytes32("A-1")));
        reg.finalizeReservation("A-1");
        vm.stopPrank();
    }

    function test_expiryWindowEnforced() public {
        vm.startPrank(bankA);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidExpiry.selector, uint64(block.timestamp)));
        reg.reserveFinancing(RID, "A-1", 1, uint64(block.timestamp));
        uint64 tooLate = uint64(block.timestamp + 2 days);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidExpiry.selector, tooLate));
        reg.reserveFinancing(RID, "A-1", 1, tooLate);
        vm.stopPrank();
    }

    function test_nonBankCannotReserve() public {
        address outsider = makeAddr("outsider");
        bytes32 role = reg.BANK_ROLE();
        vm.prank(outsider);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, outsider, role));
        reg.reserveFinancing(RID, "X-1", 1, uint64(block.timestamp + 1 hours));
    }

    /// Spec scenario 9: freeze blocks new financing but preserves existing allocations.
    function test_freezeBlocksNewFinancingKeepsAllocations() public {
        _reserve(bankA, "A-1", 5_000_000 * PKR);
        vm.prank(bankA);
        reg.finalizeReservation("A-1");
        _reserve(bankB, "B-1", 1_000_000 * PKR);

        vm.prank(admin);
        reg.freezeReceivable(RID, keccak256("buyer dispute"));

        vm.prank(bankC);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReceivableIsFrozen.selector, RID));
        reg.reserveFinancing(RID, "C-1", 1, uint64(block.timestamp + 1 hours));
        vm.prank(bankB);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReceivableIsFrozen.selector, RID));
        reg.finalizeReservation("B-1");

        vm.prank(bankB); // cancelling is still allowed
        reg.cancelReservation("B-1");
        assertEq(reg.bankAllocated(RID, bankA), 5_000_000 * PKR);

        vm.prank(admin);
        reg.unfreezeReceivable(RID, keccak256("resolved"));
        _reserve(bankC, "C-2", 1_000_000 * PKR);
    }

    function testFuzz_reserveNeverExceedsCapacity(uint256 a, uint256 b) public {
        a = bound(a, 1, CAPACITY * 2);
        b = bound(b, 1, CAPACITY * 2);
        vm.prank(bankA);
        try reg.reserveFinancing(RID, "A", a, uint64(block.timestamp + 1 hours)) {} catch {}
        vm.prank(bankB);
        try reg.reserveFinancing(RID, "B", b, uint64(block.timestamp + 1 hours)) {} catch {}
        VerityRegistry.Receivable memory r = reg.getReceivable(RID);
        assertLe(r.reserved + r.allocated, r.eligibleCapacity);
    }
}
