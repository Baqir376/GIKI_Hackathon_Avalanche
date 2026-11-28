// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaseTest} from "./Base.t.sol";
import {VerityRegistry} from "../src/VerityRegistry.sol";

/// Random sequences of reserve / finalize / cancel / expire / repay / time-warp by three banks and a settlement actor.
contract FinancingHandler is Test {
    VerityRegistry internal reg;
    bytes32 internal rid;
    address[3] internal banks;
    bytes32[] public reservationIds;
    uint256 internal nonce;

    // ghost accounting
    uint256 public ghostReserved;
    uint256 public ghostAllocated;

    address internal admin;

    constructor(VerityRegistry reg_, bytes32 rid_, address[3] memory banks_, address admin_) {
        admin = admin_;
        reg = reg_;
        rid = rid_;
        banks = banks_;
    }

    function reserve(uint256 bankSeed, uint256 amount, uint256 ttl) external {
        address bank = banks[bankSeed % 3];
        uint256 avail = reg.availableCapacity(rid);
        amount = bound(amount, 1, avail + 1_000_000_00); // sometimes over-ask
        ttl = bound(ttl, 1, 1 days);
        bytes32 id = keccak256(abi.encode(nonce++));
        vm.prank(bank);
        try reg.reserveFinancing(rid, id, amount, uint64(block.timestamp + ttl)) {
            reservationIds.push(id);
            ghostReserved += amount;
        } catch {}
    }

    function finalize(uint256 idx) external {
        if (reservationIds.length == 0) return;
        bytes32 id = reservationIds[idx % reservationIds.length];
        VerityRegistry.Reservation memory res = reg.getReservation(id);
        vm.prank(res.bank);
        try reg.finalizeReservation(id) {
            ghostReserved -= res.amount;
            ghostAllocated += res.amount;
        } catch {}
    }

    function cancel(uint256 idx) external {
        if (reservationIds.length == 0) return;
        bytes32 id = reservationIds[idx % reservationIds.length];
        VerityRegistry.Reservation memory res = reg.getReservation(id);
        vm.prank(res.bank);
        try reg.cancelReservation(id) {
            ghostReserved -= res.amount;
        } catch {}
    }

    function expire(uint256 idx) external {
        if (reservationIds.length == 0) return;
        bytes32 id = reservationIds[idx % reservationIds.length];
        VerityRegistry.Reservation memory res = reg.getReservation(id);
        try reg.expireReservation(id) {
            ghostReserved -= res.amount;
        } catch {}
    }

    /// a settlement actor repays part of a random bank's claim (restores capacity)
    function repay(uint256 bankSeed, uint256 amount) external {
        address bank = banks[bankSeed % 3];
        uint256 out = reg.bankAllocated(rid, bank);
        if (out == 0) return;
        amount = bound(amount, 1, out);
        vm.prank(admin);
        try reg.recordRepayment(rid, bank, amount, keccak256(abi.encode("settle", nonce++))) {
            ghostAllocated -= amount;
        } catch {}
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 6 hours));
    }
}

contract CapacityInvariantTest is BaseTest {
    FinancingHandler internal handler;

    function setUp() public override {
        super.setUp();
        _register(RID, COMMIT);
        handler = new FinancingHandler(reg, RID, [bankA, bankB, bankC], admin);
        targetContract(address(handler));
    }

    /// The core safety property of VerityFlow.
    function invariant_neverOverCommitted() public view {
        VerityRegistry.Receivable memory r = reg.getReceivable(RID);
        assertLe(r.reserved + r.allocated, r.eligibleCapacity);
    }

    /// On-chain totals always equal the sum of individual reservation states.
    function invariant_accountingMatchesGhost() public view {
        VerityRegistry.Receivable memory r = reg.getReceivable(RID);
        assertEq(r.reserved, handler.ghostReserved());
        assertEq(r.allocated, handler.ghostAllocated());
    }

    /// Per-bank allocations sum to the total allocated.
    function invariant_perBankSumsToTotal() public view {
        uint256 sum = reg.bankAllocated(RID, bankA) + reg.bankAllocated(RID, bankB) + reg.bankAllocated(RID, bankC);
        assertEq(sum, reg.getReceivable(RID).allocated);
    }
}
