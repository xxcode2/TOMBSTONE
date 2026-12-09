/**
 * GET /api/autopsy/[address]
 * Full autopsy report for one Solana token address. Address must be
 * valid base58 (32–44 chars); anything else is a 400 with a helpful error.
 */
import { NextResponse } from "next/server";
import { dataSourceLabel } from "@/lib/coingecko/client";
import { buildAutopsy, isValidSolanaAddress } from "@/lib/survival/autopsy";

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
    const report = await buildAutopsy(address, dataSourceLabel());
    if (!report.token && !report.pool) {
      return NextResponse.json(
        {
          error: "not_found",
          message:
            "No token or pool found for this address on GeckoTerminal. It may be too new to be indexed, or the address may be wrong.",
        },
        { status: 404 },
      );
    }
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      {
        error: "autopsy_failed",
        message: err instanceof Error ? err.message : "failed to build autopsy",
      },
      { status: 502 },
    );
  }
}
