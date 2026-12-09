/**
 * GET /api/trades/[address]
 * Recent trades for one Solana token address, newest first (max 30).
 * Address must be valid base58 (32–44 chars); anything else is a 400.
 *
 * Data comes from the CoinGecko onchain trades endpoints (see
 * getTokenTrades in src/lib/coingecko/client.ts): the token trades
 * endpoint with a Pro key, otherwise the token's main pool's trades.
 * An empty list is an honest answer — no trades in the last 24h, or
 * the trades endpoint is not available on the current plan — never
 * invented trades. The `endpoint` field names the exact upstream path
 * used, so the UI can cite it.
 */
import { NextResponse } from "next/server";
import { dataSourceLabel, getTokenTrades } from "@/lib/coingecko/client";
import { isValidSolanaAddress } from "@/lib/survival/autopsy";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ address: string }> },
) {
  const { address } = await ctx.params;
  if (!isValidSolanaAddress(address)) {
    return NextResponse.json(
      {
        error: "invalid_address",
        message:
          "That does not look like a Solana token address. Paste the base58 mint address (32–44 characters, no 0, O, I or l).",
      },
      { status: 400 },
    );
  }
  try {
    const r = await getTokenTrades(address);
    return NextResponse.json({
      source: dataSourceLabel(),
      address,
      fetchedAt: new Date().toISOString(),
      scope: r.scope,
      poolAddress: r.poolAddress,
      poolName: r.poolName,
      endpoint: r.endpoint,
      trades: r.trades,
      unavailable:
        r.trades.length === 0
          ? "No trades returned for this token in the last 24h — it may not have traded recently, or the trades endpoint is not available on the current plan."
          : null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "trades_failed",
        message:
          err instanceof Error ? err.message : "failed to fetch trades",
        trades: [],
      },
      { status: 502 },
    );
  }
}
