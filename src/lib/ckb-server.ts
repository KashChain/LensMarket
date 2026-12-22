import { getCkbNetwork } from "./backend";
import type { CkbNetwork } from "./types";

/**
 * Server-only CKB helpers built on the official CCC SDK (`@ckb-ccc/shell`).
 * No private keys or seed phrases are ever accepted here except the optional
 * operator anchoring key, which stays in server environment variables.
 */

function openClient(network: CkbNetwork) {
  // Imported lazily so pages that never touch CKB don't load the SDK.
  return import("@ckb-ccc/shell").then(({ ccc }) => {
    const owner = network === "mainnet" ? ccc.ClientPublicMainnet.open() : ccc.ClientPublicTestnet.open();
    return { ccc, owner };
  });
}

/** Validates that an address string parses and belongs to the given network. */
export async function isValidCkbAddressForNetwork(
  address: string,
  network: CkbNetwork = getCkbNetwork(),
): Promise<boolean> {
  const trimmed = address.trim();
  const expectedPrefix = network === "mainnet" ? "ckb1" : "ckt1";
  if (!trimmed.toLowerCase().startsWith(expectedPrefix)) return false;
  try {
    const { ccc, owner } = await openClient(network);
    try {
      const parsed = await ccc.Address.fromString(trimmed, owner.value);
      const prefix = parsed.prefix;
      return network === "mainnet" ? prefix === "ckb" : prefix === "ckt";
    } finally {
      await owner.dispose();
    }
  } catch {
    return false;
  }
}

/** Verifies a CIP-01 / CCC signed message using the static CCC verifier. */
export async function verifyCkbSignedMessage(
  message: string,
  signature: string,
  identity: string,
  signType: string,
): Promise<boolean> {
  try {
    const { ccc } = await openClient(getCkbNetwork());
    const allowed = Object.values(ccc.SignerSignType) as string[];
    if (!allowed.includes(signType)) return false;
    const sig = new ccc.Signature(signature, identity, signType as (typeof ccc.SignerSignType)[keyof typeof ccc.SignerSignType]);
    return await ccc.Signer.verifyMessage(message, sig);
  } catch (error) {
    console.warn("[LensMarket] CKB signature verification error:", (error as Error).message);
    return false;
  }
}

export interface CkbPaymentVerification {
  ok: boolean;
  error?: string;
  txHash?: string;
  status?: "committed" | "pending" | "unknown";
  confirmations?: number;
  blockNumber?: string | null;
  fromAddress?: string | null;
  toAddress?: string;
  matchedShannon?: string;
}

function normalizeHex(value: string): string {
  return value.toLowerCase().replace(/^0x/, "");
}

/**
 * Server-side verification of a CKB payment transaction. A payment is only
 * accepted when the transaction is committed and one of its outputs pays at
 * least the expected amount (in Shannon) to the seller's exact lock script.
 */
export async function verifyCkbPaymentOnChain(input: {
  txHash: string;
  toAddress: string;
  expectedShannon: bigint;
  network: CkbNetwork;
}): Promise<CkbPaymentVerification> {
  const txHash = input.txHash.trim().toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(txHash)) {
    return { ok: false, error: "Enter a valid CKB transaction hash (0x followed by 64 hex characters)." };
  }
  if (input.expectedShannon <= 0n) {
    return { ok: false, error: "This order has no valid CKB amount to verify." };
  }
  try {
    const { ccc, owner } = await openClient(input.network);
    try {
      const client = owner.value;
      const target = await ccc.Address.fromString(input.toAddress, client);
      const response = await client.getTransaction(txHash);
      if (!response) {
        return { ok: false, error: `Transaction not found on CKB ${input.network}. Check the hash and network.` };
      }
      if (response.status !== "committed") {
        return {
          ok: false,
          error: `Transaction is ${response.status} on CKB ${input.network}; it must be committed before the order is marked paid. Try again shortly.`,
          status: response.status === "pending" ? "pending" : "unknown",
        };
      }
      const outputs = response.transaction.outputs ?? [];
      const matched = outputs.find((output) => {
        const lock = output.lock;
        return (
          normalizeHex(lock.codeHash) === normalizeHex(target.script.codeHash) &&
          lock.hashType === target.script.hashType &&
          normalizeHex(lock.args) === normalizeHex(target.script.args) &&
          BigInt(output.capacity) >= input.expectedShannon
        );
      });
      if (!matched) {
        return {
          ok: false,
          error: `This transaction does not contain an output of at least ${input.expectedShannon.toString()} shannon to the seller's CKB address.`,
          status: "committed",
        };
      }
      let fromAddress: string | null = null;
      try {
        const firstInput = response.transaction.inputs?.[0];
        if (firstInput) {
          const cell = await client.getCell(firstInput.previousOutput);
          if (cell) {
            fromAddress = ccc.Address.fromScript(cell.cellOutput.lock, client).toString();
          }
        }
      } catch {
        // Sender derivation is best-effort; it is not required for settlement.
      }
      return {
        ok: true,
        txHash,
        status: "committed",
        confirmations: 1,
        blockNumber: response.blockNumber !== undefined ? String(response.blockNumber) : null,
        fromAddress,
        toAddress: input.toAddress,
        matchedShannon: BigInt(matched.capacity).toString(),
      };
    } finally {
      await owner.dispose();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown CKB verification error";
    return { ok: false, error: `Could not verify the transaction on CKB ${input.network}: ${message}` };
  }
}
