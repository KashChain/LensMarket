"use client";

import { useMemo, type ReactNode } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import type { CkbNetwork } from "@/lib/types";
import { CartProvider } from "./cart-context";

export function AppProviders({ children, ckbNetwork }: { children: ReactNode; ckbNetwork: CkbNetwork }) {
  const defaultClient = useMemo(
    () => (ckbNetwork === "mainnet" ? new ccc.ClientPublicMainnet() : new ccc.ClientPublicTestnet()),
    [ckbNetwork],
  );
  return (
    <ccc.Provider name="LensMarket" icon="/favicon.ico" defaultClient={defaultClient}>
      <CartProvider>{children}</CartProvider>
    </ccc.Provider>
  );
}
