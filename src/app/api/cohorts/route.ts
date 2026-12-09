/**
 * GET /api/cohorts?strictness=standard|strict|lenient
 * The Graveyard dashboard payload, computed LIVE from the
 * GeckoTerminal / CoinGecko API on every (cache-TTL) refresh and held
 * only in an in-memory cache. There is no database and no snapshot
 * store: every number here was fetched from the API minutes ago at
 * most. Days with no measurable pools return survival: null, and
 * every cohort carries n. Day-14/day-30 survival is measured only
 * over the small OHLCV-enriched subset — see the `coverage` block.
 */
import { NextResponse } from "next/server";
import { allPools, getLiveDataset } from "@/lib/coingecko/live";
import {
  buildLeague,
  summarizeCohort,
  verdictOf,
} from "@/lib/survival/cohorts";
import { ageDays, type Strictness } from "@/lib/survival/definitions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VALID: Strictness[] = ["strict", "standard", "lenient"];

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const raw = params.get("strictness") ?? "standard";
  const strictness: Strictness = (VALID as string[]).includes(raw)
    ? (raw as Strictness)
    : "standard";
  try {
    const ds = await getLiveDataset();
    const pools = allPools(ds);
    const now = new Date();

    const league = buildLeague(pools, strictness, now);

    // Cohort summaries: one per (launch day, dex) for enriched pools
    // from the last 31 days — a cohort needs to be ~30 days old before
    // its day-30 point is measurable, so the window must reach back
    // that far. Nothing invented for older days.
    const byKey = new Map<string, typeof pools>();
    for (const p of pools) {
      if (!p.ohlcv || p.ohlcv.length < 2) continue;
      const key = `${p.cohortDay}::${p.dexId}`;
      const list = byKey.get(key) ?? [];
      list.push(p);
      byKey.set(key, list);
    }
    const cutoff = new Date(now.getTime() - 31 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const cohorts = [...byKey.entries()]
      .filter(([key]) => key.slice(0, 10) >= cutoff)
      .map(([key, list]) => {
        const [day, dexId] = key.split("::");
        return summarizeCohort(list, day, dexId, strictness, now);
      })
      .sort((a, b) => (a.cohortDay < b.cohortDay ? 1 : -1));

    // Fresh-sample stats (pools first seen in the last 24h).
    const fresh = pools.filter((p) => ageDays(p.createdAt, now) < 1);
    const freshStillborn = fresh.filter((p) =>
      verdictOf(p, "lenient").causes.includes("stillborn"),
    ).length;
    const freshDead = fresh.filter(
      (p) => verdictOf(p, "standard").verdict === "DEAD",
    ).length;
    const fdvs = fresh
      .map((p) => p.fdvUsd)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const medianFdv =
      fdvs.length > 0 ? fdvs[Math.floor(fdvs.length / 2)] : null;

    return NextResponse.json({
      source: ds.source,
      strictness,
      generatedAt: new Date().toISOString(),
      fetchedAt: ds.fetchedAt,
      live: true,
      persistence: "none",
      poolsTracked: pools.length,
      league,
      cohorts,
      fresh: {
        n: fresh.length,
        stillbornShare: fresh.length > 0 ? freshStillborn / fresh.length : null,
        deadShare: fresh.length > 0 ? freshDead / fresh.length : null,
        medianFdvUsd: medianFdv,
      },
      coverage: {
        enrichedPools: ds.enrichedCount,
        establishedPools: ds.established.length,
        note: "Day-14/day-30 survival is measured only over the OHLCV-enriched subset (prime-age pools per DEX, plus Pro-tier Megafilter age windows). Small n is flagged low-confidence; nothing is extrapolated.",
      },
      errors: ds.errors,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "cohorts_failed",
        message: err instanceof Error ? err.message : "failed to compute cohorts",
      },
      { status: 500 },
    );
  }
}
