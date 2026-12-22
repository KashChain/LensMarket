"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Upload } from "lucide-react";
import {
  loginAction,
  registerPhotographerAction,
  registerShopAction,
} from "@/app/actions/auth";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccount } from "@/lib/demo";
import { KENYAN_LOCATIONS } from "@/lib/constants";
import { Field, FormAlert, SubmitButton } from "./form-controls";

function useRedirectOnSuccess(redirectTo: string | undefined) {
  const router = useRouter();
  useEffect(() => {
    if (!redirectTo) return;
    router.push(redirectTo);
    router.refresh();
  }, [redirectTo, router]);
}

export function LoginForm({ next, showDemo = false }: { next?: string; showDemo?: boolean }) {
  const [state, formAction, pending] = useActionState(loginAction, null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useRedirectOnSuccess(state?.ok ? state.redirectTo : undefined);
  const errors = state?.fieldErrors ?? {};

  function fillDemo(account: DemoAccount) {
    setEmail(account.email);
    setPassword(DEMO_PASSWORD);
  }

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={next ?? ""} />
        <FormAlert state={state} />
        <Field label="Email address" htmlFor="login-email" error={errors.email} required>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="field"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Password" htmlFor="login-password" error={errors.password} required>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="field"
            placeholder="Your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <SubmitButton pending={pending} className="w-full" pendingText="Signing in…">
          Sign in
        </SubmitButton>
        <p className="text-center text-sm text-ink/60">
          New to LensMarket? <Link href="/register" className="font-semibold text-ink underline decoration-brand decoration-2 underline-offset-2">Create an account</Link>
        </p>
      </form>

      {showDemo ? (
        <div className="rounded-2xl border border-dashed border-brand-strong/40 bg-brand-soft/50 p-4">
          <div className="mb-3 flex items-center gap-2">
            <KeyRound width={16} height={16} className="text-brand-strong" />
            <h2 className="font-display text-sm font-bold text-ink">Demo accounts (local development)</h2>
          </div>
          <p className="mb-3 text-xs leading-relaxed text-ink/60">
            These accounts exist only in the seeded demo database. Password for all:{" "}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-ink">{DEMO_PASSWORD}</code>. Click
            one to fill the form.
          </p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => fillDemo(account)}
                className="rounded-xl border border-line bg-white px-3 py-2 text-left transition-colors hover:border-brand-strong"
              >
                <span className="block text-xs font-semibold text-ink">{account.label}</span>
                <span className="block truncate font-mono text-[11px] text-ink/55">{account.email}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function RegisterPhotographerForm() {
  const [state, formAction, pending] = useActionState(registerPhotographerAction, null);
  useRedirectOnSuccess(state?.ok ? state.redirectTo : undefined);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <FormAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="reg-full-name" error={errors.full_name} required>
          <input id="reg-full-name" name="full_name" className="field" autoComplete="name" required placeholder="e.g. Faith Wanjiku" />
        </Field>
        <Field label="Display name (public)" htmlFor="reg-display-name" error={errors.display_name} required>
          <input id="reg-display-name" name="display_name" className="field" required placeholder="e.g. Faith W. Photography" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email address" htmlFor="reg-email" error={errors.email} required>
          <input id="reg-email" name="email" type="email" className="field" autoComplete="email" required placeholder="you@example.com" />
        </Field>
        <Field label="Phone number" htmlFor="reg-phone" error={errors.phone} required hint="Used for order updates. Format 07XX XXX XXX or +2547XXXXXXXX.">
          <input id="reg-phone" name="phone" type="tel" className="field" autoComplete="tel" required placeholder="0712 345 678" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Location" htmlFor="reg-location" error={errors.location} required>
          <select id="reg-location" name="location" className="field" required defaultValue="">
            <option value="" disabled>Choose your town</option>
            {KENYAN_LOCATIONS.map((location) => (
              <option key={location} value={location}>{location}</option>
            ))}
          </select>
        </Field>
        <Field label="Password" htmlFor="reg-password" error={errors.password} required hint="At least 8 characters with a letter and a number.">
          <input id="reg-password" name="password" type="password" className="field" autoComplete="new-password" required placeholder="Create a strong password" />
        </Field>
      </div>
      <Field label="Short bio (optional)" htmlFor="reg-bio" error={errors.bio} hint="Tell buyers what you shoot and what gear you sell. Max 600 characters.">
        <textarea id="reg-bio" name="bio" rows={3} className="field" placeholder="Portrait and event photographer based in Nairobi…" />
      </Field>
      <SubmitButton pending={pending} className="w-full" pendingText="Creating account…">
        Create photographer account
      </SubmitButton>
      <p className="text-center text-xs text-ink/50">
        By joining you agree to deal honestly, describe gear accurately and never share another person&apos;s private data.
      </p>
    </form>
  );
}

export function RegisterShopForm() {
  const [state, formAction, pending] = useActionState(registerShopAction, null);
  useRedirectOnSuccess(state?.ok ? state.redirectTo : undefined);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <FormAlert state={state} />
      <div>
        <h3 className="mb-3 font-display text-base font-bold text-ink">Owner / contact person</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Contact full name" htmlFor="shop-full-name" error={errors.full_name} required>
            <input id="shop-full-name" name="full_name" className="field" autoComplete="name" required placeholder="e.g. Grace Mwangi" />
          </Field>
          <Field label="Email address" htmlFor="shop-email" error={errors.email} required>
            <input id="shop-email" name="email" type="email" className="field" autoComplete="email" required placeholder="sales@yourshop.co.ke" />
          </Field>
          <Field label="Phone number" htmlFor="shop-phone" error={errors.phone} required>
            <input id="shop-phone" name="phone" type="tel" className="field" autoComplete="tel" required placeholder="0712 345 678" />
          </Field>
          <Field label="Password" htmlFor="shop-password" error={errors.password} required hint="At least 8 characters with a letter and a number.">
            <input id="shop-password" name="password" type="password" className="field" autoComplete="new-password" required placeholder="Create a strong password" />
          </Field>
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-display text-base font-bold text-ink">Business details</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Registered business name" htmlFor="shop-business-name" error={errors.business_name} required>
            <input id="shop-business-name" name="business_name" className="field" required placeholder="e.g. Nairobi Optics Ltd" />
          </Field>
          <Field label="Location" htmlFor="shop-location" error={errors.location} required>
            <select id="shop-location" name="location" className="field" required defaultValue="">
              <option value="" disabled>Choose your town</option>
              {KENYAN_LOCATIONS.map((location) => (
                <option key={location} value={location}>{location}</option>
              ))}
            </select>
          </Field>
          <Field label="Physical shop address" htmlFor="shop-address" error={errors.physical_address} required className="sm:col-span-2">
            <input id="shop-address" name="physical_address" className="field" required placeholder="e.g. Bazaar Plaza, 2nd Floor, Shop B12, Moi Avenue, Nairobi" />
          </Field>
          <Field label="Business registration number" htmlFor="shop-reg" error={errors.registration_number} required hint="e.g. CPR/2023/123456 or PVT-XXXXXXX.">
            <input id="shop-reg" name="registration_number" className="field" required placeholder="CPR/2023/123456" />
          </Field>
          <Field label="KRA PIN" htmlFor="shop-kra" error={errors.kra_pin} required hint="Format: P or A followed by 9 digits and a letter, e.g. P051234567X.">
            <input id="shop-kra" name="kra_pin" className="field uppercase" required placeholder="P051234567X" />
          </Field>
          <Field label="About your shop" htmlFor="shop-description" error={errors.description} required className="sm:col-span-2" hint="At least 30 characters. Mention brands you stock, warranty and whether you buy used gear.">
            <textarea id="shop-description" name="description" rows={4} className="field" required placeholder="We are a family-run camera shop in Nairobi selling new and used Canon, Nikon and Sony gear…" />
          </Field>
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-display text-base font-bold text-ink">Verification documents</h3>
        <div className="rounded-2xl border border-dashed border-line bg-white p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Document type" htmlFor="shop-doc-type">
              <select id="shop-doc-type" name="document_type" className="field" defaultValue="Business registration certificate">
                <option>Business registration certificate</option>
                <option>KRA PIN certificate</option>
                <option>Business permit / licence</option>
                <option>Other supporting document</option>
              </select>
            </Field>
            <Field label="Upload documents" htmlFor="shop-documents" error={errors.documents} required hint="PDF, JPG or PNG, up to 10MB each. Upload 1–4 files — at least one is required.">
              <input
                id="shop-documents"
                name="documents"
                type="file"
                multiple
                required
                accept="application/pdf,image/jpeg,image/png"
                className="block w-full cursor-pointer rounded-xl border border-line bg-paper/50 px-3 py-2 text-sm text-ink/70 file:mr-3 file:rounded-lg file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
            </Field>
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink/55">
            <Upload width={14} height={14} className="mt-0.5 shrink-0" />
            Documents are stored privately. Only you and LensMarket administrators can view them. Your shop stays
            unverified (and hidden from buyers) until an administrator approves it.
          </p>
        </div>
      </div>

      <SubmitButton pending={pending} className="w-full" pendingText="Submitting application…">
        Create shop account &amp; submit for verification
      </SubmitButton>
    </form>
  );
}
