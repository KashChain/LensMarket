import { getAppUrl, getMpesaBaseUrl, hasMpesaEnv } from "./backend";

/**
 * Minimal Safaricom Daraja (M-Pesa) client for STK Push (Lipa na M-Pesa Online).
 *
 * Docs: https://developer.safaricom.co.ke/APIs/MpesaExpressSimulate
 * Required env: MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE,
 * MPESA_PASSKEY, MPESA_CALLBACK_SECRET, MPESA_ENVIRONMENT (sandbox|production).
 */

export class MpesaError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "MpesaError";
    this.code = code;
  }
}

interface DarajaConfig {
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  callbackSecret: string;
}

export function getDarajaConfig(): DarajaConfig {
  if (!hasMpesaEnv()) {
    throw new MpesaError(
      "M-Pesa Daraja is not configured. Set MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, MPESA_SHORTCODE, MPESA_PASSKEY and MPESA_CALLBACK_SECRET.",
    );
  }
  return {
    baseUrl: getMpesaBaseUrl(),
    consumerKey: process.env.MPESA_CONSUMER_KEY!.trim(),
    consumerSecret: process.env.MPESA_CONSUMER_SECRET!.trim(),
    shortcode: process.env.MPESA_SHORTCODE!.trim(),
    passkey: process.env.MPESA_PASSKEY!.trim(),
    callbackSecret: process.env.MPESA_CALLBACK_SECRET!.trim(),
  };
}

export function getMpesaCallbackUrl(): string {
  const secret = process.env.MPESA_CALLBACK_SECRET?.trim();
  if (!secret) throw new MpesaError("MPESA_CALLBACK_SECRET is not configured.");
  return `${getAppUrl()}/api/mpesa/callback?token=${encodeURIComponent(secret)}`;
}

/** EAT timestamp (UTC+3) in the `yyyyMMddHHmmss` format Daraja expects. */
export function darajaTimestamp(date = new Date()): string {
  const eat = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${eat.getUTCFullYear()}${pad(eat.getUTCMonth() + 1)}${pad(eat.getUTCDate())}` +
    `${pad(eat.getUTCHours())}${pad(eat.getUTCMinutes())}${pad(eat.getUTCSeconds())}`
  );
}

export function darajaPassword(shortcode: string, passkey: string, timestamp: string): string {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`, "utf8").toString("base64");
}

let tokenCache: { token: string; expiresAt: number; cacheKey: string } | null = null;

export async function getDarajaAccessToken(): Promise<string> {
  const config = getDarajaConfig();
  const cacheKey = `${config.baseUrl}:${config.consumerKey}`;
  if (tokenCache && tokenCache.cacheKey === cacheKey && tokenCache.expiresAt > Date.now() + 30_000) {
    return tokenCache.token;
  }
  const basic = Buffer.from(`${config.consumerKey}:${config.consumerSecret}`, "utf8").toString("base64");
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
      method: "GET",
      headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
      cache: "no-store",
    });
  } catch (error) {
    throw new MpesaError(`Could not reach Safaricom Daraja: ${(error as Error).message}`);
  }
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // non-JSON response
  }
  if (!response.ok || typeof payload.access_token !== "string") {
    const message =
      (payload.errorMessage as string) ??
      (payload.error_description as string) ??
      `Daraja OAuth failed with HTTP ${response.status}.`;
    throw new MpesaError(message, (payload.errorCode as string) ?? undefined);
  }
  const expiresIn = Number(payload.expires_in ?? 3599);
  tokenCache = {
    token: payload.access_token,
    expiresAt: Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3599) * 1000,
    cacheKey,
  };
  return payload.access_token;
}

/** Test helper: clears the cached OAuth token. */
export function clearDarajaTokenCache(): void {
  tokenCache = null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function toResultCode(value: unknown): number | null {
  const parsed = toNumber(value);
  return parsed === null ? null : Math.trunc(parsed);
}

export interface StkPushResult {
  merchantRequestId: string;
  checkoutRequestId: string;
  customerMessage: string;
  responseCode: string;
  responseDescription: string;
}

export async function initiateStkPush(input: {
  phone: string;
  amountKes: number;
  accountReference: string;
  description: string;
}): Promise<StkPushResult> {
  const config = getDarajaConfig();
  const token = await getDarajaAccessToken();
  const timestamp = darajaTimestamp();
  const password = darajaPassword(config.shortcode, config.passkey, timestamp);
  const body = {
    BusinessShortCode: config.shortcode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: "CustomerPayBillOnline",
    Amount: Math.round(input.amountKes),
    PartyA: input.phone,
    PartyB: config.shortcode,
    PhoneNumber: input.phone,
    CallBackURL: getMpesaCallbackUrl(),
    AccountReference: input.accountReference.slice(0, 12),
    TransactionDesc: input.description.slice(0, 60),
  };

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch (error) {
    throw new MpesaError(`Could not reach Safaricom Daraja: ${(error as Error).message}`);
  }
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // handled below
  }
  const responseCode = String(payload.ResponseCode ?? "");
  if (!response.ok || responseCode !== "0") {
    const message =
      (payload.errorMessage as string) ??
      (payload.ResponseDescription as string) ??
      `STK Push failed with HTTP ${response.status}.`;
    throw new MpesaError(message, String(payload.errorCode ?? payload.ResponseCode ?? response.status));
  }
  const checkoutRequestId = String(payload.CheckoutRequestID ?? "");
  const merchantRequestId = String(payload.MerchantRequestID ?? "");
  if (!checkoutRequestId) {
    throw new MpesaError("Daraja accepted the request but returned no CheckoutRequestID.");
  }
  return {
    merchantRequestId,
    checkoutRequestId,
    customerMessage: String(payload.CustomerMessage ?? "Enter your M-Pesa PIN on your phone to complete payment."),
    responseCode,
    responseDescription: String(payload.ResponseDescription ?? "Success. Request accepted for processing."),
  };
}

export interface StkQueryResult {
  resultCode: number | null;
  resultDesc: string;
  /** True while Safaricom says the request is still being processed. */
  pending: boolean;
}

export async function queryStkStatus(checkoutRequestId: string): Promise<StkQueryResult> {
  const config = getDarajaConfig();
  const token = await getDarajaAccessToken();
  const timestamp = darajaTimestamp();
  const password = darajaPassword(config.shortcode, config.passkey, timestamp);

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      cache: "no-store",
    });
  } catch (error) {
    throw new MpesaError(`Could not reach Safaricom Daraja: ${(error as Error).message}`);
  }
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // handled below
  }

  // Daraja returns ResultCode/ResultDesc when the request exists, and
  // errorCode/errorMessage for failures such as "still processing".
  const resultCode = toResultCode(payload.ResultCode);
  if (resultCode !== null) {
    return {
      resultCode,
      resultDesc: String(payload.ResultDesc ?? ""),
      pending: false,
    };
  }
  const errorCode = String(payload.errorCode ?? "");
  const errorMessage = String(payload.errorMessage ?? "");
  if (!response.ok || errorCode) {
    // DS-5038 / "still under processing" style responses mean "not done yet".
    if (/still|processing|being processed|timeout/i.test(errorMessage) || errorCode === "500.001.1001") {
      return { resultCode: null, resultDesc: errorMessage || "Request is still being processed.", pending: true };
    }
    throw new MpesaError(errorMessage || `STK query failed with HTTP ${response.status}.`, errorCode || undefined);
  }
  // A 200 without ResultCode: treat as still pending.
  return {
    resultCode: null,
    resultDesc: String(payload.ResponseDescription ?? "Awaiting confirmation from M-Pesa."),
    pending: true,
  };
}
