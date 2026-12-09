"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fmtAge, fmtChangePct, fmtPriceUsd, fmtUsd } from "@/lib/survival/definitions";
import type { PoolRecord } from "@/lib/survival/cohorts";

type SortKey = "newest" | "price-desc" | "price-asc" | "ranked";

/**
 * Dense CoinGecko-style pool table, shared by the Graveyard fresh-pools
 * list and the landing page's Trending / Top gainers sections.
 *
 * Token icons are initials tiles: pool objects carry no image URL, and
 * fetching one /tokens/{address} per row would blow the public-tier
 * rate budget (see docs/DECISIONS.md §11).
 */
export default function PoolTable({
  pools,
  limit = 30,
  caption,
  defaultSort = "newest",
}: {
  pools: PoolRecord[];
  limit?: number;
  caption: string;
  defaultSort?: SortKey;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<SortKey>(defaultSort);

  // "ranked" keeps the order the pools were passed in (trending rank,
  // gainers rank). PRICE header toggles price desc/asc, AGE header
  // restores newest-first. Unknown prices always sort last.
  const sorted = useMemo(() => {
    const rows = [...pools];
    if (sort === "price-desc") {
      rows.sort((a, b) => (b.priceUsd ?? -Infinity) - (a.priceUsd ?? -Infinity));
    } else if (sort === "price-asc") {
      rows.sort((a, b) => (a.priceUsd ?? Infinity) - (b.priceUsd ?? Infinity));
    } else if (sort === "newest") {
      rows.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    }
    return rows;
  }, [pools, sort]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10">
          <tr className="border-b border-white/10 text-left text-xs uppercase tracking-widest text-muted">
            <th scope="col" className="bg-crypt py-2 pr-2 font-semibold">
              Token
            </th>
            <th
              scope="col"
              className="bg-crypt py-2 pr-2 text-right font-semibold"
              aria-sort={sort === "price-desc" ? "descending" : sort === "price-asc" ? "ascending" : "none"}
            >
              <button
                type="button"
                onClick={() => setSort(sort === "price-desc" ? "price-asc" : "price-desc")}
                className="inline-flex items-center gap-1 uppercase tracking-widest hover:text-ink"
                aria-label="Sort by price"
              >
                Price
                <span aria-hidden="true" className={sort.startsWith("price") ? "text-spectral" : "opacity-40"}>
                  {sort === "price-desc" ? "▼" : sort === "price-asc" ? "▲" : "↕"}
                </span>
              </button>
            </th>
            <th scope="col" className="bg-crypt py-2 pr-2 text-right font-semibold">
              Liquidity
            </th>
            <th scope="col" className="hidden bg-crypt py-2 pr-2 text-right font-semibold sm:table-cell">
              FDV
            </th>
            <th scope="col" className="hidden bg-crypt py-2 pr-2 text-right font-semibold sm:table-cell">
              24h vol
            </th>
            <th
              scope="col"
              className="bg-crypt py-2 text-right font-semibold"
              aria-sort={sort === "newest" ? "descending" : "none"}
            >
              <button
                type="button"
                onClick={() => setSort("newest")}
                className="inline-flex items-center gap-1 uppercase tracking-widest hover:text-ink"
                aria-label="Sort newest first"
              >
                Age
                <span aria-hidden="true" className={sort === "newest" ? "text-spectral" : "opacity-40"}>
                  {sort === "newest" ? "▼" : "↕"}
                </span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((p) => {
            const symbol = p.baseTokenSymbol ?? "—";
            const initials = symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
            const change = p.priceChange24hPct;
            return (
              <tr
                key={p.address}
                onClick={() => router.push(`/autopsy/${p.baseTokenAddress}`)}
                className="cursor-pointer border-b border-white/5 hover:bg-white/[0.03]"
              >
                <td className="py-2.5 pr-2">
                  <span className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-spectral/30 bg-spectral/15 text-xs font-bold text-ink"
                    >
                      {initials}
                    </span>
                    <span className="min-w-0">
                      <Link
                        href={`/autopsy/${p.baseTokenAddress}`}
                        onClick={(e) => e.stopPropagation()}
                        className="block truncate font-semibold hover:underline"
                      >
                        {p.baseTokenName ?? p.baseTokenSymbol ?? p.name}
                      </Link>
                      <span className="block truncate text-xs text-muted">
                        {symbol} · {p.dexId}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="py-2.5 pr-2 text-right tnum">
                  <span className="block font-semibold">{fmtPriceUsd(p.priceUsd)}</span>
                  <span
                    className={`block text-xs ${
                      change === null || change === undefined
                        ? "text-muted"
                        : change > 0
                          ? "text-alive"
                          : change < 0
                            ? "text-dead"
                            : "text-muted"
                    }`}
                  >
                    {fmtChangePct(change)}
                  </span>
                </td>
                <td className="py-2.5 pr-2 text-right tnum text-muted">{fmtUsd(p.reserveUsd)}</td>
                <td className="hidden py-2.5 pr-2 text-right tnum text-muted sm:table-cell">{fmtUsd(p.fdvUsd)}</td>
                <td className="hidden py-2.5 pr-2 text-right tnum text-muted sm:table-cell">{fmtUsd(p.volume24hUsd)}</td>
                <td className="py-2.5 text-right tnum text-muted">{fmtAge(p.createdAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
