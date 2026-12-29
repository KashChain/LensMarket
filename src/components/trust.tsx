import { ArrowUpRight, ExternalLink } from "lucide-react";
import { ANCHOR_STATUS_LABELS } from "@/lib/constants";
import {
  ckbAddressExplorerUrl,
  ckbTxExplorerUrl,
  anchorTone,
  isExplorableAnchor,
} from "@/lib/ckb-links";
import type { AnchorStatus, CkbNetwork } from "@/lib/types";
import { cn, shortAddress, shortHash } from "@/lib/utils";
import { Pill } from "./ui";

export function AnchorStatusPill({ status, className }: { status: AnchorStatus; className?: string }) {
  return (
    <Pill tone={anchorTone(status)} className={className}>
      {ANCHOR_STATUS_LABELS[status]}
    </Pill>
  );
}

export function AnchorTxLink({
  status,
  txHash,
  network,
  className,
}: {
  status: AnchorStatus;
  txHash: string | null | undefined;
  network: CkbNetwork;
  className?: string;
}) {
  if (!txHash) return <span className="text-xs text-ink/40">No transaction hash</span>;
  if (isExplorableAnchor(status, txHash)) {
    return (
      <a
        href={ckbTxExplorerUrl(txHash, network)}
        target="_blank"
        rel="noreferrer"
        className={cn("inline-flex items-center gap-1 break-all font-mono text-xs text-brand-strong hover:underline", className)}
        title={txHash}
      >
        {shortHash(txHash, 14)} <ExternalLink width={12} height={12} className="shrink-0" />
      </a>
    );
  }
  return (
    <span className={cn("break-all font-mono text-xs text-ink/55", className)} title={txHash}>
      {txHash}
    </span>
  );
}

export function AddressLink({
  address,
  network,
  className,
}: {
  address: string;
  network: CkbNetwork;
  className?: string;
}) {
  return (
    <a
      href={ckbAddressExplorerUrl(address, network)}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex items-center gap-1 font-mono text-xs text-brand-strong hover:underline", className)}
      title={address}
    >
      {shortAddress(address, 10)} <ArrowUpRight width={12} height={12} />
    </a>
  );
}
