import { recoverTypedDataAddress, type Hex } from "viem";

/** Independently re-verify an attestation's EIP-712 signature in the browser (no trust in our API). */
export async function recoverAttestationSigner(a: any, chainId: number, registry: string): Promise<string> {
  return recoverTypedDataAddress({
    domain: { name: "VerityFlow", version: "1", chainId, verifyingContract: registry as Hex },
    types: {
      Attestation: [
        { name: "receivableId", type: "bytes32" },
        { name: "commitment", type: "bytes32" },
        { name: "verifiedValue", type: "uint256" },
        { name: "checkType", type: "uint8" },
        { name: "result", type: "uint8" },
        { name: "evidenceHash", type: "bytes32" },
        { name: "policyVersion", type: "bytes32" },
        { name: "issuedAt", type: "uint64" },
        { name: "expiresAt", type: "uint64" },
      ],
    },
    primaryType: "Attestation",
    message: {
      receivableId: a.receivable_id,
      commitment: a.commitment,
      verifiedValue: BigInt(a.verified_value),
      checkType: a.check_type,
      result: a.result,
      evidenceHash: a.evidence_hash,
      policyVersion: a.policy_version,
      issuedAt: BigInt(a.issued_at),
      expiresAt: BigInt(a.expires_at),
    },
    signature: a.signature as Hex,
  });
}
