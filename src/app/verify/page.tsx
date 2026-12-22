import type { Metadata } from "next";
import { SearchCheck } from "lucide-react";
import { verifyReceiptByCode } from "@/lib/services/trust";
import { withStore } from "@/lib/store";
import { formatKes } from "@/lib/utils";

export const metadata: Metadata = { title: "Verify a transaction receipt" };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code = "" } = await searchParams;
  const result = code
    ? await withStore((store) => verifyReceiptByCode(store, code))
    : null;

  return (
    <div className="container-page py-10 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-brand"><SearchCheck width={22} /></span>
          <div>
            <p className="eyebrow text-brand-strong">Tamper-evident verification</p>
            <h1 className="font-display text-3xl font-extrabold text-ink">Verify LensMarket receipt</h1>
          </div>
        </div>
        <form action="/verify" method="get" className="card mt-6 flex flex-col gap-3 p-4 sm:flex-row">
          <input name="code" defaultValue={code} placeholder="Receipt number, order number or verification code" className="field flex-1" required />
          <button type="submit" className="rounded-xl bg-ink px-5 py-3 text-sm font-bold text-white">Verify receipt</button>
        </form>

        {result ? (
          result.found ? (
            <div className="card mt-5 overflow-hidden">
              <div className={`p-5 ${result.integrity.matches ? "bg-success-soft" : "bg-danger-soft"}`}>
                <p className="text-sm font-bold text-ink">{result.integrity.matches ? "Receipt integrity verified" : "Receipt integrity mismatch"}</p>
                <p className="mt-1 text-xs text-ink/60">{result.integrity.matches ? "The stored receipt payload recomputes to the same cryptographic hash." : "The receipt payload or stored hash does not match."}</p>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <div><p className="text-xs text-ink/50">Receipt number</p><p className="mt-1 font-mono text-sm font-bold text-ink">{result.receipt?.receipt_number}</p></div>
                <div><p className="text-xs text-ink/50">Order number</p><p className="mt-1 font-mono text-sm font-bold text-ink">{result.order?.order_number}</p></div>
                <div><p className="text-xs text-ink/50">Payment status</p><p className="mt-1 text-sm font-bold text-ink">{result.paymentConfirmed ? "Confirmed" : "Not confirmed"}</p></div>
                <div><p className="text-xs text-ink/50">Amount</p><p className="mt-1 text-sm font-bold text-ink">{formatKes(result.order?.total_kes ?? 0)}</p></div>
                <div className="sm:col-span-2"><p className="text-xs text-ink/50">Receipt hash</p><p className="mt-1 break-all font-mono text-xs text-ink">{result.receipt?.receipt_hash}</p></div>
                <div className="sm:col-span-2"><p className="text-xs text-ink/50">CKB anchor status</p><p className="mt-1 text-sm text-ink/70">{result.chain.note || "No CKB anchor information was recorded."}</p></div>
              </div>
            </div>
          ) : (
            <div className="card mt-5 p-6 text-center">
              <p className="font-display text-lg font-bold text-ink">No matching receipt found</p>
              <p className="mt-1 text-sm text-ink/55">Check the receipt number or verification code and try again.</p>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
