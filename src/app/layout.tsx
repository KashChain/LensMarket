import type { Metadata } from "next";
import { Archivo, IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import { getSessionUser } from "@/lib/auth";
import { getRuntimeModeSummary } from "@/lib/backend";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/constants";
import { countUnreadNotifications } from "@/lib/services/misc";
import { withStore } from "@/lib/store";
import type { SessionUser } from "@/lib/types";
import { Footer, type FooterModeProps } from "@/components/footer";
import { Header } from "@/components/header";
import { AppProviders } from "@/components/providers";

export const dynamic = "force-dynamic";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${SITE_NAME} — ${SITE_TAGLINE}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  icons: { icon: "/favicon.ico" },
  openGraph: {
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    type: "website",
    locale: "en_KE",
  },
};

const FALLBACK_MODE: FooterModeProps = {
  backend: "local",
  mpesaMode: "simulation",
  ckbNetwork: "testnet",
  anchorMode: "simulated",
  paymentSimulation: true,
  isLocalDemoData: true,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  let user: SessionUser | null = null;
  let unread = 0;
  let mode: FooterModeProps = FALLBACK_MODE;
  try {
    mode = getRuntimeModeSummary();
  } catch (error) {
    console.error("[LensMarket] Runtime mode error:", (error as Error).message);
  }
  try {
    user = await getSessionUser();
    if (user) {
      const currentUser = user;
      unread = await withStore((store) => countUnreadNotifications(store, currentUser.id));
    }
  } catch (error) {
    console.error("[LensMarket] Session lookup failed in layout:", (error as Error).message);
  }

  return (
    <html lang="en" className={`${inter.variable} ${archivo.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white"
        >
          Skip to main content
        </a>
        <AppProviders ckbNetwork={mode.ckbNetwork}>
          <Header user={user} unreadCount={unread} />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <Footer mode={mode} />
        </AppProviders>
      </body>
    </html>
  );
}
