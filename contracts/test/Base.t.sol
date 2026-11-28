// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VerityRegistry} from "../src/VerityRegistry.sol";

/// Shared fixture: 3 banks, 4 verifiers, 1 registrar, PKR 10M invoice at 80%.
abstract contract BaseTest is Test {
    VerityRegistry internal reg;

    address internal admin = makeAddr("admin");
    address internal registrar = makeAddr("registrar");
    address internal bankA = makeAddr("bankA");
    address internal bankB = makeAddr("bankB");
    address internal bankC = makeAddr("bankC");

    uint256[5] internal verifierPk; // index = check type (1..4)
    address[5] internal verifier;

    bytes32 internal constant POLICY = "VF-BASE-1";
    bytes32 internal constant RID = keccak256("receivable-1");
    bytes32 internal constant COMMIT = keccak256("commitment-1");
    uint256 internal constant PKR = 100; // 1 PKR = 100 paisa
    uint256 internal constant FACE = 10_000_000 * PKR;
    uint16 internal constant ADVANCE_BPS = 8000;
    uint256 internal constant CAPACITY = 8_000_000 * PKR;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        reg = new VerityRegistry(admin, POLICY);
        vm.startPrank(admin);
        reg.registerRegistrar(registrar, "Orchestrator");
        reg.registerBank(bankA, "Bank A");
        reg.registerBank(bankB, "Bank B");
        reg.registerBank(bankC, "Bank C");
        for (uint8 t = 1; t <= 4; t++) {
            verifierPk[t] = uint256(keccak256(abi.encode("verifier", t)));
            verifier[t] = vm.addr(verifierPk[t]);
            reg.registerVerifier(verifier[t], bytes32(uint256(t)), t);
        }
        vm.stopPrank();
    }

    function _params(bytes32 rid, bytes32 commit) internal pure returns (VerityRegistry.RegisterParams memory) {
        return VerityRegistry.RegisterParams({
            receivableId: rid,
            commitment: commit,
            currency: "PKR",
            faceValue: FACE,
            verifiedValue: FACE,
            advanceRateBps: ADVANCE_BPS
        });
    }

    function _att(bytes32 rid, bytes32 commit, uint8 checkType) internal view returns (VerityRegistry.Attestation memory) {
        return VerityRegistry.Attestation({
            receivableId: rid,
            commitment: commit,
            verifiedValue: FACE,
            checkType: checkType,
            result: 1,
            evidenceHash: keccak256(abi.encode("evidence", checkType)),
            policyVersion: POLICY,
            issuedAt: uint64(block.timestamp),
            expiresAt: uint64(block.timestamp + 1 days)
        });
    }

    function _sign(uint256 pk, VerityRegistry.Attestation memory a) internal view returns (bytes memory) {
        bytes32 digest = reg.attestationDigest(a);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _fullBundle(bytes32 rid, bytes32 commit)
        internal
        view
        returns (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs)
    {
        atts = new VerityRegistry.Attestation[](4);
        sigs = new bytes[](4);
        for (uint8 t = 1; t <= 4; t++) {
            atts[t - 1] = _att(rid, commit, t);
            sigs[t - 1] = _sign(verifierPk[t], atts[t - 1]);
        }
    }

    function _register(bytes32 rid, bytes32 commit) internal {
        (VerityRegistry.Attestation[] memory atts, bytes[] memory sigs) = _fullBundle(rid, commit);
        vm.prank(registrar);
        reg.registerReceivable(_params(rid, commit), atts, sigs);
    }

    function _reserve(address bank, bytes32 resId, uint256 amount) internal {
        vm.prank(bank);
        reg.reserveFinancing(RID, resId, amount, uint64(block.timestamp + 1 hours));
    }
}
