"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionState } from "@/lib/types";

/**
 * Small client helper for calling server actions that return an ActionState.
 * After a successful action it refreshes server components (unless redirected).
 */
export function useServerAction(
  action: (formData: FormData) => Promise<ActionState>,
  options?: { refreshOnSuccess?: boolean; onSuccess?: () => void },
) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState | null>(null);

  function run(formData: FormData) {
    startTransition(async () => {
      try {
        const result = await action(formData);
        setState(result);
        if (result.ok) options?.onSuccess?.();
        if (result.redirectTo) {
          router.push(result.redirectTo);
        } else if (result.ok && options?.refreshOnSuccess !== false) {
          router.refresh();
        }
      } catch {
        setState({
          ok: false,
          error: "The request could not be completed. Check your connection and try again.",
        });
      }
    });
  }

  return { pending, state, setState, run };
}

export function buildFormData(entries: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) formData.set(key, value);
  return formData;
}
