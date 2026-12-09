"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtAge, fmtChangePct, fmtPct, fmtPriceUsd } from "@/lib/survival/definitions";
import { useApi, type CohortsResponse, type PoolsResponse } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import CohortHeatmap from "@/components/CohortHeatmap";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import FilterBar, { type Strictness } from "@/components/FilterBar";
import GlassCard from "@/components/GlassCard";
import LaunchpadTable from "@/components/LaunchpadTable";
import SurvivalChart, { colorForDex } from "@/components/SurvivalChart";
import type { CohortSummary } from "@/lib/survival/cohorts";
import { IconX } from "@/components/icons";
import { TombstoneArt } from "@/components/BrandArt";
import Link from "next/link";
import { fmtUsd } from "@/lib/survival/definitions";

export default function GraveyardPage() {
  const router = useRouter();
  const [strictness, setStrictness] = useState<Strictness>("standard");
  const [dex, setDex] = useState("all");
  const [minLiquidity, setMinLiquidity] = useState(0);
  const [selected, setSelected] = useState<CohortSummary | null>(null);
  const [sort, setSort] = useState<"newest" | "price-desc" | "price-asc">("newest");

  const cohorts = useApi<CohortsResponse>(`/api/cohorts?strictness=${strictness}`, 120_000);
  const pools = useApi<PoolsResponse>("/api/pools?kind=new", 60_000);

  const data = cohorts.data;
  const dexOptions = useMemo(
    () => [...new Set((data?.league ?? []).map((r) => r.dexId))].sort(),
    [data],
  );

  const filteredLeague = useMemo(
    () => (data?.league ?? []).filter((r) => dex === "all" || r.dexId === dex),
    [data, dex],
  );
  const filteredCohorts = useMemo(
    () => (data?.cohorts ?? []).filter((c) => dex === "all" || c.dexId === dex),
    [data, dex],
  );

  const series = useMemo(() => {
    const byDex = new Map<string, { day: number; survival: number | null; n: number }[]>();
    for (const c of filteredCohorts) {
      const pts = c.curve.map((p) => ({ day: p.day, survival: p.survival, n: p.n }));
      const ex = byDex.get(c.dexId);
      if (!ex) byDex.set(c.dexId, pts);
      else {
        for (let i = 0; i < pts.length; i++) {
          const a = ex[i];
          const b = pts[i];
          if (a.survival === null) ex[i] = b;
          else if (b.survival !== null) {
            const n = a.n + b.n;
            ex[i] = { day: a.day, survival: n > 0 ? (a.survival * a.n + b.survival * b.n) / n : null, n };
          }
        }
      }
    }
    return [...byDex.entries()].map(([label, points], i) => ({ label, color: colorForDex(label, i), points }));
  }, [filteredCohorts]);

  const freshFiltered = useMemo(
    () =>
      (pools.data?.pools ?? []).filter(
        (p) => (dex === "all" || p.dexId === dex) && (p.reserveUsd ?? 0) >= minLiquidity,
      ),
    [pools.data, dex, minLiquidity],
  );

  // Default sort is newest-first (as before); PRICE header toggles
  // price desc/asc, AGE header restores newest-first. Unknown prices
  // always sort last.
  const sortedFresh = useMemo(() => {
    const rows = [...freshFiltered];
    if (sort === "price-desc") {
      rows.sort((a, b) => (b.priceUsd ?? -Infinity) - (a.priceUsd ?? -Infinity));
    } else if (sort === "price-asc") {
      rows.sort((a, b) => (a.priceUsd ?? Infinity) - (b.priceUsd ?? Infinity));
    } else {
      rows.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    }
    return rows;
  }, [freshFiltered, sort]);

  const sortNote =
    sort === "price-desc"
      ? "Sorted by price, high to low."
      : sort === "price-asc"
        ? "Sorted by price, low to high."
        : "Sorted newest first.";

  const exportCsv = () => {
    const lines: string[] = ["section,dex_id,cohort_day,n,survival_7d,survival_30d,median_lifespan_days,dead_share,stillborn_share,low_confidence"];
    for (const r of filteredLeague) {
      lines.push(
        ["league", r.dexId, "all", r.n, r.survival7d ?? "", r.survival30d ?? "", r.medianLifespanDays ?? "", r.deadShare ?? "", r.stillbornShare ?? "", r.lowConfidence].join(","),
      );
    }
    for (const c of filteredCohorts) {
      lines.push(
        ["cohort", c.dexId, c.cohortDay, c.n, c.survival7d ?? "", c.survival30d ?? "", c.medianLifespanDays ?? "", c.deadShare ?? "", "", c.lowConfidence].join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tombstone-graveyard-${strictness}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="fade-rise">
        <div className="flex items-end gap-4">
          <TombstoneArt width={72} height={69} className="hidden w-[72px] shrink-0 sm:block" />
          <div>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">The Graveyard</h1>
            <p className="mt-2 max-w-2xl text-muted">
              Survival curves, cohort heatmap, and the launchpad league — all computed from tracked pools, never estimated.
              Cohorts with n &lt; 10 are flagged low-confidence.
            </p>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">
          <AttributionBadge />
          {data ? <> · {data.poolsTracked} pools tracked · generated {new Date(data.generatedAt).toLocaleString()}</> : null}
        </p>
      </header>

      <FilterBar
        strictness={strictness}
        onStrictness={setStrictness}
        dex={dex}
        dexOptions={dexOptions}
        onDex={setDex}
        minLiquidity={minLiquidity}
        onMinLiquidity={setMinLiquidity}
      />

      {cohorts.status === "loading" ? (
        <div className="space-y-4">
          <div className="shimmer h-72 rounded-2xl" />
          <div className="shimmer h-64 rounded-2xl" />
        </div>
      ) : cohorts.status === "error" ? (
        <ErrorState title="Graveyard data unavailable" message={cohorts.error?.message} onRetry={cohorts.retry} rateLimited={cohorts.error?.status === 429} />
      ) : data && data.league.length === 0 && data.cohorts.length === 0 ? (
        <EmptyState
          title="The graveyard is empty"
          body="No pools came back from the live API just now. TOMBSTONE keeps no database, so there is nothing older to fall back on — retry in a moment."
          action={<Link href="/methodology" className="btn">Read the methodology</Link>}
        />
      ) : (
        <>
          <GlassCard label="Survival curves">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold">Survival curves by launchpad</h2>
              <button type="button" className="btn" onClick={exportCsv} disabled={filteredLeague.length === 0}>
                Export CSV
              </button>
            </div>
            {series.length > 0 ? (
              <SurvivalChart series={series} title={`Share still alive by day after launch — ${strictness} thresholds, last 14 days of cohorts`} />
            ) : (
              <EmptyState title="No curves for this filter" body="Try another launchpad or strictness." />
            )}
          </GlassCard>

          <GlassCard label="Cohort heatmap">
            <h2 className="mb-3 font-display text-xl font-bold">Cohort heatmap</h2>
            {filteredCohorts.length > 0 ? (
              <CohortHeatmap cohorts={filteredCohorts} onSelect={setSelected} />
            ) : (
              <EmptyState title="No cohorts for this filter" body="Try another launchpad or strictness." />
            )}
          </GlassCard>

          <GlassCard label="Launchpad league">
            <h2 className="mb-3 font-display text-xl font-bold">Launchpad league</h2>
            {filteredLeague.length > 0 ? (
              <LaunchpadTable league={filteredLeague} cohorts={filteredCohorts} />
            ) : (
              <EmptyState title="No launchpads for this filter" body="Try another launchpad or strictness." />
            )}
            <p className="mt-3 text-xs text-muted">
              Click a row to expand its per-day cohorts. “small n” means n &lt; 10 — treat the survival % as low-confidence.
            </p>
          </GlassCard>

          <GlassCard label="Fresh pools">
            <h2 className="mb-1 font-display text-xl font-bold">Fresh pools</h2>
            <p className="mb-3 text-xs text-muted">
              Live from /api/pools — filtered by launchpad and minimum initial liquidity (reserve ≥ {fmtUsd(minLiquidity)}).
              {pools.data ? ` ${freshFiltered.length} of ${pools.data.pools.length} shown. ` : ""}
              {sortNote}
            </p>
            {pools.status === "loading" ? (
              <div className="shimmer h-40 rounded-lg" />
            ) : pools.status === "error" ? (
              <ErrorState title="Fresh pools unavailable" message={pools.error?.message} onRetry={pools.retry} rateLimited={pools.error?.status === 429} />
            ) : freshFiltered.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <caption className="sr-only">Fresh Solana pools, newest first unless sorted by price</caption>
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-white/10 text-left text-xs uppercase tracking-widest text-muted">
                      <th scope="col" className="bg-crypt py-2 pr-2 font-semibold">Token</th>
                      <th scope="col" className="bg-crypt py-2 pr-2 text-right font-semibold" aria-sort={sort === "price-desc" ? "descending" : sort === "price-asc" ? "ascending" : "none"}>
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
                      <th scope="col" className="bg-crypt py-2 pr-2 text-right font-semibold">Liquidity</th>
                      <th scope="col" className="hidden bg-crypt py-2 pr-2 text-right font-semibold sm:table-cell">FDV</th>
                      <th scope="col" className="hidden bg-crypt py-2 pr-2 text-right font-semibold sm:table-cell">24h vol</th>
                      <th scope="col" className="bg-crypt py-2 text-right font-semibold" aria-sort={sort === "newest" ? "descending" : "none"}>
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
                    {sortedFresh.slice(0, 30).map((p) => {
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
            ) : (
              <EmptyState title="No fresh pools match" body="Lower the minimum liquidity or pick another launchpad." />
            )}
          </GlassCard>
        </>
      )}

      {/* Cohort summary drawer */}
      {selected ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Cohort summary ${selected.cohortDay} ${selected.dexId}`}
          onClick={() => setSelected(null)}
        >
          <div className="glass-strong w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold">Cohort summary</h2>
                <p className="mt-1 font-mono text-sm text-muted">
                  {selected.cohortDay} · {selected.dexId}
                </p>
              </div>
              <button type="button" className="btn" onClick={() => setSelected(null)} aria-label="Close cohort summary">
                <IconX size={16} />
              </button>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Pools in cohort</dt><dd className="mt-1 text-lg font-bold tnum">{selected.n}</dd></div>
              <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Median lifespan</dt><dd className="mt-1 text-lg font-bold tnum">{selected.medianLifespanDays === null ? "—" : `${selected.medianLifespanDays.toFixed(1)}d`}</dd></div>
              <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">7-day survival</dt><dd className="mt-1 text-lg font-bold tnum">{fmtPct(selected.survival7d)}</dd></div>
              <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">30-day survival</dt><dd className="mt-1 text-lg font-bold tnum">{fmtPct(selected.survival30d)}</dd></div>
              <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Dead share</dt><dd className="mt-1 text-lg font-bold tnum">{fmtPct(selected.deadShare)}</dd></div>
              <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Confidence</dt><dd className="mt-1 text-lg font-bold">{selected.lowConfidence ? "Low (n < 10)" : "OK"}</dd></div>
            </dl>
            <SurvivalChart
              series={[{ label: selected.dexId, color: "#B6FF3C", points: selected.curve.map((p) => ({ day: p.day, survival: p.survival, n: p.n })) }]}
              height={200}
              animate={false}
            />
            <p className="mt-3 text-xs text-muted">
              The cohorts API does not return the token list for a cohort, so this drawer shows the cohort summary only —
              a per-cohort token list needs a future <code className="font-mono">/api/cohorts/[key]/pools</code> route.
              To inspect a token, paste its address on the home page or below.
            </p>
            <Link href="/" className="btn btn-primary mt-4">Open the autopsy input</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
