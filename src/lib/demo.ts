/**
 * Public demo credentials for the local development driver. These only exist
 * in the seeded local database (and the optional Supabase seed script). They
 * are never shown or accepted on a production deployment.
 */
export const DEMO_PASSWORD = "LensMarket#2026";

export interface DemoAccount {
  email: string;
  role: "admin" | "photographer" | "camera_shop";
  label: string;
  name: string;
}

export interface DemoLoginConfig {
  password: string;
  accounts: DemoAccount[];
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: "admin@lensmarket.co.ke", role: "admin", label: "Administrator", name: "Njeri Kamau" },
  {
    email: "brian@example.com",
    role: "photographer",
    label: "Verified photographer",
    name: "Brian Ochieng",
  },
  {
    email: "amina@example.com",
    role: "photographer",
    label: "Verified photographer",
    name: "Amina Hassan",
  },
  {
    email: "kevin@example.com",
    role: "photographer",
    label: "Photographer (unverified)",
    name: "Kevin Mutua",
  },
  {
    email: "faith@example.com",
    role: "photographer",
    label: "Buyer account",
    name: "Faith Wanjiku",
  },
  {
    email: "sales@nairobioptics.co.ke",
    role: "camera_shop",
    label: "Verified camera shop",
    name: "Nairobi Optics",
  },
  {
    email: "orders@coastcamera.co.ke",
    role: "camera_shop",
    label: "Verified camera shop",
    name: "Coast Camera Centre",
  },
  {
    email: "hello@riftvalleygear.co.ke",
    role: "camera_shop",
    label: "Verified camera shop",
    name: "Rift Valley Gear House",
  },
  {
    email: "info@kisumushutters.co.ke",
    role: "camera_shop",
    label: "Verified camera shop",
    name: "Kisumu Shutter Supply",
  },
  {
    email: "shop@lensloft.co.ke",
    role: "camera_shop",
    label: "Camera shop awaiting approval",
    name: "The Lens Loft",
  },
];

/** True when an email belongs to one of the seeded demo accounts. */
export function isDemoAccountEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return DEMO_ACCOUNTS.some((account) => account.email.toLowerCase() === normalized);
}

/** Demo login helper data. Only pass this to the login form when demo mode is allowed. */
export function getDemoLoginConfig(): DemoLoginConfig {
  return { password: DEMO_PASSWORD, accounts: DEMO_ACCOUNTS };
}
