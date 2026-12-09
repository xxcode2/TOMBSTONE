/**
 * GET /api/pools?kind=new|trending|gainers|losers
 * Server-side proxy for GeckoTerminal pool lists. Returns normalized
 * PoolRecords — never raw upstream payloads, never the API key.
 *
 * kind=gainers / kind=losers have no dedicated upstream endpoint
 * (verified 2026-12-09: /top_pools 404s; /pools only sorts by h24
 * volume / tx count), so they derive the ranking from the union of
 * trending + fresh pools — see deriveTopGainers / deriveTopLosers in
 * src/lib/survival/cohorts.ts.
 *
 * Every pool also carries imageUrl when the batched /tokens/multi
 * lookup returns a real logo; the lookup is best-effort (3s cap — a
 * 429-backed retry would otherwise stall the table for 20s+) and
 * the table falls back to initials tiles when it fails or is empty.
 */
import { NextResponse } from "next/server";
import { dataSourceLabel, getNewPools, getTokenIcons, getTrendingPools } from "@/lib/coingecko/client";
import { deriveTopGainers, deriveTopLosers, poolToRecord, type PoolRecord } from "@/lib/survival/cohorts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Attach real token logos; never blocks the response for long and
 * never fails the request — missing icons mean initials tiles. */
async function withIcons(pools: PoolRecord[]): Promise<PoolRecord[]> {
  try {
    const icons = await Promise.race([
      getTokenIcons(pools.map((p) => p.baseTokenAddress)),
      new Promise<Record<string, string>>((resolve) => setTimeout(() => resolve({}), 3_000)),
    ]);
    if (Object.keys(icons).length === 0) return pools;
    return pools.map((p) => ({ ...p, imageUrl: icons[p.baseTokenAddress] ?? null }));
  } catch {
    return pools;
  }
}

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind") ?? "new";
  const page = Number(new URL(req.url).searchParams.get("page") ?? "1") || 1;
  try {
    let pools: PoolRecord[];
    if (kind === "trending") {
      pools = (await getTrendingPools()).map((p) => poolToRecord(p));
    } else if (kind === "gainers" || kind === "losers") {
      const [trending, fresh] = await Promise.all([getTrendingPools(), getNewPools(1)]);
      const records = [...trending, ...fresh].map((p) => poolToRecord(p));
      pools = kind === "gainers" ? deriveTopGainers(records, 20) : deriveTopLosers(records, 20);
    } else {
      pools = (await getNewPools(page)).map((p) => poolToRecord(p));
    }
    pools = await withIcons(pools);
    return NextResponse.json({
      source: dataSourceLabel(),
      kind,
      fetchedAt: new Date().toISOString(),
      pools,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "upstream_failed",
        message: err instanceof Error ? err.message : "GeckoTerminal request failed",
      },
      { status: 502 },
    );
  }
}
