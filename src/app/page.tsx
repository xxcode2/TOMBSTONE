"use client";

import { useMemo } from "react";
import { fmtPct, fmtUsd } from "@/lib/survival/definitions";
import { useApi, type CohortsResponse, type PoolsResponse } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import { MascotArt, TombstoneArt } from "@/components/BrandArt";
import CursorGlow from "@/components/CursorGlow";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import GlassCard from "@/components/GlassCard";
import LiveTicker from "@/components/LiveTicker";
import OdometerNumber from "@/components/OdometerNumber";
import PoolTable from "@/components/PoolTable";
import StatCard from "@/components/StatCard";
import SurvivalChart, { colorForDex } from "@/components/SurvivalChart";
import TokenInput from "@/components/TokenInput";
import Link from "next/link";

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export default function Home() {
  const cohorts = useApi<CohortsResponse>("/api/cohorts?strictness=standard", 120_000);
  const pools = useApi<PoolsResponse>("/api/pools?kind=new", 60_000);
  const trending = useApi<PoolsResponse>("/api/pools?kind=trending", 60_000);
  const gainers = useApi<PoolsResponse>("/api/pools?kind=gainers", 60_000);

  const league = cohorts.data?.league ?? [];
  const s7 = league.filter((r) => r.survival7d !== null && !r.lowConfidence).map((r) => r.survival7d as number);
  const overall7d = median(s7);
  const ranked = league.filter((r) => r.survival7d !== null && r.survival7dN >= 10);
  const safest = ranked.length > 0 ? ranked.reduce((a, b) => ((b.survival7d ?? -1) > (a.survival7d ?? -1) ? b : a)) : null;
  const deadliest = ranked.length > 0 ? ranked.reduce((a, b) => ((b.survival7d ?? 2) < (a.survival7d ?? 2) ? b : a)) : null;

  const previewSeries = useMemo(() => {
    const rows = (cohorts.data?.cohorts ?? []).slice(0, 30);
    const byDex = new Map<string, { day: number; survival: number | null; n: number }[]>();
    for (const c of rows) {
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
  }, [cohorts.data]);

  const fresh = cohorts.data?.fresh;

  return (
    <div className="flex flex-col gap-8">
      <CursorGlow />

      {/* Hero */}
      <section className="fade-rise pt-6 sm:pt-10" aria-labelledby="hero-heading">
        <div className="grid items-center gap-6 lg:grid-cols-[1fr_340px]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-spectral">Solana Token Survival Index</p>
            <h1 id="hero-heading" className="mt-3 max-w-3xl font-display text-4xl font-bold leading-[1.05] sm:text-6xl">
              Most tokens die within days.{" "}
              <span className="text-alive">We keep the receipts.</span>
            </h1>
            <p className="mt-4 max-w-2xl text-lg text-muted">
              TOMBSTONE tracks every new Solana token from launch and measures, day by day, which ones are still alive —
              and which launchpads bury the most.
            </p>
          </div>
          <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[340px]">
            <TombstoneArt priority />
            <div className="absolute -bottom-4 -left-6 w-24 sm:w-28">
              <MascotArt size={112} />
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Pools tracked"
            value={cohorts.status === "loading" ? <span className="shimmer inline-block h-9 w-28 rounded" /> : <OdometerNumber value={cohorts.data?.poolsTracked ?? 0} />}
            sub={cohorts.data ? `Live from the API · fetched ${new Date(cohorts.data.fetchedAt).toLocaleTimeString()} · no database` : "Loading live data…"}
          />
          <StatCard
            label="Stillborn in the fresh sample"
            value={fresh?.stillbornShare == null ? "—" : fmtPct(fresh.stillbornShare)}
            sub={fresh ? `${fresh.n} pools first seen in the last 24h · median FDV ${fmtUsd(fresh.medianFdvUsd)}` : "Loading live data…"}
            tone={fresh?.stillbornShare != null && fresh.stillbornShare > 0.5 ? "dead" : "support"}
          />
          <StatCard
            label="7-day survival (median launchpad)"
            value={overall7d === null ? "—" : fmtPct(overall7d)}
            sub={overall7d === null ? "Not enough live data yet — day-7 survival needs pools with a week of price history." : `Across ${s7.length} launchpads with enough data`}
            tone={overall7d === null ? "ink" : overall7d >= 0.25 ? "alive" : "dead"}
          />
        </div>

        <div className="mt-6">
          <TokenInput autoFocus={false} />
        </div>
        <p className="mt-3 text-xs text-muted">
          Paste any Solana mint address to open its autopsy — verdict, lifespan, cause of death, and a shareable tombstone card.
        </p>
      </section>

      {/* Ticker */}
      {pools.status === "ready" && pools.data ? <LiveTicker pools={pools.data.pools} /> : null}
      {pools.status === "error" ? (
        <ErrorState title="Live ticker unavailable" message={pools.error?.message} onRetry={pools.retry} rateLimited={pools.error?.status === 429} />
      ) : null}

      {/* Headline stats */}
      <section aria-label="This week in the graveyard">
        <div className="grid gap-4 md:grid-cols-3">
          <GlassCard label="Safest launchpad">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Safest launchpad this week</p>
            {safest ? (
              <>
                <p className="mt-2 font-display text-2xl font-bold text-alive">{safest.dexId}</p>
                <p className="mt-1 text-sm text-muted tnum">
                  {fmtPct(safest.survival7d)} survive 7 days (n={safest.survival7dN} measured)
                </p>
              </>
            ) : (
              <p className="mt-2 font-display text-2xl font-bold">—</p>
            )}
            {!safest ? <p className="mt-1 text-sm text-muted">Not enough data yet (needs n ≥ 10 measured).</p> : null}
          </GlassCard>
          <GlassCard label="Deadliest launchpad">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Deadliest launchpad this week</p>
            {deadliest ? (
              <>
                <p className="mt-2 font-display text-2xl font-bold text-dead">{deadliest.dexId}</p>
                <p className="mt-1 text-sm text-muted tnum">
                  {fmtPct(deadliest.survival7d)} survive 7 days (n={deadliest.survival7dN} measured)
                </p>
              </>
            ) : (
              <p className="mt-2 font-display text-2xl font-bold">—</p>
            )}
            {!deadliest ? <p className="mt-1 text-sm text-muted">Not enough data yet (needs n ≥ 10 measured).</p> : null}
          </GlassCard>
          <GlassCard label="Fresh sample below Standard">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Fresh sample below Standard thresholds</p>
            <p className="mt-2 font-display text-2xl font-bold">{fresh?.deadShare == null ? "—" : fmtPct(fresh.deadShare)}</p>
            <p className="mt-1 text-sm text-muted">
              {fresh ? `of ${fresh.n} pools first seen in the last 24h — below the alive thresholds, most only minutes old` : "Loading…"}
            </p>
          </GlassCard>
        </div>
      </section>

      {/* Trending tokens */}
      <section aria-label="Trending tokens">
        <GlassCard label="Trending tokens">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold">Trending tokens</h2>
            <Link href="/graveyard" className="btn btn-sm">
              Full graveyard →
            </Link>
          </div>
          <p className="mb-3 text-xs text-muted">
            Live from /api/pools?kind=trending — the pools GeckoTerminal ranks as trending right now.
          </p>
          {trending.status === "loading" ? (
            <div className="shimmer h-40 rounded-lg" />
          ) : trending.status === "error" ? (
            <ErrorState title="Trending tokens unavailable" message={trending.error?.message} onRetry={trending.retry} rateLimited={trending.error?.status === 429} />
          ) : trending.data && trending.data.pools.length > 0 ? (
            <PoolTable pools={trending.data.pools} limit={10} caption="Trending Solana pools" defaultSort="ranked" />
          ) : (
            <EmptyState title="No trending tokens right now" body="The trending feed returned nothing. Try again in a minute." />
          )}
          <p className="mt-3 text-xs text-muted">
            <AttributionBadge /> · refreshed every 60s
            {trending.updatedAt ? ` · last updated ${new Date(trending.updatedAt).toLocaleTimeString()}` : ""}
          </p>
        </GlassCard>
      </section>

      {/* Top gainers 24h */}
      <section aria-label="Top gainers 24h">
        <GlassCard label="Top gainers 24h">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold">Top gainers 24h (from trending + fresh pools)</h2>
            <Link href="/graveyard" className="btn btn-sm">
              Full graveyard →
            </Link>
          </div>
          <p className="mb-3 text-xs text-muted">
            Ranked by 24h price change among pools with a reported 24h change and at least $100 of 24h volume — derived live
            from the trending + fresh lists. No dedicated gainers endpoint exists on the public API, so nothing here
            is a pre-ranked feed.
          </p>
          {gainers.status === "loading" ? (
            <div className="shimmer h-40 rounded-lg" />
          ) : gainers.status === "error" ? (
            <ErrorState title="Top gainers unavailable" message={gainers.error?.message} onRetry={gainers.retry} rateLimited={gainers.error?.status === 429} />
          ) : gainers.data && gainers.data.pools.length > 0 ? (
            <PoolTable pools={gainers.data.pools} limit={10} caption="Top gaining Solana pools in the last 24 hours" defaultSort="ranked" />
          ) : (
            <EmptyState title="No gainers right now" body="No pool in the trending + fresh lists has a reported 24h price change with volume. Try again in a minute." />
          )}
          <p className="mt-3 text-xs text-muted">
            <AttributionBadge /> · refreshed every 60s
            {gainers.updatedAt ? ` · last updated ${new Date(gainers.updatedAt).toLocaleTimeString()}` : ""}
          </p>
        </GlassCard>
      </section>

      {/* Curve preview */}
      <section aria-label="Survival curve preview">
        {cohorts.status === "loading" ? (
          <GlassCard label="Survival curve">
            <div className="shimmer h-64 rounded-lg" />
          </GlassCard>
        ) : cohorts.status === "error" ? (
          <ErrorState title="Survival data unavailable" message={cohorts.error?.message} onRetry={cohorts.retry} rateLimited={cohorts.error?.status === 429} />
        ) : cohorts.data && cohorts.data.league.length === 0 && cohorts.data.cohorts.length === 0 ? (
          <EmptyState
            title="The graveyard is still being dug"
            body="No pools came back from the live API just now. Nothing is stored, so there is nothing older to fall back on — retry in a moment."
            action={<Link href="/methodology" className="btn">How we measure survival</Link>}
          />
        ) : previewSeries.length > 0 ? (
          <GlassCard label="Survival curve preview">
            <div className="mb-2 flex items-center justify-between gap-4">
              <h2 className="font-display text-xl font-bold">How long do they live?</h2>
              <Link href="/graveyard" className="btn btn-sm">Full graveyard →</Link>
            </div>
            <SurvivalChart series={previewSeries} title="Share of each launch-day cohort still alive, by day after launch (Standard strictness)" />
            <p className="mt-2 text-xs text-muted">
              <AttributionBadge /> · Standard thresholds · curves average the last 14 days of cohorts per launchpad.
            </p>
          </GlassCard>
        ) : (
          <EmptyState title="No survival curves yet" body="Cohorts need pools with price history before a curve can be drawn." />
        )}
      </section>

      {/* Fresh launches */}
      <section aria-label="Fresh launches">
        <GlassCard label="Fresh launches">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Fresh off the press</h2>
            <Link href="/graveyard" className="text-sm font-semibold text-spectral hover:underline">See all →</Link>
          </div>
          {pools.status === "loading" ? (
            <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="shimmer h-10 rounded-lg" />)}</div>
          ) : pools.status === "error" ? (
            <ErrorState title="Fresh pools unavailable" message={pools.error?.message} onRetry={pools.retry} rateLimited={pools.error?.status === 429} />
          ) : pools.data && pools.data.pools.length > 0 ? (
            <ul className="divide-y divide-white/5">
              {pools.data.pools.slice(0, 8).map((p) => (
                <li key={p.address}>
                  <Link href={`/autopsy/${p.baseTokenAddress}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-white/[0.02]">
                    <span className="font-semibold">{p.baseTokenSymbol ?? p.name}</span>
                    <span className="text-xs text-muted">{p.dexId}</span>
                    <span className="tnum text-sm text-muted">FDV {fmtUsd(p.fdvUsd)} · 24h vol {fmtUsd(p.volume24hUsd)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No fresh pools right now" body="The newest-pools feed returned nothing. Try again in a minute." />
          )}
          <p className="mt-3 text-xs text-muted">
            <AttributionBadge /> · refreshed every 60s · {pools.updatedAt ? `last updated ${new Date(pools.updatedAt).toLocaleTimeString()}` : ""}
          </p>
        </GlassCard>
      </section>
    </div>
  );
}
