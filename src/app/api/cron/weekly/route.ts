/**
 * GET /api/cron/weekly — compute the weekly obituary and store it.
 * Protected by CRON_SECRET when set (same rule as /api/cron/snapshot).
 */
import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { loadPools, recordRun } from "@/lib/store/snapshots";
import { generateObituary, type ObituaryNote } from "@/lib/obituary/generate";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const FILE = path.join(process.cwd(), "data", "snapshots", "obituary.json");

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const auth = req.headers.get("authorization") ?? "";
  const param = new URL(req.url).searchParams.get("secret") ?? "";
  return auth === `Bearer ${secret}` || param === secret;
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const pools = await loadPools();
    const note = generateObituary(pools);
    let archive: ObituaryNote[] = [];
    try {
      const raw = await fs.readFile(FILE, "utf-8");
      archive = (JSON.parse(raw) as { archive?: ObituaryNote[] }).archive ?? [];
    } catch {
      archive = [];
    }
    if (!archive.some((a) => a.weekOf === note.weekOf)) {
      archive = [note, ...archive].slice(0, 12);
    }
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify({ latest: note, archive }, null, 2), "utf-8");
    await recordRun("snapshot", pools.length);
    return NextResponse.json({ ok: true, weekOf: note.weekOf, poolsTracked: pools.length });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "weekly failed" },
      { status: 500 },
    );
  }
}
