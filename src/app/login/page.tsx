import type { Metadata } from "next";
import { LoginForm } from "@/components/auth-forms";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  return (
    <div className="container-page grid min-h-[70vh] place-items-center py-12">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <p className="eyebrow mb-2 text-brand-strong">Welcome back</p>
        <h1 className="font-display text-3xl font-extrabold text-ink">Sign in to LensMarket</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink/60">
          Buy gear, manage listings and track verified transactions.
        </p>
        <div className="mt-6">
          <LoginForm next={params.next} showDemo />
        </div>
      </div>
    </div>
  );
}
