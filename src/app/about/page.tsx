import type { Metadata } from "next";
import { ShieldCheck, Smartphone, Wallet } from "lucide-react";

export const metadata: Metadata = { title: "How LensMarket works" };

export default function AboutPage() {
  return (
    <div className="container-page py-10 sm:py-16">
      <div className="mx-auto max-w-4xl">
        <p className="eyebrow mb-2 text-brand-strong">A marketplace built for photographers</p>
        <h1 className="font-display text-4xl font-extrabold text-ink">Buy and sell photography gear with a verifiable record.</h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-ink/60">LensMarket connects Kenyan photographers and camera shops while keeping payment and identity records clear.</p>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <div className="card p-6"><Smartphone width={22} className="text-brand-strong" /><h2 className="mt-4 font-display text-lg font-bold">M-Pesa</h2><p className="mt-2 text-sm leading-relaxed text-ink/60">Ordinary users can pay through Safaricom Daraja STK Push. Production callbacks are verified by the backend.</p></div>
          <div className="card p-6"><Wallet width={22} className="text-brand-strong" /><h2 className="mt-4 font-display text-lg font-bold">CKB payments</h2><p className="mt-2 text-sm leading-relaxed text-ink/60">Web3 users can pay on CKB testnet or mainnet. Broadcast transactions are checked before confirmation.</p></div>
          <div className="card p-6"><ShieldCheck width={22} className="text-brand-strong" /><h2 className="mt-4 font-display text-lg font-bold">Trust records</h2><p className="mt-2 text-sm leading-relaxed text-ink/60">Equipment, receipts and ownership references can be anchored as cryptographic CKB records.</p></div>
        </div>
      </div>
    </div>
  );
}
