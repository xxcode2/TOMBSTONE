/**
 * Pool records: the normalized unit TOMBSTONE reasons about.
 * Built only from GeckoTerminal / CoinGecko onchain responses.
 *
 * Retrospective survival: for pools old enough to have daily OHLCV
 * history, day-N status is derived from the day-N candle (volume that
 * day + close vs launch close) because historical liquidity is not
 * available from any public endpoint. The liquidity leg is therefore
 * checked only at the latest observation and flagged when unknown.
 * See docs/METHODOLOGY.md.
 */
import {
  ageDays,
  cohortDay,
  isAlive,
  median,
  percentileRank,
  survivalCurve,
  verdictFor,
  THRESHOLDS,
  type CohortPoint,
  type PoolObservation,
  type Strictness,
  type SurvivalDay,
  type Verdict,
  MIN_COHORT_N,
} from "./definitions";
import type { OhlcvCandle, PoolApiObject } from "../coingecko/schemas";

export interface PoolRecord {
  address: string;
  name: string;
  dexId: string;
  baseTokenAddress: string;
  baseTokenSymbol: string | null;
  baseTokenName: string | null;
  createdAt: string; // ISO
  cohortDay: string; // YYYY-MM-DD UTC
  launchPriceUsd: number | null; // first daily close (or first seen price)
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  priceChange24hPct: number | null;
  txns24hBuys: number | null;
  txns24hSells: number | null;
  firstSeenAt: string;
  lastSeenAt: string;
  /** Daily candles, oldest first, when fetched (retrospective analysis). */
  ohlcv: OhlcvCandle[] | null;
  /** Real token logo URL when known (batched /tokens/multi lookup);
   * null/undefined means the initials tile is used instead. */
  imageUrl?: string | null;
}

export function dexIdOf(pool: PoolApiObject): string {
  return pool.relationships?.dex?.data?.id ?? "unknown";
}

export function baseTokenAddressOf(pool: PoolApiObject): string {
  const id = pool.relationships?.base_token?.data?.id ?? "";
  return id.replace(/^solana_/, "");
}

export function poolToRecord(pool: PoolApiObject, now = new Date()): PoolRecord {
  const a = pool.attributes;
  const createdAt = a.pool_created_at ?? now.toISOString();
  const name = a.name ?? pool.id;
  const symbol = name.split(" / ")[0] ?? null;
  return {
    address: a.address,
    name,
    dexId: dexIdOf(pool),
    baseTokenAddress: baseTokenAddressOf(pool),
    baseTokenSymbol: symbol,
    baseTokenName: null,
    createdAt,
    cohortDay: cohortDay(createdAt),
    launchPriceUsd: null,
    priceUsd: a.base_token_price_usd ?? null,
    fdvUsd: a.fdv_usd ?? null,
    marketCapUsd: a.market_cap_usd ?? null,
    reserveUsd: a.reserve_in_usd ?? null,
    volume24hUsd: a.volume_usd?.h24 ?? null,
    priceChange24hPct: a.price_change_percentage?.h24 ?? null,
    txns24hBuys: a.transactions?.h24?.buys ?? null,
    txns24hSells: a.transactions?.h24?.sells ?? null,
    firstSeenAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    ohlcv: null,
    imageUrl: null,
  };
}

/** Merge a fresh fetch into a stored record (first-seen preserved). */
export function mergeRecord(old: PoolRecord, fresh: PoolRecord): PoolRecord {
  return {
    ...fresh,
    firstSeenAt: old.firstSeenAt,
    launchPriceUsd: old.launchPriceUsd ?? fresh.launchPriceUsd,
    ohlcv: fresh.ohlcv ?? old.ohlcv,
  };
}

/**
 * Derive top gainers from a pool list. No dedicated top-gainers endpoint
 * exists on the public GeckoTerminal API (verified 2026-12-09:
 * /top_pools 404s; /pools only sorts by h24 volume / tx count), so this
 * ranks the union of the trending + fresh lists instead. A pool only
 * counts with a reported 24h price change (nulls are excluded, never
 * treated as 0) and 24h volume of at least $100. Deduped by pool address.
 */
/** Minimum 24h volume for a pool to rank as a top gainer or loser.
 * Below this, a +2000% move on cents of volume is noise, not signal. */
export const MIN_GAINER_VOLUME_USD = 100;

/** Shared mover filter: dedupe by pool address, keep only pools with a
 * reported 24h price change and 24h volume at or above the floor. */
function moversBase(pools: PoolRecord[]): PoolRecord[] {
  const seen = new Map<string, PoolRecord>();
  for (const p of pools) {
    if (!seen.has(p.address)) seen.set(p.address, p);
  }
  return [...seen.values()].filter(
    (p) =>
      p.priceChange24hPct !== null &&
      p.volume24hUsd !== null &&
      p.volume24hUsd >= MIN_GAINER_VOLUME_USD,
  );
}

