"use client";

import Link from "next/link";
import { fmtUsd } from "@/lib/survival/definitions";
import type { PoolRecord } from "@/lib/survival/cohorts";
import { shortAddr } from "./api";

/** Marquee strip of newly launched pools. Pauses on hover. */
export default function LiveTicker({ pools }: { pools: PoolRecord[] }) {
  if (pools.length === 0) return null;
  const items = [...pools, ...pools];
  return (
    <div className="marquee relative overflow-hidden border-y border-white/8 bg-black/30 py-2" aria-label="Newly launched pools">
      <div className="marquee-track">
        {items.map((p, i) => (
          <Link
            key={`${p.address}-${i}`}
            href={`/autopsy/${p.baseTokenAddress}`}
            className="mx-4 flex shrink-0 items-center gap-2 whitespace-nowrap text-sm text-muted hover:text-ink"
            aria-hidden={i >= pools.length}
            tabIndex={i >= pools.length ? -1 : 0}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-alive pulse-dot" />
            <span className="font-semibold text-ink">{p.baseTokenSymbol ?? p.name}</span>
            <span className="font-mono text-xs">{shortAddr(p.baseTokenAddress)}</span>
            <span className="text-xs">{p.dexId}</span>
            <span className="tnum text-xs">FDV {fmtUsd(p.fdvUsd)}</span>
            <span className="tnum text-xs">24h vol {fmtUsd(p.volume24hUsd)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
