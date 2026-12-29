import type { AnchorStatus, CkbNetwork } from "./types";

/**
 * Small client-safe helpers for linking CKB transactions and addresses to the
 * official Nervos CKB explorer. Kept free of server-only imports so both
 * server components and client components can use them.
 */

export function ckbExplorerBase(network: CkbNetwork): string {
  return network === "mainnet" ? "https://explorer.nervos.org" : "https://testnet.explorer.nervos.org";
}

export function ckbTxExplorerUrl(txHash: string, network: CkbNetwork): string {
  return `${ckbExplorerBase(network)}/transaction/${txHash}`;
}

export function ckbAddressExplorerUrl(address: string, network: CkbNetwork): string {
  return `${ckbExplorerBase(network)}/address/${address}`;
}

/** Only real broadcast anchors (confirmed or submitted) belong on the explorer. */
export function isExplorableAnchor(status: AnchorStatus, txHash: string | null | undefined): txHash is string {
  return Boolean(txHash) && (status === "confirmed" || status === "submitted");
}

export type BadgeTone = "neutral" | "brand" | "success" | "danger" | "info" | "violet" | "dark";

export function anchorTone(status: AnchorStatus): BadgeTone {
  switch (status) {
    case "confirmed":
      return "success";
    case "submitted":
      return "info";
    case "failed":
      return "danger";
    case "simulated":
      return "brand";
    default:
      return "neutral";
  }
}
