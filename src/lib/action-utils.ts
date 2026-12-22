import { ZodError, type ZodTypeAny, type z } from "zod";
import { ServiceError } from "./services/users";
import type { ActionState } from "./types";
import { fieldErrorsFromZod, firstZodMessage } from "./validation";

export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function formStrings(formData: FormData, key: string): string[] {
  return formData
    .getAll(key)
    .filter((value): value is string => typeof value === "string");
}

export function formFiles(formData: FormData, key: string): File[] {
  return formData.getAll(key).filter((value): value is File => value instanceof File && value.size > 0);
}

export function parseWithSchema<Schema extends ZodTypeAny>(
  schema: Schema,
  input: unknown,
): { ok: true; data: z.infer<Schema> } | { ok: false; state: ActionState } {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  return {
    ok: false,
    state: {
      ok: false,
      error: firstZodMessage(parsed.error),
      fieldErrors: fieldErrorsFromZod(parsed.error),
    },
  };
}

export function zodFailure(error: ZodError): ActionState {
  return {
    ok: false,
    error: firstZodMessage(error),
    fieldErrors: fieldErrorsFromZod(error),
  };
}

/**
 * Converts thrown errors into a safe ActionState without leaking internals.
 * Business-rule ServiceErrors are shown to the user; unexpected errors are
 * logged on the server with the given context and replaced by a safe message.
 */
export function failureState(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
  context?: string,
): ActionState {
  if (error instanceof ServiceError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: error.field ? { [error.field]: [error.message] } : undefined,
    };
  }
  if (error instanceof ZodError) return zodFailure(error);
  const label = context ? `[LensMarket] ${context} failed:` : "[LensMarket] Action failed:";
  console.error(label, error);
  return { ok: false, error: fallback };
}

/** Only allow same-origin relative redirect paths. */
export function safeNextPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw) return fallback;
  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}

export function limited(retryAfterSeconds: number): ActionState {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return {
    ok: false,
    error: `Too many attempts. Please wait about ${minutes || 1} minute${minutes > 1 ? "s" : ""} and try again.`,
  };
}
