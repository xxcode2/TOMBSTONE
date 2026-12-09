/**
 * GET /api/pools?kind=new|trending
 * Server-side proxy for GeckoTerminal pool lists. Returns normalized
 * PoolRecords — never raw upstream payloads, never the API key.
 */
import { NextResponse } from "next/server";
import { dataSourceLabel, getNewPools, getTrendingPools } from "@/lib/coingecko/client";
import { poolToRecord } from "@/lib/survival/cohorts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const kind = new URL(req.url).searchParams.get("kind") ?? "new";
  const page = Number(new URL(req.url).searchParams.get("page") ?? "1") || 1;
  try {
    const pools = kind === "trending" ? await getTrendingPools() : await getNewPools(page);
    return NextResponse.json({
      source: dataSourceLabel(),
      kind,
      fetchedAt: new Date().toISOString(),
      pools: pools.map((p) => poolToRecord(p)),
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
