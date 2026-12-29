import Link from "next/link";
import { Aperture, FlaskConical } from "lucide-react";

export interface FooterModeProps {
  backend: "local" | "supabase";
  mpesaMode: "daraja" | "simulation" | "unavailable";
  ckbNetwork: "testnet" | "mainnet";
  anchorMode: "live" | "simulated" | "off";
  paymentSimulation: boolean;
  isLocalDemoData: boolean;
}

export function Footer({ mode }: { mode: FooterModeProps }) {
  const devNotes: string[] = [];
  if (mode.isLocalDemoData) devNotes.push("Local demo data store (JSON) — not production durable");
  if (mode.mpesaMode === "simulation") devNotes.push("M-Pesa payments simulated");
  if (mode.paymentSimulation) devNotes.push("Payment simulation enabled");
  if (mode.anchorMode === "simulated") devNotes.push("CKB anchors simulated (not broadcast)");
  if (mode.anchorMode === "off") devNotes.push("CKB anchoring off");
  if (mode.mpesaMode === "unavailable") devNotes.push("M-Pesa unavailable (Daraja not configured)");

  return (
    <footer className="mt-auto border-t border-line-dark bg-ink text-white">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-ink">
              <Aperture width={20} height={20} strokeWidth={2.2} />
            </span>
            <span className="font-display text-xl font-extrabold tracking-tight">
              Lens<span className="text-brand">Market</span>
            </span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/60">
            Kenya&apos;s marketplace for new and pre-owned photography equipment. Buy from verified camera shops and
            photographers, with tamper-evident receipts you can verify anytime.
          </p>
          <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-white/35">
            Built for Kenyan photographers · KES · M-Pesa · CKB
          </p>
        </div>

        <div>
          <h3 className="eyebrow mb-3 text-brand">Marketplace</h3>
          <ul className="space-y-2 text-sm text-white/65">
            <li><Link href="/marketplace" className="hover:text-white">Browse all gear</Link></li>
            <li><Link href="/marketplace?condition=brand_new" className="hover:text-white">Brand new</Link></li>
            <li><Link href="/marketplace?condition=like_new" className="hover:text-white">Like new</Link></li>
            <li><Link href="/register?role=shop" className="hover:text-white">Register a camera shop</Link></li>
            <li><Link href="/register?role=photographer" className="hover:text-white">Sell as a photographer</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="eyebrow mb-3 text-brand">Trust &amp; support</h3>
          <ul className="space-y-2 text-sm text-white/65">
            <li><Link href="/verify" className="hover:text-white">Verify a receipt</Link></li>
            <li><Link href="/about" className="hover:text-white">How LensMarket works</Link></li>
            <li><Link href="/about#trust" className="hover:text-white">CKB trust layer</Link></li>
            <li><Link href="/contact" className="hover:text-white">Contact support</Link></li>
            <li><Link href="/contact" className="hover:text-white">Report a problem</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="eyebrow mb-3 text-brand">Account</h3>
          <ul className="space-y-2 text-sm text-white/65">
            <li><Link href="/login" className="hover:text-white">Sign in</Link></li>
            <li><Link href="/register" className="hover:text-white">Create an account</Link></li>
            <li><Link href="/dashboard" className="hover:text-white">Dashboard</Link></li>
            <li><Link href="/cart" className="hover:text-white">Cart &amp; checkout</Link></li>
            <li><Link href="/dashboard" className="hover:text-white">Your orders</Link></li>
          </ul>
        </div>
      </div>

      {devNotes.length > 0 ? (
        <div className="border-t border-white/10 bg-white/[0.03]">
          <div className="container-page flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2 text-xs leading-relaxed text-amber-200/90">
              <FlaskConical width={15} height={15} className="mt-0.5 shrink-0" />
              <span>
                <strong className="font-semibold">Development / simulation notice:</strong> {devNotes.join(" · ")}. Demo
                orders and receipts are permanently labelled as demo or simulated and are never presented as real money
                or real on-chain transactions.
              </span>
            </p>
            <p className="shrink-0 font-mono text-[11px] uppercase tracking-wider text-white/40">
              CKB {mode.ckbNetwork} · {mode.backend}
            </p>
          </div>
        </div>
      ) : null}

      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} LensMarket. Demo project — see the README for production setup.</p>
          <p>Never share your M-Pesa PIN, CKB private key or seed phrase with anyone.</p>
        </div>
      </div>
    </footer>
  );
}
