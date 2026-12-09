/**
 * GET /api/cron/snapshot — daily snapshot job (Vercel Cron).
 * Discovers newly launched Solana pools, upserts them into the snapshot
 * store, and refreshes tracked pools' latest stats. Idempotent and
 * resumable; respects the GeckoTerminal rate budget via the client.
 * Protected by CRON_SECRET when set (Vercel sends it as a Bearer token
 * or ?secret=). Locally it runs without a secret.
 */
import { NextResponse } from "next/server";
import {
  getDexPools,
  getNewPools,
  getTrendingPools,
  maxPage,
} from "@/lib/coingecko/client";
import { loadPools, mirrorToRedis, recordRun, upsertPools } from "@/lib/store/snapshots";
import { poolToRecord } from "@/lib/survival/cohorts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const TOP_DEXES = ["pumpswap", "raydium", "meteora"];

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // local / unconfigured: allow, it only reads public data
  const auth = req.headers.get("authorization") ?? "";
  const param = new URL(req.url).searchParams.get("secret") ?? "";
  return auth === `Bearer ${secret}` || param === secret;
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  let seen = 0;
  let errors: string[] = [];
  try {
    // 1. Newest pools (public tier: pages 1..10 = ~200 pools).
    const fresh: ReturnType<typeof poolToRecord>[] = [];
    for (let page = 1; page <= Math.min(3, maxPage()); page++) {
      try {
        const pools = await getNewPools(page);
        fresh.push(...pools.map((p) => poolToRecord(p)));
      } catch (e) {
        errors.push(`new_pools p${page}: ${e instanceof Error ? e.message : "fail"}`);
      }
    }
    // 2. Trending pools (survivors worth tracking).
    try {
      const trending = await getTrendingPools();
      fresh.push(...trending.map((p) => poolToRecord(p)));
    } catch (e) {
      errors.push(`trending: ${e instanceof Error ? e.message : "fail"}`);
    }
    // 3. Top pools per major DEX (established sample for the league table).
    for (const dex of TOP_DEXES) {
      try {
        const pools = await getDexPools(dex, 1);
        fresh.push(...pools.map((p) => poolToRecord(p)));
      } catch (e) {
        errors.push(`dex ${dex}: ${e instanceof Error ? e.message : "fail"}`);
      }
    }
    const merged = await upsertPools(fresh);
    seen = fresh.length;
    await recordRun("snapshot", merged.length);
    await mirrorToRedis(merged);
    return NextResponse.json({
      ok: true,
      seen,
      poolsTracked: merged.length,
      durationMs: Date.now() - started,
      errors,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        seen,
        message: err instanceof Error ? err.message : "snapshot failed",
        errors,
      },
      { status: 500 },
    );
  }
}
