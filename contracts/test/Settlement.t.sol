// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {BaseTest} from "./Base.t.sol";
import {VerityRegistry} from "../src/VerityRegistry.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";

/// FR-FIN-08 repayment / FR-FIN-09 release (spec §8.7 Workflow G).
contract SettlementTest is BaseTest {
    uint256 internal constant M = 1_000_000_00; // PKR 1M in paisa
    bytes32 internal constant REF1 = keccak256("settlement-1");
    bytes32 internal constant REF2 = keccak256("settlement-2");

    function setUp() public override {
        super.setUp();
        _register(RID, COMMIT);
        _reserve(bankA, keccak256("resA"), 5 * M);
        vm.prank(bankA);
        reg.finalizeReservation(keccak256("resA"));
        _reserve(bankB, keccak256("resB"), 3 * M);
        vm.prank(bankB);
        reg.finalizeReservation(keccak256("resB"));
    }

    function test_partialRepaymentRestoresCapacity() public {
        assertEq(reg.availableCapacity(RID), 0);
        vm.prank(admin);
        vm.expectEmit(true, true, false, true);
        emit VerityRegistry.RepaymentRecorded(RID, bankA, 2 * M, 3 * M, REF1, admin);
        reg.recordRepayment(RID, bankA, 2 * M, REF1);

        VerityRegistry.Receivable memory r = reg.getReceivable(RID);
        assertEq(r.allocated, 6 * M);
        assertEq(reg.bankAllocated(RID, bankA), 3 * M);
        assertEq(reg.repaidTotal(RID), 2 * M);
        assertEq(reg.availableCapacity(RID), 2 * M);
        assertEq(uint8(r.status), uint8(VerityRegistry.ReceivableStatus.PARTIALLY_SETTLED));
    }

    function test_bankCCanFinanceAfterRepayment() public {
        // the spec's "later 2M request must fail until a valid repayment" — and then succeed
        vm.prank(bankC);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.InsufficientCapacity.selector, 2 * M, 0));
        reg.reserveFinancing(RID, keccak256("resC"), 2 * M, uint64(block.timestamp + 1 hours));

        vm.prank(admin);
        reg.recordRepayment(RID, bankA, 2 * M, REF1);
        _reserve(bankC, keccak256("resC"), 2 * M);
        vm.prank(bankC);
        reg.finalizeReservation(keccak256("resC"));
        assertEq(uint8(reg.getReceivable(RID).status), uint8(VerityRegistry.ReceivableStatus.FINANCING_ACTIVE));
        assertEq(reg.availableCapacity(RID), 0);
    }

    function test_fullRepaymentReleasesClaimAndSettles() public {
        vm.startPrank(admin);
        vm.expectEmit(true, true, false, true);
        emit VerityRegistry.FinancingReleased(RID, bankA, REF1);
        reg.recordRepayment(RID, bankA, 5 * M, REF1);
        reg.recordRepayment(RID, bankB, 3 * M, REF2);
        vm.stopPrank();
        VerityRegistry.Receivable memory r = reg.getReceivable(RID);
        assertEq(r.allocated, 0);
        assertEq(reg.repaidTotal(RID), 8 * M);
        assertEq(uint8(r.status), uint8(VerityRegistry.ReceivableStatus.SETTLED));
    }

    function test_onlySettlementRole() public {
        bytes32 role = reg.SETTLEMENT_ROLE();
        vm.prank(bankA); // a bank cannot mark its own claim repaid
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, bankA, role));
        reg.recordRepayment(RID, bankA, 1 * M, REF1);
    }

    function test_settlementRefCannotBeReplayed() public {
        vm.startPrank(admin);
        reg.recordRepayment(RID, bankA, 1 * M, REF1);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.SettlementRefUsed.selector, REF1));
        reg.recordRepayment(RID, bankA, 1 * M, REF1);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.SettlementRefUsed.selector, bytes32(0)));
        reg.recordRepayment(RID, bankA, 1 * M, bytes32(0));
        vm.stopPrank();
    }

    function test_cannotRepayMoreThanOutstanding() public {
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.RepaymentExceedsOutstanding.selector, 4 * M, 3 * M));
        reg.recordRepayment(RID, bankB, 4 * M, REF1);
    }

    function test_rejectsZeroAndUnknown() public {
        vm.startPrank(admin);
        vm.expectRevert(VerityRegistry.InvalidAmount.selector);
        reg.recordRepayment(RID, bankA, 0, REF1);
        bytes32 nope = keccak256("nope");
        vm.expectRevert(abi.encodeWithSelector(VerityRegistry.ReceivableNotFound.selector, nope));
        reg.recordRepayment(nope, bankA, 1, REF1);
        vm.stopPrank();
    }

    function test_repaymentAllowedWhileFrozenAndKeepsOthersRights() public {
        vm.startPrank(admin);
        reg.freezeReceivable(RID, keccak256("dispute"));
        reg.recordRepayment(RID, bankA, 5 * M, REF1);
        vm.stopPrank();
        assertEq(reg.bankAllocated(RID, bankB), 3 * M); // Bank B's claim untouched
        assertTrue(reg.getReceivable(RID).frozen);
    }
}