export function deriveTopGainers(pools: PoolRecord[], limit = 20): PoolRecord[] {
  return moversBase(pools)
    .sort((a, b) => (b.priceChange24hPct as number) - (a.priceChange24hPct as number))
    .slice(0, limit);
}

/**
 * Derive top losers: same source and rules as deriveTopGainers, ranked
 * by 24h price change ascending (most negative first).
 */
export function deriveTopLosers(pools: PoolRecord[], limit = 20): PoolRecord[] {
  return moversBase(pools)
    .sort((a, b) => (a.priceChange24hPct as number) - (b.priceChange24hPct as number))
    .slice(0, limit);
}

/** Latest observation for verdict purposes. */
export function latestObservation(pool: PoolRecord): PoolObservation {
  const retention =
    pool.launchPriceUsd && pool.priceUsd
      ? pool.priceUsd / pool.launchPriceUsd
      : null;
  return {
    liquidityUsd: pool.reserveUsd,
    volumeUsd: pool.volume24hUsd,
    priceRetention: retention,
  };
}

export function verdictOf(pool: PoolRecord, strictness: Strictness = "standard") {
  return verdictFor(latestObservation(pool), strictness);
}

/**
 * Day-N observation from daily OHLCV.
 * Launch price = close of the first candle (day 0). Day N uses the candle
 * whose UTC date is N days after the creation date. Liquidity is null
 * (unobservable historically) — the volume + price legs decide.
 */
export function ohlcvDayObservation(
  pool: PoolRecord,
  day: SurvivalDay,
): PoolObservation | null {
  if (!pool.ohlcv || pool.ohlcv.length === 0) return null;
  const launch = pool.ohlcv[0];
  if (!launch || launch.close <= 0) return null;
  const createdDay = new Date(pool.createdAt);
  const target = new Date(
    Date.UTC(
      createdDay.getUTCFullYear(),
      createdDay.getUTCMonth(),
      createdDay.getUTCDate() + day,
    ),
  );
  const targetKey = target.toISOString().slice(0, 10);
  const candle = pool.ohlcv.find(
    (c) => new Date(c.time * 1000).toISOString().slice(0, 10) === targetKey,
  );
  if (!candle) return null;
  return {
    liquidityUsd: null,
    volumeUsd: candle.volumeUsd,
    priceRetention: candle.close / launch.close,
  };
}

/** Alive-at-day-N map for a pool with OHLCV history (undefined = too young / no candle). */
export function aliveAtDays(
  pool: PoolRecord,
  strictness: Strictness = "standard",
): Partial<Record<SurvivalDay, boolean>> {
  const t = THRESHOLDS[strictness];
  const out: Partial<Record<SurvivalDay, boolean>> = {};
  for (const day of [1, 3, 7, 14, 30] as SurvivalDay[]) {
    const obs = ohlcvDayObservation(pool, day);
    if (obs) out[day] = isAlive(obs, t).alive;
  }
  return out;
}

/** Estimated death day: first OHLCV day failing Lenient after launch; null if still passing or unknown. */
export function deathDay(pool: PoolRecord): number | null {
  if (!pool.ohlcv || pool.ohlcv.length < 2) return null;
  const lenient = THRESHOLDS.lenient;
  const launch = pool.ohlcv[0];
  if (!launch || launch.close <= 0) return null;
  const created = new Date(pool.createdAt);
  for (let i = 1; i < pool.ohlcv.length; i++) {
    const c = pool.ohlcv[i];
    const obs: PoolObservation = {
      liquidityUsd: null,
      volumeUsd: c.volumeUsd,
      priceRetention: c.close / launch.close,
    };
    if (!isAlive(obs, lenient).alive) {
      return Math.floor(
        (new Date(c.time * 1000).getTime() - created.getTime()) / 86_400_000,
      );
    }
  }
  return null;
}

/** Lifespan in days: death day if dead, else current age (censored). */
export function lifespanDays(pool: PoolRecord, now = new Date()): { days: number; censored: boolean } {
  const d = deathDay(pool);
  if (d !== null) return { days: Math.max(0, d), censored: false };
  return { days: ageDays(pool.createdAt, now), censored: true };
}

// --- cohort aggregation ---------------------------------------------------

export interface CohortSummary {
  key: string; // `${cohortDay}::${dexId}` or `all::${dexId}`
  cohortDay: string;
  dexId: string;
  n: number;
  curve: CohortPoint[];
  survival7d: number | null;
  survival30d: number | null;
  medianLifespanDays: number | null;
  deadShare: number | null; // share currently DEAD among pools old enough to judge
  lowConfidence: boolean; // n < MIN_COHORT_N
}

