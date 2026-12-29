"use client";

import { useMemo, type ReactNode } from "react";
import { ccc } from "@ckb-ccc/connector-react";
import type { CkbNetwork } from "@/lib/types";
import { CartProvider } from "./cart-context";

/**
 * The CCC connector web component schedules a signer refresh on its first
 * update, before React has assigned its `client` prop. That makes the JoyID
 * signer read `undefined.addressPrefix` and throw on every page load. Ignore
 * refreshes without a client; the connector refreshes again once the client
 * prop is set.
 */
const baseRefresh = ccc.SignersController.prototype.refresh;
ccc.SignersController.prototype.refresh = function guardedRefresh(
  this: ccc.SignersController,
  ...args: Parameters<ccc.SignersController["refresh"]>
) {
  if (!args[0]) return Promise.resolve();
  return baseRefresh.apply(this, args);
};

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
