"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCcc, useSigner } from "@ckb-ccc/connector-react";
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  Link2,
  Loader2,
  PlugZap,
  ShieldCheck,
  Trash2,
  Unplug,
  Wallet,
} from "lucide-react";
import {
  createWalletChallengeAction,
  unlinkWalletAction,
  verifyWalletLinkAction,
} from "@/app/actions/wallet";
import { formatDate, shortAddress } from "@/lib/utils";
import type { CkbNetwork, WalletConnectionRow } from "@/lib/types";

function UnlinkWalletButton({ walletId }: { walletId: string }) {
  const [state, formAction, pending] = useActionState(unlinkWalletAction, null);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);
  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="walletId" value={walletId} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-semibold text-ink/55 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
      >
        {pending ? <Loader2 width={12} height={12} className="animate-spin" /> : <Trash2 width={12} height={12} />}
        Unlink
      </button>
      {state && !state.ok && state.error ? (
        <span className="text-[10px] text-red-700">{state.error}</span>
      ) : null}
    </form>
  );
}

export function WalletPanel({
  wallets,
  network,
}: {
  wallets: WalletConnectionRow[];
  network: CkbNetwork;
}) {
  const router = useRouter();
  const { open, disconnect, signerInfo } = useCcc();
  const signer = useSigner();
  const [address, setAddress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!signer) {
      setAddress(null);
      return;
    }
    signer
      .getRecommendedAddress()
      .then((value) => {
        if (!cancelled) setAddress(value);
      })
      .catch(() => {
        if (!cancelled) setAddress(null);
      });
    return () => {
      cancelled = true;
    };
  }, [signer]);

  const expectedPrefix = network === "mainnet" ? "ckb1" : "ckt1";
  const wrongNetwork = Boolean(address && !address.startsWith(expectedPrefix));

  async function linkWallet() {
    if (!signer || !address) {
      open();
      return;
    }
    setError(null);
    setMessage(null);
    if (wrongNetwork) {
      setError(`Switch your wallet to CKB ${network} and reconnect before linking.`);
      return;
    }
    setBusy(true);
    try {
      const challenge = await createWalletChallengeAction(address);
      if (!challenge.ok || !challenge.challenge) {
        setError(challenge.error ?? "Could not create a wallet challenge.");
        return;
      }
      const signature = await signer.signMessage(challenge.challenge.message);
      const result = await verifyWalletLinkAction({
        challengeId: challenge.challenge.id,
        address,
        signature: signature.signature,
        identity: signature.identity,
        signType: String(signature.signType),
      });
      if (!result.ok) {
        setError(result.error ?? "The wallet signature could not be verified.");
        return;
      }
      setMessage(result.message ?? "Wallet linked.");
      router.refresh();
    } catch (cause) {
      setError(
        `The wallet could not sign the linking message: ${cause instanceof Error ? cause.message : "unknown error"}`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Fingerprint width={18} className="text-brand-strong" />
          <h2 className="font-display text-xl font-bold text-ink">CKB wallets</h2>
        </div>
        <span className="rounded-full border border-line bg-paper-warm/60 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-ink/60">
          CKB {network}
        </span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink/60">
        Link a CKB wallet to receive payouts and build your on-chain seller identity. Linking asks your wallet to sign
        a one-time message; LensMarket verifies the signature with CCC and never sees your private key or seed phrase.
      </p>

      {wallets.length > 0 ? (
        <ul className="mt-4 space-y-2.5">
          {wallets.map((wallet) => (
            <li key={wallet.id} className="rounded-xl border border-line bg-white p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Wallet width={14} className="text-brand-strong" />
                    <span className="break-all font-mono text-xs font-semibold text-ink" title={wallet.address}>
                      {shortAddress(wallet.address, 14)}
                    </span>
                    {wallet.is_primary ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Primary
                      </span>
                    ) : null}
                    <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold capitalize text-ink/55">
                      {wallet.network}
                    </span>
                    {wallet.proof_type === "ckb-signature" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        <ShieldCheck width={10} /> Signature verified
                      </span>
                    ) : wallet.proof_type === "seed-demo" ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        Demo seed wallet
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 break-all font-mono text-[10px] text-ink/45">{wallet.address}</p>
                  <p className="mt-1 text-[11px] text-ink/45">
                    {wallet.did} · linked {formatDate(wallet.created_at)}
                  </p>
                </div>
                <UnlinkWalletButton walletId={wallet.id} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 rounded-xl bg-paper-warm/60 px-3.5 py-3 text-xs text-ink/55">
          No CKB wallet linked yet. Camera sellers need a linked wallet on CKB {network} before buyers can pay in CKB.
        </p>
      )}

      <div className="mt-4 rounded-xl border border-line p-3.5">
        {signer ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <PlugZap width={14} className="text-emerald-600" />
              <span className="font-semibold text-ink">
                {signerInfo?.name ?? "CKB wallet"} connected
              </span>
              {address ? (
                <span className="break-all font-mono text-[11px] text-ink/50" title={address}>
                  {shortAddress(address, 12)}
                </span>
              ) : (
                <Loader2 width={13} height={13} className="animate-spin text-ink/40" />
              )}
              {wrongNetwork ? (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                  Wrong network
                </span>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => disconnect()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink/50 hover:text-ink"
            >
              <Unplug width={12} /> Disconnect
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => open()}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-ink text-xs font-bold text-ink hover:bg-paper-warm"
          >
            <PlugZap width={14} /> Connect a CKB wallet
          </button>
        )}

        {signer ? (
          <button
            type="button"
            onClick={linkWallet}
            disabled={busy || !address || wrongNetwork}
            className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-ink text-xs font-bold text-white hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <Loader2 width={14} className="animate-spin" /> : <Link2 width={14} />}
            {busy ? "Waiting for wallet signature…" : "Sign message & link this wallet"}
          </button>
        ) : null}

        {message ? (
          <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 width={14} className="mt-0.5 shrink-0" /> {message}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
            <AlertTriangle width={14} className="mt-0.5 shrink-0" /> {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