export function summarizeCohort(
  pools: PoolRecord[],
  cohortDayKey: string,
  dexId: string,
  strictness: Strictness = "standard",
  now = new Date(),
): CohortSummary {
  const curve = survivalCurve({
    pools: pools.map((p) => ({
      ageDays: ageDays(p.createdAt, now),
      aliveAt: aliveAtDays(p, strictness),
    })),
  });
  const byDay = new Map(curve.map((c) => [c.day, c]));
  const lifespans = pools.map((p) => lifespanDays(p, now).days);
  const judged = pools.filter((p) => ageDays(p.createdAt, now) >= 1);
  const dead = judged.filter(
    (p) => verdictOf(p, strictness).verdict === "DEAD",
  ).length;
  return {
    key: `${cohortDayKey}::${dexId}`,
    cohortDay: cohortDayKey,
    dexId,
    n: pools.length,
    curve,
    survival7d: byDay.get(7)?.survival ?? null,
    survival30d: byDay.get(30)?.survival ?? null,
    medianLifespanDays: median(lifespans),
    deadShare: judged.length > 0 ? dead / judged.length : null,
    lowConfidence: pools.length < MIN_COHORT_N,
  };
}

export interface LeagueRow {
  dexId: string;
  n: number;
  survival7d: number | null;
  /** Pools actually measured for the 7-day figure (enriched subset). */
  survival7dN: number;
  survival30d: number | null;
  /** Pools actually measured for the 30-day figure (enriched subset). */
  survival30dN: number;
  medianLifespanDays: number | null;
  deadShare: number | null;
  /** Share of the fresh sample that was already dead-on-arrival (stillborn). */
  stillbornShare: number | null;
  lowConfidence: boolean;
}

/**
 * League table across DEXes. Pools are grouped by dexId; survival figures
 * come from the retrospective OHLCV cohorts (pools with history), while
 * stillbornShare comes from the fresh sample (pools seen within their
 * first day that never recorded volume/liquidity).
 */
export function buildLeague(
  pools: PoolRecord[],
  strictness: Strictness = "standard",
  now = new Date(),
): LeagueRow[] {
  const byDex = new Map<string, PoolRecord[]>();
  for (const p of pools) {
    const list = byDex.get(p.dexId) ?? [];
    list.push(p);
    byDex.set(p.dexId, list);
  }
  const rows: LeagueRow[] = [];
  for (const [dexId, list] of byDex) {
    const withHistory = list.filter((p) => p.ohlcv && p.ohlcv.length > 1);
    const summary = summarizeCohort(withHistory, "all", dexId, strictness, now);
    const curve7 = summary.curve.find((c) => c.day === 7);
    const curve30 = summary.curve.find((c) => c.day === 30);
    const fresh = list.filter((p) => ageDays(p.createdAt, now) < 1);
    const stillborn = fresh.filter(
      (p) => verdictOf(p, "lenient").causes.includes("stillborn"),
    ).length;
    rows.push({
      dexId,
      n: list.length,
      survival7d: summary.survival7d,
      survival7dN: curve7?.n ?? 0,
      survival30d: summary.survival30d,
      survival30dN: curve30?.n ?? 0,
      medianLifespanDays: summary.medianLifespanDays,
      deadShare: summary.deadShare,
      stillbornShare: fresh.length > 0 ? stillborn / fresh.length : null,
      // A row is low-confidence when EITHER its total sample or the
      // subset actually measured for 7-day survival is below threshold:
      // a 100% survival computed from 2 pools must never rank as "safest".
      lowConfidence:
        list.length < MIN_COHORT_N || (curve7?.n ?? 0) < MIN_COHORT_N,
    });
  }
  rows.sort((a, b) => (b.survival7d ?? -1) - (a.survival7d ?? -1));
  return rows;
}

/** Cohort percentile for a single pool vs its launch-day cohort (by retention). */
export function cohortPercentile(
  pool: PoolRecord,
  cohort: PoolRecord[],
): { percentile: number | null; cohortSurvival30d: number | null; n: number } {
  const retentions = cohort
    .map((p) => {
      if (!p.launchPriceUsd || !p.priceUsd) return null;
      return p.priceUsd / p.launchPriceUsd;
    })
    .filter((v): v is number => v !== null);
  const mine =
    pool.launchPriceUsd && pool.priceUsd ? pool.priceUsd / pool.launchPriceUsd : null;
  const summary = summarizeCohort(cohort, pool.cohortDay, pool.dexId);
  return {
    percentile:
      mine !== null ? percentileRank(mine, retentions) : null,
    cohortSurvival30d: summary.survival30d,
    n: cohort.length,
  };
}

export type { Verdict };
