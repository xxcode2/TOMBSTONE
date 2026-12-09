"use client";

import { useMemo, useState } from "react";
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
import Reveal from "@/components/Reveal";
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
  const losers = useApi<PoolsResponse>("/api/pools?kind=losers", 60_000);
  // One tabbed Market table: each kind is fetched once on mount and kept
  // in its hook's state, so switching tabs never refetches.
  const [marketTab, setMarketTab] = useState<"trending" | "gainers" | "losers" | "fresh">("trending");
  const marketFeeds = { trending, gainers, losers, fresh: pools } as const;
  const marketLabels = { trending: "Trending", gainers: "Top Gainers", losers: "Top Losers", fresh: "Fresh Launches" } as const;
  const marketCaptions = {
    trending: "Trending Solana pools",
    gainers: "Top gaining Solana pools in the last 24 hours",
    losers: "Top losing Solana pools in the last 24 hours",
    fresh: "Fresh Solana pools, newest first",
  } as const;
  const marketEmpty = {
    trending: { title: "No trending tokens right now", body: "The trending feed returned nothing. Try again in a minute." },
    gainers: { title: "No gainers right now", body: "No pool in the trending + fresh lists has a reported 24h price change with volume. Try again in a minute." },
    losers: { title: "No losers right now", body: "No pool in the trending + fresh lists has a reported 24h price change with volume. Try again in a minute." },
    fresh: { title: "No fresh pools right now", body: "The newest-pools feed returned nothing. Try again in a minute." },
  } as const;
  const activeFeed = marketFeeds[marketTab];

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
            className="lift"
            value={cohorts.status === "loading" ? <span className="shimmer inline-block h-9 w-28 rounded" /> : <OdometerNumber value={cohorts.data?.poolsTracked ?? 0} />}
            sub={cohorts.data ? `Live from the API · fetched ${new Date(cohorts.data.fetchedAt).toLocaleTimeString()} · no database` : "Loading live data…"}
          />
          <StatCard
            label="Stillborn in the fresh sample"
            className="lift"
            value={fresh?.stillbornShare == null ? "—" : <OdometerNumber value={fresh.stillbornShare * 100} format={(n) => fmtPct(n / 100)} />}
            sub={fresh ? `${fresh.n} pools first seen in the last 24h · median FDV ${fmtUsd(fresh.medianFdvUsd)}` : "Loading live data…"}
            tone={fresh?.stillbornShare != null && fresh.stillbornShare > 0.5 ? "dead" : "support"}
          />
          <StatCard
            label="7-day survival (median launchpad)"
            className="lift"
            value={overall7d === null ? "—" : <OdometerNumber value={overall7d * 100} format={(n) => fmtPct(n / 100)} />}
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
          <Reveal className="h-full">
          <GlassCard label="Safest launchpad" className="lift h-full">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Safest launchpad this week</p>
            {safest ? (
              <>
                <p className="mt-2 font-display text-2xl font-bold text-alive">{safest.dexId}</p>
                <p className="mt-1 text-sm text-muted tnum">
                  <OdometerNumber value={(safest.survival7d ?? 0) * 100} format={(n) => fmtPct(n / 100)} /> survive 7 days (n={safest.survival7dN} measured)
                </p>
              </>
            ) : (
              <p className="mt-2 font-display text-2xl font-bold">—</p>
            )}
            {!safest ? <p className="mt-1 text-sm text-muted">Not enough data yet (needs n ≥ 10 measured).</p> : null}
          </GlassCard>
          </Reveal>
          <Reveal delay={80} className="h-full">
          <GlassCard label="Deadliest launchpad" className="lift h-full">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Deadliest launchpad this week</p>
            {deadliest ? (
              <>
                <p className="mt-2 font-display text-2xl font-bold text-dead">{deadliest.dexId}</p>
                <p className="mt-1 text-sm text-muted tnum">
                  <OdometerNumber value={(deadliest.survival7d ?? 0) * 100} format={(n) => fmtPct(n / 100)} /> survive 7 days (n={deadliest.survival7dN} measured)
                </p>
              </>
            ) : (
              <p className="mt-2 font-display text-2xl font-bold">—</p>
            )}
            {!deadliest ? <p className="mt-1 text-sm text-muted">Not enough data yet (needs n ≥ 10 measured).</p> : null}
          </GlassCard>
          </Reveal>
          <Reveal delay={160} className="h-full">
          <GlassCard label="Fresh sample below Standard" className="lift h-full">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Fresh sample below Standard thresholds</p>
            <p className="mt-2 font-display text-2xl font-bold">{fresh?.deadShare == null ? "—" : <OdometerNumber value={fresh.deadShare * 100} format={(n) => fmtPct(n / 100)} />}</p>
            <p className="mt-1 text-sm text-muted">
              {fresh ? `of ${fresh.n} pools first seen in the last 24h — below the alive thresholds, most only minutes old` : "Loading…"}
            </p>
          </GlassCard>
          </Reveal>
        </div>
      </section>

      {/* Market — one tabbed table: Trending | Top Gainers | Top Losers | Fresh Launches */}
      <Reveal>
      <section aria-label="Market">
        <GlassCard label="Market">
          <div className="mb-3 flex items-center justify-between gap-4">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-spectral">Market</p>
            <Link href="/graveyard" className="text-sm font-semibold text-spectral transition-colors hover:underline">
              Open Screener →
            </Link>
          </div>
          <div className="mb-3 flex gap-1 overflow-x-auto rounded-lg border border-white/10 bg-white/[0.02] p-1" role="tablist" aria-label="Market lists">
            {(Object.keys(marketLabels) as (keyof typeof marketLabels)[]).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={marketTab === tab}
                onClick={() => setMarketTab(tab)}
                className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
                  marketTab === tab ? "border border-spectral/50 bg-spectral/10 text-ink" : "text-muted hover:text-ink"
                }`}
              >
                {marketLabels[tab]}
              </button>
            ))}
          </div>
          {activeFeed.status === "loading" ? (
            <div className="shimmer h-40 rounded-lg" />
          ) : activeFeed.status === "error" ? (
            <ErrorState
              title={`${marketLabels[marketTab]} unavailable`}
              message={activeFeed.error?.message}
              onRetry={activeFeed.retry}
              rateLimited={activeFeed.error?.status === 429}
            />
          ) : activeFeed.data && activeFeed.data.pools.length > 0 ? (
            <PoolTable
              pools={activeFeed.data.pools}
              limit={10}
              caption={marketCaptions[marketTab]}
              defaultSort={marketTab === "fresh" ? "newest" : "ranked"}
              layout="market"
              staggerKey={marketTab}
            />
          ) : (
            <EmptyState title={marketEmpty[marketTab].title} body={marketEmpty[marketTab].body} />
          )}
          <p className="mt-3 text-xs text-muted">
            Gainers &amp; losers are derived live from the trending + fresh lists (no dedicated endpoint exists on the
            public API); trending and fresh launches are direct feeds. <AttributionBadge /> · refreshed every 60s
            {activeFeed.updatedAt ? ` · last updated ${new Date(activeFeed.updatedAt).toLocaleTimeString()}` : ""}
          </p>
        </GlassCard>
      </section>
      </Reveal>

      {/* Curve preview */}
      <Reveal>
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
      </Reveal>

    </div>
  );
}
