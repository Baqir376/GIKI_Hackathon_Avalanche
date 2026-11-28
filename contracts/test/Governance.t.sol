// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {BaseTest} from "./Base.t.sol";
import {VerityRegistry} from "../src/VerityRegistry.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";

/// Admin / governance guards and the remaining revert branches.
contract GovernanceTest is BaseTest {
    function test_constructorRejectsZeroAdmin() public {
        vm.expectRevert(VerityRegistry.ZeroAddress.selector);
        new VerityRegistry(address(0), POLICY);
    }

    function test_registrationsRejectZeroAddresses() public {
        vm.startPrank(admin);
        vm.expectRevert(VerityRegistry.ZeroAddress.selector);
        reg.registerBank(address(0), "x");
        vm.expectRevert(VerityRegistry.ZeroAddress.selector);
        reg.registerVerifier(address(0), "x", 1);
        vm.expectRevert(VerityRegistry.ZeroAddress.selector);
        reg.registerRegistrar(address(0), "x");
        vm.stopPrank();
    }

    function test_verifierCheckTypeMustBeKnown() public {
        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidCheckType.selector, uint8(0)));
        reg.registerVerifier(makeAddr("v0"), "v", 0);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidCheckType.selector, uint8(5)));
        reg.registerVerifier(makeAddr("v5"), "v", 5);
        vm.stopPrank();
    }

    function test_onlyAdminGoverns() public {
        bytes32 adminRole = reg.DEFAULT_ADMIN_ROLE();
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, bankA, adminRole));
        reg.registerBank(bankA, "self-promote");
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, bankA, adminRole));
        reg.setPolicy("VF-EVIL", 10_000, 365 days);
    }

    function test_setPolicyValidatesAndRotatesVersion() public {
        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidAdvanceRate.selector, uint16(0)));
        reg.setPolicy("VF-BASE-2", 0, 1 days);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidAdvanceRate.selector, uint16(10_001)));
        reg.setPolicy("VF-BASE-2", 10_001, 1 days);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InvalidExpiry.selector, uint64(0)));
        reg.setPolicy("VF-BASE-2", 8000, 0);
        reg.setPolicy("VF-BASE-2", 7000, 2 days);
        vm.stopPrank();
        assertEq(reg.activePolicyVersion(), bytes32("VF-BASE-2"));
        assertEq(reg.maxAdvanceRateBps(), 7000);

        // attestations signed under the old policy are no longer accepted
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        VerityRegistry.RegisterParams memory p = _params(RID, COMMIT);
        p.advanceRateBps = 7000;
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.AttestationWrongPolicy.selector, 0));
        reg.registerReceivable(p, atts, sigs);
    }

    function test_registerRejectsBadInputs() public {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, COMMIT);
        VerityRegistry.RegisterParams memory p = _params(bytes32(0), COMMIT);
        vm.startPrank(registrar);
        vm.expectRevert(VerityRegistry.InvalidValues.selector);
        reg.registerReceivable(p, atts, sigs);
        p = _params(RID, COMMIT);
        p.verifiedValue = FACE + 1; // verified can never exceed face value
        vm.expectRevert(VerityRegistry.InvalidValues.selector);
        reg.registerReceivable(p, atts, sigs);
        bytes[] memory short = new bytes[](3);
        vm.expectRevert(VerityRegistry.AttestationCountMismatch.selector);
        reg.registerReceivable(_params(RID, COMMIT), atts, short);
        vm.stopPrank();
    }

    function test_receivableIdCannotBeReused() public {
        _register(RID, COMMIT);
        bytes32 otherCommit = keccak256("commitment-2");
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(RID, otherCommit);
        vm.prank(registrar);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReceivableIdTaken.selector, RID));
        reg.registerReceivable(_params(RID, otherCommit), atts, sigs);
    }

    function test_financingUnknownReceivableReverts() public {
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReceivableNotFound.selector, RID));
        reg.reserveFinancing(RID, "A-1", 1, uint64(block.timestamp + 1 hours));
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReceivableNotFound.selector, RID));
        reg.freezeReceivable(RID, "x");
    }

    function test_zeroAmountAndZeroIdRejected() public {
        _register(RID, COMMIT);
        vm.startPrank(bankA);
        vm.expectRevert(VerityRegistry.InvalidAmount.selector);
        reg.reserveFinancing(RID, "A-1", 0, uint64(block.timestamp + 1 hours));
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationIdUsed.selector, bytes32(0)));
        reg.reserveFinancing(RID, bytes32(0), 1, uint64(block.timestamp + 1 hours));
        vm.stopPrank();
    }

    function test_cannotExpireOrCancelInactiveReservation() public {
        _register(RID, COMMIT);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationNotActive.selector, bytes32("nope")));
        reg.expireReservation("nope");
        vm.prank(bankA);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReservationNotActive.selector, bytes32("nope")));
        reg.cancelReservation("nope");
    }

    function test_viewsAndDomain() public {
        _register(RID, COMMIT);
        assertTrue(reg.domainSeparator() != bytes32(0));
        assertEq(reg.getReservation("none").bank, address(0));
        assertEq(reg.availableCapacity(RID), CAPACITY);
    }
}
