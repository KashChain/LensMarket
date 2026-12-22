import type { Metadata } from "next";
import { MapPin } from "lucide-react";
import { ContactForm } from "@/components/contact-form";

export const metadata: Metadata = { title: "Contact LensMarket" };

export default function ContactPage() {
  return (
    <div className="container-page py-10 sm:py-16">
      <div className="mx-auto max-w-2xl">
        <p className="eyebrow mb-2 text-brand-strong">Support</p>
        <h1 className="font-display text-4xl font-extrabold text-ink">Contact LensMarket</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink/60">For shop verification, reports, orders or account support, send a message to the marketplace team.</p>
        <ContactForm />
        <p className="mt-5 flex items-center gap-2 text-xs text-ink/50"><MapPin width={14} /> Nairobi, Kenya</p>
      </div>
    </div>
  );
}
