/**
 * GET /api/pools?kind=new|trending|gainers
 * Server-side proxy for GeckoTerminal pool lists. Returns normalized
 * PoolRecords — never raw upstream payloads, never the API key.
 *
 * kind=gainers has no dedicated upstream endpoint (verified 2026-12-09:
 * /top_pools 404s; /pools only sorts by h24 volume / tx count), so it
 * derives the ranking from the union of trending + fresh pools — see
 * deriveTopGainers in src/lib/survival/cohorts.ts.
 */
import { NextResponse } from "next/server";
import { dataSourceLabel, getNewPools, getTrendingPools } from "@/lib/coingecko/client";
import { deriveTopGainers, poolToRecord, type PoolRecord } from "@/lib/survival/cohorts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind") ?? "new";
  const page = Number(new URL(req.url).searchParams.get("page") ?? "1") || 1;
  try {
    let pools: PoolRecord[];
    if (kind === "trending") {
      pools = (await getTrendingPools()).map((p) => poolToRecord(p));
    } else if (kind === "gainers") {
      const [trending, fresh] = await Promise.all([getTrendingPools(), getNewPools(1)]);
      pools = deriveTopGainers(
        [...trending, ...fresh].map((p) => poolToRecord(p)),
        20,
      );
    } else {
      pools = (await getNewPools(page)).map((p) => poolToRecord(p));
    }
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
