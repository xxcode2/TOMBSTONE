"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { fmtAge, fmtChangePct, fmtPriceUsd, fmtUsd } from "@/lib/survival/definitions";
import type { PoolRecord } from "@/lib/survival/cohorts";

type SortKey = "newest" | "price-desc" | "price-asc" | "change-desc" | "change-asc" | "ranked";

/** Real logo when the pool record carries one, initials tile otherwise
 * (and if the logo fails to load). No watchlist star: there is no
 * watchlist feature, so no fake interactivity. */
function TokenIcon({ imageUrl, symbol }: { imageUrl?: string | null; symbol: string }) {
  const [failed, setFailed] = useState(false);
  const initials = symbol.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  if (imageUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote logo URLs from the CoinGecko API, not local assets.
      <img
        src={imageUrl}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-8 w-8 shrink-0 rounded-full border border-white/10 bg-white/5 object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-spectral/30 bg-spectral/15 text-xs font-bold text-ink"
    >
      {initials}
    </span>
  );
}

function changeClass(change: number | null | undefined): string {
  if (change === null || change === undefined) return "text-muted";
  if (change > 0) return "text-alive";
  if (change < 0) return "text-dead";
  return "text-muted";
}

function changeArrow(change: number | null | undefined): string {
  if (change === null || change === undefined || change === 0) return "";
  return change > 0 ? "▲ " : "▼ ";
}

/**
 * Dense CoinGecko-style pool table, shared by the Graveyard fresh-pools
 * list and the landing page's Market section.
 *
 * Layouts:
 * - "standard": TOKEN | PRICE (24h change underneath) | LIQUIDITY |
 *   FDV | 24H VOL | AGE.
 * - "market": TOKEN | PRICE | 24H CHANGE | VOLUME 24H | LIQUIDITY |
 *   FDV | AGE — the reference market-table layout, with the 24h change
 *   as its own sortable column.
 *
 * Token icons are real logos from the batched /tokens/multi lookup
 * (see /api/pools), with initials tiles as fallback when a logo is
 * missing or fails to load.
 */
export default function PoolTable({
  pools,
  limit = 30,
  caption,
  defaultSort = "newest",
  layout = "standard",
  staggerKey,
}: {
  pools: PoolRecord[];
  limit?: number;
  caption: string;
  defaultSort?: SortKey;
  layout?: "standard" | "market";
  /** When set, rows stagger in briefly on mount and whenever the key
   * changes (the landing Market tabs pass the active tab). The tbody
   * remounts on a key change, so sort state is preserved while the
   * animation replays. Omit it and rows render instantly. */
  staggerKey?: string;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<SortKey>(defaultSort);

  // "ranked" keeps the order the pools were passed in (trending rank,
  // gainers/losers rank). PRICE header toggles price desc/asc, CHANGE
  // toggles change desc/asc, AGE restores newest-first. Unknown values
  // always sort last.
  const sorted = useMemo(() => {
    const rows = [...pools];
    if (sort === "price-desc") {
      rows.sort((a, b) => (b.priceUsd ?? -Infinity) - (a.priceUsd ?? -Infinity));
    } else if (sort === "price-asc") {
      rows.sort((a, b) => (a.priceUsd ?? Infinity) - (b.priceUsd ?? Infinity));
    } else if (sort === "change-desc") {
      rows.sort((a, b) => (b.priceChange24hPct ?? -Infinity) - (a.priceChange24hPct ?? -Infinity));
    } else if (sort === "change-asc") {
      rows.sort((a, b) => (a.priceChange24hPct ?? Infinity) - (b.priceChange24hPct ?? Infinity));
    } else if (sort === "newest") {
      rows.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    }
    return rows;
  }, [pools, sort]);

  const priceSortIcon = sort === "price-desc" ? "▼" : sort === "price-asc" ? "▲" : "↕";
  const changeSortIcon = sort === "change-desc" ? "▼" : sort === "change-asc" ? "▲" : "↕";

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
                  {priceSortIcon}
                </span>
              </button>
            </th>
            {layout === "market" ? (
              <th
                scope="col"
                className="bg-crypt py-2 pr-2 text-right font-semibold"
                aria-sort={sort === "change-desc" ? "descending" : sort === "change-asc" ? "ascending" : "none"}
              >
                <button
                  type="button"
                  onClick={() => setSort(sort === "change-desc" ? "change-asc" : "change-desc")}
                  className="inline-flex items-center gap-1 uppercase tracking-widest hover:text-ink"
                  aria-label="Sort by 24 hour change"
                >
                  24h change
                  <span aria-hidden="true" className={sort.startsWith("change") ? "text-spectral" : "opacity-40"}>
                    {changeSortIcon}
                  </span>
                </button>
              </th>
            ) : null}
            {layout === "market" ? (
              <th scope="col" className="bg-crypt py-2 pr-2 text-right font-semibold">
                Volume 24h
              </th>
            ) : null}
            <th scope="col" className={`bg-crypt py-2 pr-2 text-right font-semibold ${layout === "market" ? "hidden md:table-cell" : ""}`}>
              Liquidity
            </th>
            <th scope="col" className="hidden bg-crypt py-2 pr-2 text-right font-semibold sm:table-cell">
              FDV
            </th>
            {layout === "standard" ? (
              <th scope="col" className="hidden bg-crypt py-2 pr-2 text-right font-semibold sm:table-cell">
                24h vol
              </th>
            ) : null}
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
        <tbody key={staggerKey ?? "static"}>
          {sorted.slice(0, limit).map((p, i) => {
            const symbol = p.baseTokenSymbol ?? "—";
            const change = p.priceChange24hPct;
            return (
              <tr
                key={p.address}
                onClick={() => router.push(`/autopsy/${p.baseTokenAddress}`)}
                className={`cursor-pointer border-b border-white/5 hover:bg-white/[0.03] ${staggerKey ? "row-in" : ""}`}
                style={staggerKey ? { animationDelay: `${Math.min(i, 9) * 30}ms` } : undefined}
              >
                <td className="py-2.5 pr-2">
                  <span className="flex items-center gap-2.5">
                    <TokenIcon imageUrl={p.imageUrl} symbol={symbol} />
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
                  {layout === "standard" ? (
                    <span className={`block text-xs ${changeClass(change)}`}>{fmtChangePct(change)}</span>
                  ) : null}
                </td>
                {layout === "market" ? (
                  <td className={`py-2.5 pr-2 text-right font-semibold tnum ${changeClass(change)}`}>
                    {changeArrow(change)}
                    {fmtChangePct(change)}
                  </td>
                ) : null}
                {layout === "market" ? (
                  <td className="py-2.5 pr-2 text-right tnum text-muted">{fmtUsd(p.volume24hUsd)}</td>
                ) : null}
                <td className={`py-2.5 pr-2 text-right tnum text-muted ${layout === "market" ? "hidden md:table-cell" : ""}`}>
                  {fmtUsd(p.reserveUsd)}
                </td>
                <td className="hidden py-2.5 pr-2 text-right tnum text-muted sm:table-cell">{fmtUsd(p.fdvUsd)}</td>
                {layout === "standard" ? (
                  <td className="hidden py-2.5 pr-2 text-right tnum text-muted sm:table-cell">{fmtUsd(p.volume24hUsd)}</td>
                ) : null}
                <td className="py-2.5 text-right tnum text-muted">{fmtAge(p.createdAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
