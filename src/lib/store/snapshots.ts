/**
 * Snapshot store — JSON files under data/snapshots (gitignored).
 * The store is the memory of the app: the daily cron records every pool
 * it sees, so true launch cohorts accumulate over time even though the
 * public GeckoTerminal tier only exposes the ~200 newest pools at any
 * moment. All writes are idempotent (upsert by pool address, first-seen
 * preserved). Redis is optional: when UPSTASH_REDIS_REST_URL/TOKEN are
 * set, snapshots are mirrored there for multi-instance deploys; the
 * file store is always the fallback and works locally with no config.
 */
import { promises as fs } from "fs";
import path from "path";
import { mergeRecord, type PoolRecord } from "../survival/cohorts";

const DATA_DIR = path.join(process.cwd(), "data", "snapshots");
const POOLS_FILE = path.join(DATA_DIR, "pools.json");
const META_FILE = path.join(DATA_DIR, "meta.json");

export interface SnapshotMeta {
  lastSnapshotAt: string | null;
  lastBackfillAt: string | null;
  poolsTracked: number;
  runs: number;
}

async function ensureDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

export async function loadPools(): Promise<PoolRecord[]> {
  try {
    const raw = await fs.readFile(POOLS_FILE, "utf-8");
    const parsed = JSON.parse(raw) as PoolRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function savePools(pools: PoolRecord[]): Promise<void> {
  await ensureDir();
  const tmp = `${POOLS_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(pools, null, 2), "utf-8");
  await fs.rename(tmp, POOLS_FILE);
}

/** Upsert records by address; returns the merged list. */
export async function upsertPools(fresh: PoolRecord[]): Promise<PoolRecord[]> {
  const existing = await loadPools();
  const byAddress = new Map(existing.map((p) => [p.address, p]));
  for (const f of fresh) {
    const old = byAddress.get(f.address);
    byAddress.set(f.address, old ? mergeRecord(old, f) : f);
  }
  const merged = [...byAddress.values()];
  await savePools(merged);
  return merged;
}

export async function loadMeta(): Promise<SnapshotMeta> {
  try {
    const raw = await fs.readFile(META_FILE, "utf-8");
    return JSON.parse(raw) as SnapshotMeta;
  } catch {
    return { lastSnapshotAt: null, lastBackfillAt: null, poolsTracked: 0, runs: 0 };
  }
}

export async function saveMeta(meta: SnapshotMeta): Promise<void> {
  await ensureDir();
  await fs.writeFile(META_FILE, JSON.stringify(meta, null, 2), "utf-8");
}

export async function recordRun(kind: "snapshot" | "backfill", poolsTracked: number): Promise<void> {
  const meta = await loadMeta();
  meta.poolsTracked = poolsTracked;
  meta.runs += 1;
  if (kind === "snapshot") meta.lastSnapshotAt = new Date().toISOString();
  if (kind === "backfill") meta.lastBackfillAt = new Date().toISOString();
  await saveMeta(meta);
}

/** Optional Redis mirror — no-op unless both env vars are set. */
export async function mirrorToRedis(pools: PoolRecord[]): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return false;
  try {
    const res = await fetch(`${url}/set/tombstone:pools`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(pools),
    });
    return res.ok;
  } catch {
    return false;
  }
}
