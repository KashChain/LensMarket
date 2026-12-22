import type { Metadata } from "next";
import { RegisterPhotographerForm, RegisterShopForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Create an account",
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const params = await searchParams;
  const showShop = params.role === "shop";

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow mb-2 text-brand-strong">Join the marketplace</p>
        <h1 className="font-display text-3xl font-extrabold text-ink sm:text-4xl">Create your LensMarket account</h1>
        <div className="mt-6 grid grid-cols-2 gap-2 rounded-2xl border border-line bg-white p-1.5">
          <a
            href="/register?role=photographer"
            className={`rounded-xl px-4 py-3 text-center text-sm font-bold ${showShop ? "text-ink/60 hover:bg-paper" : "bg-ink text-white"}`}
          >
            Photographer
          </a>
          <a
            href="/register?role=shop"
            className={`rounded-xl px-4 py-3 text-center text-sm font-bold ${showShop ? "bg-ink text-white" : "text-ink/60 hover:bg-paper"}`}
          >
            Camera shop
          </a>
        </div>
        <div className="card mt-4 p-5 sm:p-7">
          {showShop ? <RegisterShopForm /> : <RegisterPhotographerForm />}
        </div>
      </div>
    </div>
  );
}
