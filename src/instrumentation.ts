/**
 * Next.js startup hook. Validates production configuration once per server
 * process and fails closed if required variables are missing or unsafe.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertValidRuntimeEnv } = await import("./lib/env");
    assertValidRuntimeEnv();
  }
}
