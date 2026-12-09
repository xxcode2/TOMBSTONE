/**
 * Live-only dataset builder — the single source for the Graveyard and
 * the Obituary. Everything is fetched fresh from the GeckoTerminal /
 * CoinGecko onchain API on demand and held ONLY in a module-level
 * in-memory cache (TTL below). There is no database, no file, no
 * snapshot store anywhere in this app: restart the server and every
 * number is re-fetched live.
 *
 * What is fetched per build (all through the rate-limited client):
 * - new_pools pages 1–2 (fresh sample, ~40 newest pools)
 * - trending pools (current survivors)
 * - top pools per major DEX, page 1 (established sample)
 * - daily OHLCV (31 days) for the top 3 pools per DEX by reserve that
 *   are at least 1 day old — this is what makes day 1/3/7/14/30
 *   survival measurable at all. The enriched subset is small by
 *   necessity (public tier: 30 req/min), so day-14/day-30 figures
 *   carry small n and are flagged low-confidence. Nothing is
 *   extrapolated to hide that.
 */
import {
  dataSourceLabel,
  getDexPools,
  getNewPools,
  getPoolOhlcv,
  getTrendingPools,
} from "./client";
import {
  poolToRecord,
  type PoolRecord,
} from "../survival/cohorts";
import { ageDays } from "../survival/definitions";

export const LIVE_DEXES = ["pumpswap", "raydium", "meteora", "orca", "raydium-clmm"];
const DATASET_TTL_MS = 180_000;

export interface LiveDataset {
  fetchedAt: string;
  source: string;
  /** Fresh sample: newest pools. */
  fresh: PoolRecord[];
  trending: PoolRecord[];
  /** Established sample: top pools per DEX (OHLCV-enriched where possible). */
  established: PoolRecord[];
  /** Pools with OHLCV history attached. */
  enrichedCount: number;
  /** Non-fatal fetch failures (partial data is still returned). */
  errors: string[];
}

let cached: { expires: number; data: LiveDataset } | null = null;
let building: Promise<LiveDataset> | null = null;

export async function getLiveDataset(): Promise<LiveDataset> {
  const now = Date.now();
  if (cached && cached.expires > now) return cached.data;
  if (building) return building;
  building = buildDataset().then((data) => {
    cached = { expires: Date.now() + DATASET_TTL_MS, data };
    building = null;
    return data;
  });
  building.catch(() => {
    building = null;
  });
  return building;
}

async function buildDataset(): Promise<LiveDataset> {
  const errors: string[] = [];
  const fresh: PoolRecord[] = [];
  const trending: PoolRecord[] = [];
  const established: PoolRecord[] = [];

  const lists = await Promise.allSettled([
    getNewPools(1),
    getNewPools(2),
    getTrendingPools(),
    ...LIVE_DEXES.map((dex) => getDexPools(dex, 1)),
  ]);
  const labels = [
    "new_pools p1",
    "new_pools p2",
    "trending",
    ...LIVE_DEXES.map((d) => `dex ${d}`),
  ];
  lists.forEach((r, i) => {
    if (r.status === "fulfilled") {
      const recs = r.value.map((p) => poolToRecord(p));
      if (i < 2) fresh.push(...recs);
      else if (i === 2) trending.push(...recs);
      else established.push(...recs);
    } else {
      errors.push(`${labels[i]}: ${r.reason instanceof Error ? r.reason.message : "failed"}`);
    }
  });

  // Enrich the most-established pools per DEX with OHLCV history.
  const byDex = new Map<string, PoolRecord[]>();
  for (const p of established) {
    const list = byDex.get(p.dexId) ?? [];
    list.push(p);
    byDex.set(p.dexId, list);
  }
  const candidates: PoolRecord[] = [];
  for (const list of byDex.values()) {
    const eligible = list
      .filter((p) => ageDays(p.createdAt) >= 1 && (p.reserveUsd ?? 0) > 0)
      .sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
    // Top 2 by reserve (old, established) + the newest eligible pool:
    // the newest one is what makes recent cohorts (day 1/3/7) measurable
    // at all — top-by-reserve alone would only ever show ancient pools.
    const picked = eligible.slice(0, 2);
    const newest = [...eligible]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .find((p) => !picked.includes(p));
    if (newest) picked.push(newest);
    candidates.push(...picked);
  }
  let enrichedCount = 0;
  await Promise.allSettled(
    candidates.map(async (p) => {
      try {
        const candles = await getPoolOhlcv(p.address, { limit: 365 });
        if (candles.length > 0) {
          p.ohlcv = candles;
          p.launchPriceUsd = candles[0].close;
          enrichedCount += 1;
        }
      } catch (e) {
        errors.push(`ohlcv ${p.name}: ${e instanceof Error ? e.message : "failed"}`);
      }
    }),
  );

  return {
    fetchedAt: new Date().toISOString(),
    source: dataSourceLabel(),
    fresh,
    trending,
    established,
    enrichedCount,
    errors,
  };
}

/** All unique pools in the dataset, by address. */
export function allPools(ds: LiveDataset): PoolRecord[] {
  const byAddress = new Map<string, PoolRecord>();
  for (const p of [...ds.fresh, ...ds.trending, ...ds.established]) {
    byAddress.set(p.address, p);
  }
  return [...byAddress.values()];
}
