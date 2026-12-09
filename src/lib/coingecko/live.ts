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
 * - top pools per major DEX, page 1 (page 2 too on the Pro tier)
 * - on the Pro tier only: Megafilter age windows (pools aged ~1–3,
 *   ~6–8, ~13–15 and ~29–32 days, reserve ≥ $100) — the only way to
 *   fetch pools that are actually 7/14/30 days old, which is what
 *   makes day-7/14/30 survival measurable at all
 * - daily OHLCV (up to ~183 days — the API's hard cap) for the
 *   enrichment picks below
 *
 * Enrichment picks, per DEX, prefer pools in their PRIME measurement
 * age (30–180 days: old enough for every survival day, young enough
 * that the day-N candles still fall inside the 183-day OHLCV window),
 * then 7–30 days, then 180–213 days, then anything else, top by
 * reserve inside each band — plus the newest eligible pools, so
 * recent cohorts stay measurable. Top-by-reserve alone is the wrong
 * order: the highest-reserve pools are often 200+ days old, past the
 * OHLCV window, and contribute zero measurable day-N points.
 * On the Pro tier the picks are wider (10 + 2 per DEX, cap 70) because
 * the 500 RPM budget allows it; on the public tier they stay narrow
 * (2 + 1 per DEX) to fit the 30 req/min budget.
 */
import {
  dataSourceLabel,
  getDexPools,
  getMegafilterPools,
  getNewPools,
  getPoolOhlcv,
  getTrendingPools,
  isProTier,
} from "./client";
import type { PoolApiObject } from "./schemas";
import {
  poolToRecord,
  type PoolRecord,
} from "../survival/cohorts";
import { ageDays } from "../survival/definitions";

export const LIVE_DEXES = ["pumpswap", "raydium", "meteora", "orca", "raydium-clmm"];
/** Extra DEX list on the Pro tier (its page-1 pools are all < 1 day old, so it only helps the fresh/league sample, not survival). */
const PRO_EXTRA_DEXES = ["pump-fun"];
const DATASET_TTL_MS = 180_000;

/**
 * Megafilter age windows (hours) targeting each survival day: pools in
 * the window are that many days old, so their day-N candle exists.
 * Reserve floor $100 keeps dust pools out of the established sample.
 */
export const AGE_WINDOWS = [
  { min: 24, max: 72 }, // ~1–3 days: day-1/3
  { min: 144, max: 192 }, // ~6–8 days: day-7
  { min: 312, max: 360 }, // ~13–15 days: day-14
  { min: 696, max: 768 }, // ~29–32 days: day-30
] as const;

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

/**
 * OHLCV-measurability band for a pool's age in days. The API returns at
 * most ~183 days of daily candles, so a pool's day-N candle exists only
 * when the pool is at least N days old AND the day-N date falls inside
 * the 183-day window (age <= 183 + N). Band 0 (30–180d) is measurable
 * for every survival day; band 3 pools (younger than 7d, or older than
 * ~213d) can contribute few or no day-N points.
 */
export function ageBand(age: number): number {
  if (age >= 30 && age <= 180) return 0;
  if (age >= 7 && age < 30) return 1;
  if (age > 180 && age <= 213) return 2;
  return 3;
}

export interface EnrichmentPickOptions {
  /** Top-by-(band, reserve) picks per DEX. */
  topPerDex: number;
  /** Newest-eligible picks per DEX (keeps recent cohorts measurable). */
  newestPerDex: number;
  /** Hard cap on total picks across DEXes. */
  cap: number;
}

/**
 * Pick which pools get OHLCV enrichment, per DEX group. Pure function
 * (unit-tested): bands by measurability, then reserve desc inside a
 * band; newest eligible pools are picked separately so a DEX whose
 * top-reserve pools are all ancient still contributes recent cohorts.
 */
export function pickEnrichmentCandidates(
  byDex: Map<string, PoolRecord[]>,
  opts: EnrichmentPickOptions,
  now = new Date(),
): PoolRecord[] {
  const picked: PoolRecord[] = [];
  for (const list of byDex.values()) {
    const eligible = list
      .filter((p) => ageDays(p.createdAt, now) >= 1 && (p.reserveUsd ?? 0) > 0)
      .sort((a, b) => {
        const bandA = ageBand(ageDays(a.createdAt, now));
        const bandB = ageBand(ageDays(b.createdAt, now));
        if (bandA !== bandB) return bandA - bandB;
        return (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0);
      });
    const top = eligible.slice(0, opts.topPerDex);
    const newest = [...eligible]
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .filter((p) => !top.includes(p))
      .slice(0, opts.newestPerDex);
    picked.push(...top, ...newest);
  }
  // Cap total by measurability band, then reserve.
  picked.sort((a, b) => {
    const bandA = ageBand(ageDays(a.createdAt, now));
    const bandB = ageBand(ageDays(b.createdAt, now));
    if (bandA !== bandB) return bandA - bandB;
    return (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0);
  });
  return picked.slice(0, opts.cap);
}

async function buildDataset(): Promise<LiveDataset> {
  const errors: string[] = [];
  const fresh: PoolRecord[] = [];
  const trending: PoolRecord[] = [];
  const established: PoolRecord[] = [];
  const pro = isProTier();

  const dexes = pro ? [...LIVE_DEXES, ...PRO_EXTRA_DEXES] : LIVE_DEXES;
  const dexPages = pro ? [1, 2] : [1];

  const listCalls: Array<Promise<PoolApiObject[]>> = [
    getNewPools(1),
    getNewPools(2),
    getTrendingPools(),
    ...dexes.flatMap((dex) => dexPages.map((page) => getDexPools(dex, page))),
  ];
  const labels = [
    "new_pools p1",
    "new_pools p2",
    "trending",
    ...dexes.flatMap((d) => dexPages.map((page) => `dex ${d} p${page}`)),
  ];
  const lists = await Promise.allSettled(listCalls);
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

  // Pro only: Megafilter age windows. Each window returns pools that
  // are actually that old (reserve ≥ $100, top by reserve) — the dex
  // lists cannot target an age, so without this the day-7/14/30
  // cohorts have almost no measurable pools. Failures fall back to
  // [] inside getMegafilterPools, so this never fails the build.
  if (pro) {
    const windows = await Promise.allSettled(
      AGE_WINDOWS.map((w) =>
        getMegafilterPools({
          poolCreatedHourMin: w.min,
          poolCreatedHourMax: w.max,
          reserveUsdMin: 100,
          sort: "reserve_in_usd_desc",
          page: 1,
        }),
      ),
    );
    windows.forEach((r, i) => {
      if (r.status === "fulfilled") {
        established.push(...r.value.map((p) => poolToRecord(p)));
      } else {
        errors.push(
          `megafilter ${AGE_WINDOWS[i].min}-${AGE_WINDOWS[i].max}h: ${r.reason instanceof Error ? r.reason.message : "failed"}`,
        );
      }
    });
  }

  // Enrich pools with OHLCV history, per DEX, prime-age ordered.
  const byDex = new Map<string, PoolRecord[]>();
  for (const p of established) {
    const list = byDex.get(p.dexId) ?? [];
    list.push(p);
    byDex.set(p.dexId, list);
  }
  const candidates = pickEnrichmentCandidates(
    byDex,
    pro
      ? { topPerDex: 10, newestPerDex: 2, cap: 70 }
      : { topPerDex: 2, newestPerDex: 1, cap: 15 },
  );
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
