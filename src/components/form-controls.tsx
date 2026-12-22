"use client";

import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { ActionState } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  error?: string | string[] | null;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const message = Array.isArray(error) ? error[0] : error;
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="label">
        {label} {required ? <span className="text-red-600">*</span> : null}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs leading-relaxed text-ink/50">{hint}</p> : null}
      {message ? (
        <p id={`${htmlFor}-error`} className="mt-1 flex items-center gap-1 text-xs font-medium text-red-700" role="alert">
          <AlertCircle width={13} height={13} /> {message}
        </p>
      ) : null}
    </div>
  );
}

export function FormAlert({ state, className }: { state: ActionState | null; className?: string }) {
  if (!state) return null;
  const formErrors = state.fieldErrors?._form;
  const message = state.ok ? state.message : (state.error ?? formErrors?.[0]);
  if (!message) return null;
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={cn(
        "flex items-start gap-2 rounded-xl border px-4 py-3 text-sm leading-relaxed",
        state.ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-900",
        className,
      )}
    >
      {state.ok ? (
        <CheckCircle2 width={17} height={17} className="mt-0.5 shrink-0" />
      ) : (
        <AlertCircle width={17} height={17} className="mt-0.5 shrink-0" />
      )}
      <span>{message}</span>
    </div>
  );
}

export function SubmitButton({
  pending,
  children,
  className,
  pendingText,
  disabled,
}: {
  pending: boolean;
  children: ReactNode;
  className?: string;
  pendingText?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
    >
      {pending ? <Loader2 width={16} height={16} className="animate-spin" /> : null}
      {pending ? (pendingText ?? "Working…") : children}
    </button>
  );
}

export function ButtonSpinner() {
  return <Loader2 width={15} height={15} className="animate-spin" />;
}
