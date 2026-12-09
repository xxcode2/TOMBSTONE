/**
 * GET /api/obituary — latest weekly note (generated on demand from the
 * snapshot store; deterministic, no LLM). The weekly cron persists the
 * note to data/snapshots/obituary.json; this route regenerates it live
 * when no stored note exists so the page is never blank without cause.
 */
import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { loadPools } from "@/lib/store/snapshots";
import { generateObituary, type ObituaryNote } from "@/lib/obituary/generate";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const FILE = path.join(process.cwd(), "data", "snapshots", "obituary.json");

export async function GET() {
  try {
    const pools = await loadPools();
    const note = generateObituary(pools);
    let archive: ObituaryNote[] = [];
    try {
      const raw = await fs.readFile(FILE, "utf-8");
      const parsed = JSON.parse(raw) as { archive?: ObituaryNote[] };
      archive = parsed.archive ?? [];
    } catch {
      archive = [];
    }
    return NextResponse.json({ ...note, archive });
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
