/**
 * GET /api/cohorts?strictness=standard|strict|lenient
 * The Graveyard dashboard payload, computed from the snapshot store
 * (seeded by scripts/backfill.ts from real GeckoTerminal data and kept
 * current by the daily snapshot cron). Never invents numbers: days with
 * no measurable pools return survival: null, and every cohort carries n.
 */
import { NextResponse } from "next/server";
import { dataSourceLabel } from "@/lib/coingecko/client";
import { loadMeta, loadPools } from "@/lib/store/snapshots";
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
    const pools = await loadPools();
    const meta = await loadMeta();
    const now = new Date();

    const league = buildLeague(pools, strictness, now);

    // Cohort summaries: one per (launch day, dex) for the last 14 days,
    // plus an all-time per-dex rollup.
    const byKey = new Map<string, typeof pools>();
    for (const p of pools) {
      const key = `${p.cohortDay}::${p.dexId}`;
      const list = byKey.get(key) ?? [];
      list.push(p);
      byKey.set(key, list);
    }
    const cutoff = new Date(now.getTime() - 14 * 86_400_000)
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
      source: dataSourceLabel(),
      strictness,
      generatedAt: new Date().toISOString(),
      poolsTracked: pools.length,
      lastSnapshotAt: meta.lastSnapshotAt,
      lastBackfillAt: meta.lastBackfillAt,
      storeEmpty: pools.length === 0,
      league,
      cohorts,
      fresh: {
        n: fresh.length,
        stillbornShare: fresh.length > 0 ? freshStillborn / fresh.length : null,
        deadShare: fresh.length > 0 ? freshDead / fresh.length : null,
        medianFdvUsd: medianFdv,
      },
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
