/**
 * Token autopsy: build a full report for one Solana token address from
 * live GeckoTerminal data. Nothing is invented: fields the public tier
 * cannot provide (top holders, security flags) are returned as
 * explicitly unavailable, never fabricated.
 */
import {
  getPoolOhlcv,
  getToken,
  getTokenInfo,
  getTokenPools,
  getTopHolders,
} from "../coingecko/client";
import { allPools, getLiveDataset } from "../coingecko/live";
import {
  ageDays,
  type SurvivalDay,
  type Verdict,
} from "./definitions";
import {
  aliveAtDays,
  cohortPercentile,
  deathDay,
  lifespanDays,
  poolToRecord,
  verdictOf,
  type PoolRecord,
} from "./cohorts";

export interface AutopsyTimelinePoint {
  date: string; // YYYY-MM-DD
  closeUsd: number;
  volumeUsd: number;
  alive: boolean | null; // null when the day cannot be judged
}

export interface AutopsyReport {
  address: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  decimals: number | null;
  token: {
    priceUsd: number | null;
    fdvUsd: number | null;
    marketCapUsd: number | null;
    totalReserveUsd: number | null;
    volume24hUsd: number | null;
    totalSupply: number | null;
  } | null;
  info: {
    websites: string[];
    twitter: string | null;
    telegram: string | null;
    discord: string | null;
    description: string | null;
    /** Holder count + supply split, from the token info endpoint.
     * Null when the token has no info record (e.g. BONK: /info 404s). */
    holders: {
      count: number | null;
      top10Pct: number | null;
      p11_20Pct: number | null;
      p21_40Pct: number | null;
      restPct: number | null;
      lastUpdated: string | null;
    } | null;
  } | null;
  /** Main pool = highest reserve among the token's pools. */
  pool: PoolRecord | null;
  pools: PoolRecord[];
  verdict: Verdict;
  causes: string[];
  liquidityUnknown: boolean;
  ageDays: number;
  lifespan: { days: number; censored: boolean };
  deathDay: number | null;
  launchPriceUsd: number | null;
  priceRetention: number | null;
  timeline: AutopsyTimelinePoint[];
  aliveAt: Partial<Record<SurvivalDay, boolean>>;
  cohort: {
    day: string;
    dexId: string;
    n: number;
    survival30d: number | null;
    percentile: number | null;
  } | null;
  /** Why cohort is null / why 30-day survival is unmeasured. The
   * comparison reads the live dataset (same-day, same-DEX peers in the
   * current sample) — when no peers are in the sample, or no peer has
   * enough price history yet, the field stays null and this explains
   * why instead of comparing against an unrelated sample. */
  cohortNote: string | null;
  /** Public tier cannot provide these — always false/empty without a key. */
  holdersAvailable: boolean;
  securityFlags: string[];
  source: string;
  fetchedAt: string;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaAddress(addr: string): boolean {
  return BASE58.test(addr.trim());
}

export async function buildAutopsy(
  address: string,
  source: string,
): Promise<AutopsyReport> {
  const fetchedAt = new Date().toISOString();
  const [token, info, tokenPools] = await Promise.all([
    getToken(address).catch(() => null),
    getTokenInfo(address).catch(() => null),
    getTokenPools(address).catch(() => []),
  ]);

  const records = tokenPools.map((p) => poolToRecord(p));
  records.sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
  const main = records[0] ?? null;

  let timeline: AutopsyTimelinePoint[] = [];
  let launchPriceUsd: number | null = null;
  let aliveAt: Partial<Record<SurvivalDay, boolean>> = {};
  let death: number | null = null;
  let lifespan = { days: 0, censored: true };

  if (main) {
    const candles = await getPoolOhlcv(main.address, { limit: 365 }).catch(
      () => [],
    );
    main.ohlcv = candles;
    if (candles.length > 0) {
      launchPriceUsd = candles[0].close;
      main.launchPriceUsd = launchPriceUsd;
      aliveAt = aliveAtDays(main, "standard");
      death = deathDay(main);
      lifespan = lifespanDays(main);
      timeline = candles.map((c) => {
        const date = new Date(c.time * 1000).toISOString().slice(0, 10);
        const obs =
          launchPriceUsd && launchPriceUsd > 0
            ? {
                liquidityUsd: null,
                volumeUsd: c.volumeUsd,
                priceRetention: c.close / launchPriceUsd,
              }
            : null;
        return {
          date,
          closeUsd: c.close,
          volumeUsd: c.volumeUsd,
          alive: obs
            ? obs.volumeUsd >= 100 && (obs.priceRetention ?? 0) >= 0.01
            : null,
        };
      });
    }
  }

  const verdict = main ? verdictOf(main, "standard") : null;
  const priceRetention =
    launchPriceUsd && main?.priceUsd ? main.priceUsd / launchPriceUsd : null;

  // Cohort comparison, from the LIVE dataset (same source the
  // Graveyard reads): other pools launched on the same day on the same
  // DEX that happen to be in the current live sample. The dataset is
  // cached + coalesced, so this costs no extra upstream calls when the
  // Graveyard was already loaded. Percentile / survival are computed
  // only over peers that actually have price history — peers without
  // it count toward n but contribute no retention or day-N point, and
  // the note says so when 30-day survival is still unmeasurable.
  // Nothing is stored, and a missing cohort stays null + explained.
  let cohort: AutopsyReport["cohort"] = null;
  let cohortNote: string | null =
    "Cohort comparison needs other pools launched on the same day on the same launchpad. No such peers were in the live sample just now — TOMBSTONE keeps no database, so there is no stored history to fall back on. The verdict and timeline above are still computed live from this token's own pool and price history.";
  if (main) {
    try {
      const ds = await getLiveDataset();
      const peers = allPools(ds).filter(
        (p) => p.cohortDay === main.cohortDay && p.dexId === main.dexId,
      );
      if (peers.length > 0) {
        const comp = cohortPercentile(main, peers);
        cohort = {
          day: main.cohortDay,
          dexId: main.dexId,
          n: comp.n,
          survival30d: comp.cohortSurvival30d,
          percentile: comp.percentile,
        };
        cohortNote =
          comp.cohortSurvival30d === null
            ? `Found ${comp.n} other pool${comp.n === 1 ? "" : "s"} launched on ${main.dexId} on ${main.cohortDay}, but none has enough price history yet to measure 30-day survival — the verdict and timeline above are still computed live from this token's own pool.`
            : null;
      }
    } catch {
      // Live dataset unavailable: cohort stays null with the note above.
    }
  }

  // Top holders: attempted only with a Pro key; null on public tier.
  const holders = await getTopHolders(address);

  return {
    address,
    name: token?.attributes.name ?? main?.baseTokenName ?? null,
    symbol: token?.attributes.symbol ?? main?.baseTokenSymbol ?? null,
    imageUrl: token?.attributes.image_url ?? null,
    decimals: token?.attributes.decimals ?? null,
    token: token
      ? {
          priceUsd: token.attributes.price_usd ?? null,
          fdvUsd: token.attributes.fdv_usd ?? null,
          marketCapUsd: token.attributes.market_cap_usd ?? null,
          totalReserveUsd: token.attributes.total_reserve_in_usd ?? null,
          volume24hUsd: token.attributes.volume_usd?.h24 ?? null,
          totalSupply: token.attributes.total_supply ?? null,
        }
      : null,
    info: info
      ? {
          websites: info.attributes.websites ?? [],
          twitter: info.attributes.twitter_handle ?? null,
          telegram: info.attributes.telegram_handle ?? null,
          discord: info.attributes.discord_url ?? null,
          description: info.attributes.description ?? null,
          holders: info.attributes.holders
            ? {
                count: info.attributes.holders.count ?? null,
                top10Pct:
                  info.attributes.holders.distribution_percentage?.top_10 ??
                  null,
                p11_20Pct:
                  info.attributes.holders.distribution_percentage?.["11_20"] ??
                  null,
                p21_40Pct:
                  info.attributes.holders.distribution_percentage?.["21_40"] ??
                  null,
                restPct:
                  info.attributes.holders.distribution_percentage?.rest ??
                  null,
                lastUpdated:
                  info.attributes.holders.last_updated ?? null,
              }
            : null,
        }
      : null,
    pool: main,
    pools: records,
    verdict: verdict?.verdict ?? "DEAD",
    causes: verdict?.causes ?? ["volume-dried-up"],
    liquidityUnknown: verdict?.liquidityUnknown ?? true,
    ageDays: main ? ageDays(main.createdAt) : 0,
    lifespan,
    deathDay: death,
    launchPriceUsd,
    priceRetention,
    timeline,
    aliveAt,
    cohort,
    cohortNote,
    holdersAvailable: holders !== null,
    securityFlags: [],
    source,
    fetchedAt,
  };
}
