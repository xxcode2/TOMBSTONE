/**
 * GET /api/obituary — latest weekly note, generated live on demand
 * from the live dataset (deterministic templates, no LLM, no storage).
 * There is no archive: without a database, past notes cannot be kept.
 * The note is regenerated from current live data on each request
 * (dataset cached in memory for 3 minutes).
 */
import { NextResponse } from "next/server";
import { allPools, getLiveDataset } from "@/lib/coingecko/live";
import { generateObituary } from "@/lib/obituary/generate";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const ds = await getLiveDataset();
    const note = generateObituary(allPools(ds));
    return NextResponse.json({
      ...note,
      archive: [],
      live: true,
      persistence: "none",
      fetchedAt: ds.fetchedAt,
      errors: ds.errors,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "obituary_failed",
        message: err instanceof Error ? err.message : "failed to generate obituary",
      },
      { status: 500 },
    );
  }
}
