import { getCkbNetwork } from "../backend";
import { isValidCkbAddressForNetwork, verifyCkbSignedMessage } from "../ckb-server";
import { newId, randomCode, sha256Hex } from "../crypto";
import type { DataStore } from "../store";
import type { SessionUser, WalletChallengeRow, WalletConnectionRow } from "../types";
import { ServiceError } from "./users";

const CHALLENGE_TTL_MS = 10 * 60 * 1000;

export function buildWalletDid(network: "testnet" | "mainnet", address: string): string {
  return `did:ckb:${network}:${address}`;
}

export function buildWalletChallengeMessage(input: {
  address?: string;
  domain: string;
  nonce: string;
  issuedAt: string;
  expiresAt: string;
}): string {
  return [
    "LensMarket wants you to link this CKB wallet to your account.",
    `Domain: ${input.domain}`,
    `Nonce: ${input.nonce}`,
    ...(input.address ? [`Address: ${input.address}`] : []),
    `Issued At: ${input.issuedAt}`,
    `Expiration Time: ${input.expiresAt}`,
  ].join("\n");
}

/**
 * Creates a single-use challenge message for wallet linking. The message is
 * signed by the user's wallet; no private key or seed phrase ever reaches us.
 */
export async function createWalletChallenge(
  store: DataStore,
  user: SessionUser,
  domain: string,
  address?: string,
): Promise<WalletChallengeRow> {
  const now = new Date();
  const expires = new Date(now.getTime() + CHALLENGE_TTL_MS);
  // Invalidate older outstanding challenges for this user.
  const existing = await store.all("wallet_challenges");
  for (const challenge of existing) {
    if (challenge.user_id === user.id && !challenge.used_at) {
      await store.update("wallet_challenges", challenge.id, { used_at: now.toISOString() });
    }
  }
  const nonce = randomCode(24);
  const row: WalletChallengeRow = {
    id: newId(),
    user_id: user.id,
    nonce,
    message: buildWalletChallengeMessage({
      address: address?.trim() || undefined,
      domain,
      nonce,
      issuedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
    }),
    expires_at: expires.toISOString(),
    used_at: null,
    created_at: now.toISOString(),
  };
  await store.insert("wallet_challenges", row);
  return row;
}

export interface WalletSignatureInput {
  address: string;
  signature: string;
  identity: string;
  signType: string;
  challengeId: string;
}

/**
 * Verifies a wallet-signed challenge with CCC's static message verifier, then
 * stores the verified address as the user's primary wallet on the configured
 * CKB network. `proof_type` is `ckb-signature` only when verification passed.
 */
export async function linkWalletWithSignature(
  store: DataStore,
  user: SessionUser,
  input: WalletSignatureInput,
): Promise<WalletConnectionRow> {
  const address = input.address.trim();
  const signature = input.signature.trim();
  const identity = input.identity.trim();
  const signType = input.signType.trim();
  if (!address) throw new ServiceError("Connect a CKB wallet first, or enter your address.", "address");
  if (!signature || !identity || !signType) {
    throw new ServiceError("The wallet did not return a signature. Please try again.", "signature");
  }
  const network = getCkbNetwork();
  const validAddress = await isValidCkbAddressForNetwork(address, network);
  if (!validAddress) {
    throw new ServiceError(
      `That is not a valid CKB ${network} address. Switch your wallet to ${network} and reconnect.`,
      "address",
    );
  }

  const challenge = await store.get("wallet_challenges", input.challengeId);
  if (!challenge || challenge.user_id !== user.id) {
    throw new ServiceError("This wallet challenge is no longer valid. Request a new one.");
  }
  if (challenge.used_at) throw new ServiceError("This wallet challenge has already been used. Request a new one.");
  if (new Date(challenge.expires_at).getTime() <= Date.now()) {
    throw new ServiceError("This wallet challenge has expired. Request a new one.");
  }

  const verified = await verifyCkbSignedMessage(challenge.message, signature, identity, signType);
  if (!verified) {
    throw new ServiceError(
      "The wallet signature could not be verified. Make sure you signed the exact message shown.",
      "signature",
    );
  }

  const now = new Date().toISOString();
  await store.update("wallet_challenges", challenge.id, { used_at: now });

  const wallets = (await store.all("wallet_connections")).filter((row) => row.user_id === user.id);
  for (const wallet of wallets) {
    if (wallet.is_primary) {
      await store.update("wallet_connections", wallet.id, { is_primary: false, updated_at: now });
    }
  }
  const existing = wallets.find((row) => row.address === address && row.network === network);
  const did = buildWalletDid(network, address);
  const fields = {
    network,
    did,
    chain: "ckb" as const,
    sign_type: signType,
    proof_identity: identity,
    proof_signature: signature,
    message_hash: sha256Hex(challenge.message),
    proof_type: "ckb-signature" as const,
    is_primary: true,
    verified_at: now,
    updated_at: now,
  };
  if (existing) {
    const updated = await store.update("wallet_connections", existing.id, fields);
    return updated ?? { ...existing, ...fields };
  }
  const row: WalletConnectionRow = {
    id: newId(),
    user_id: user.id,
    address,
    ...fields,
    created_at: now,
  };
  await store.insert("wallet_connections", row);
  return row;
}

export async function listUserWallets(store: DataStore, userId: string): Promise<WalletConnectionRow[]> {
  return (await store.all("wallet_connections"))
    .filter((row) => row.user_id === userId)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || b.created_at.localeCompare(a.created_at));
}

export async function unlinkWallet(store: DataStore, user: SessionUser, walletId: string): Promise<void> {
  const wallet = await store.get("wallet_connections", walletId);
  if (!wallet) throw new ServiceError("Wallet not found.");
  if (wallet.user_id !== user.id) throw new ServiceError("You can only unlink your own wallet.");
  await store.remove("wallet_connections", walletId);
  const remaining = await listUserWallets(store, user.id);
  if (wallet.is_primary && remaining.length > 0) {
    await store.update("wallet_connections", remaining[0].id, {
      is_primary: true,
      updated_at: new Date().toISOString(),
    });
  }
}
