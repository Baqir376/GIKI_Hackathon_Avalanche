// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {VerityRegistry} from "../src/VerityRegistry.sol";

/// Deploys VerityRegistry and registers the demo institutions.
/// Env: ADMIN_PRIVATE_KEY, REGISTRAR_ADDRESS, BANK_A_ADDRESS, BANK_B_ADDRESS, BANK_C_ADDRESS,
///      VERIFIER_IDENTITY_ADDRESS, VERIFIER_INVOICE_ADDRESS, VERIFIER_BUYER_ACK_ADDRESS, VERIFIER_DUPLICATE_ADDRESS
contract Deploy is Script {
    function run() external returns (VerityRegistry reg) {
        uint256 adminPk = vm.envUint("ADMIN_PRIVATE_KEY");
        address admin = vm.addr(adminPk);

        vm.startBroadcast(adminPk);
        reg = new VerityRegistry(admin, "VF-BASE-1");
        reg.registerRegistrar(vm.envAddress("REGISTRAR_ADDRESS"), "VerityFlow Orchestrator");
        reg.registerBank(vm.envAddress("BANK_A_ADDRESS"), "Bank A");
        reg.registerBank(vm.envAddress("BANK_B_ADDRESS"), "Bank B");
        reg.registerBank(vm.envAddress("BANK_C_ADDRESS"), "Bank C");
        reg.registerVerifier(vm.envAddress("VERIFIER_IDENTITY_ADDRESS"), "Identity Verifier", 1);
        reg.registerVerifier(vm.envAddress("VERIFIER_INVOICE_ADDRESS"), "Invoice Verifier", 2);
        reg.registerVerifier(vm.envAddress("VERIFIER_BUYER_ACK_ADDRESS"), "Buyer Evidence Verifier", 3);
        reg.registerVerifier(vm.envAddress("VERIFIER_DUPLICATE_ADDRESS"), "Duplicate Matcher", 4);
        vm.stopBroadcast();

        string memory json = string.concat(
            '{"address":"', vm.toString(address(reg)), '","chainId":', vm.toString(block.chainid),
            ',"blockNumber":', vm.toString(block.number), "}"
        );
        vm.writeFile(string.concat("deployments/", vm.toString(block.chainid), ".json"), json);
        console2.log("VerityRegistry deployed at", address(reg));
    }
}
