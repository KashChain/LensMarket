"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { getCkbNetwork } from "@/lib/backend";
import { enforceRateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  createWalletChallenge,
  linkWalletWithSignature,
  unlinkWallet,
} from "@/lib/services/wallet";
import { withStore } from "@/lib/store";
import type { ActionState } from "@/lib/types";
import { failureState, formString } from "@/lib/action-utils";

export interface WalletChallengeResponse {
  ok: boolean;
  error?: string;
  challenge?: {
    id: string;
    message: string;
    expiresAt: string;
    network: "testnet" | "mainnet";
  };
}

async function requestDomain(): Promise<string> {
  try {
    const store = await headers();
    return store.get("host") ?? "localhost:3000";
  } catch {
    return "localhost:3000";
  }
}

export async function createWalletChallengeAction(address?: string): Promise<WalletChallengeResponse> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in first." };
  const limit = await enforceRateLimit("wallet-challenge", 20, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };
  try {
    const domain = await requestDomain();
    const challenge = await withStore((store) =>
      createWalletChallenge(store, user, domain, typeof address === "string" ? address.slice(0, 200) : undefined),
    );
    return {
      ok: true,
      challenge: {
        id: challenge.id,
        message: challenge.message,
        expiresAt: challenge.expires_at,
        network: getCkbNetwork(),
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not create a wallet challenge." };
  }
}

export async function verifyWalletLinkAction(input: {
  challengeId: string;
  address: string;
  signature: string;
  identity: string;
  signType: string;
}): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in first." };
  const limit = await enforceRateLimit("wallet-verify", 20, 10 * 60 * 1000, user.id);
  if (!limit.allowed) return { ok: false, error: rateLimitMessage(limit) };
  try {
    const wallet = await withStore((store) =>
      linkWalletWithSignature(store, user, {
        challengeId: String(input.challengeId ?? ""),
        address: String(input.address ?? ""),
        signature: String(input.signature ?? ""),
        identity: String(input.identity ?? ""),
        signType: String(input.signType ?? ""),
      }),
    );
    revalidatePath("/dashboard");
    revalidatePath("/seller");
    return {
      ok: true,
      message: `Wallet linked as ${wallet.did}. Your signature was verified with CCC — no private key was shared.`,
    };
  } catch (error) {
    return failureState(error, "The wallet could not be linked. Please try again.");
  }
}

export async function unlinkWalletAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Please sign in first." };
  try {
    await withStore((store) => unlinkWallet(store, user, formString(formData, "walletId")));
    revalidatePath("/dashboard");
    revalidatePath("/seller");
    return { ok: true, message: "Wallet unlinked." };
  } catch (error) {
    return failureState(error, "The wallet could not be unlinked. Please try again.");
  }
}
