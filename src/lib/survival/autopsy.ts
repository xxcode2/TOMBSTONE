/**
 * Token autopsy: build a full report for one Solana token address from
 * live GeckoTerminal data. Nothing is invented: fields the public tier
 * cannot provide (top holders list) are returned as explicitly
 * unavailable, never fabricated. Security checks (mint/freeze
 * authority, honeypot, trust score) come from the token info endpoint
 * and run whenever that record returns the fields — verified live on
 * the public tier (USDC 2026-12-09).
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
  /** Display label: a date for daily candles, "YYYY-MM-DD HH:00" for
   * hourly, "YYYY-MM-DD HH:MM" for minute candles. */
  date: string;
  closeUsd: number;
  volumeUsd: number;
  alive: boolean | null; // null when the day cannot be judged
}

/** Granularity of the timeline chart. Daily when the pool has daily
 * candles; hourly/minute when it launched too recently for any. */
export type TimelineGranularity = "day" | "hour" | "minute";

/** Label for one candle at the chart's granularity. */
export function candleLabel(time: number, granularity: TimelineGranularity): string {
  const d = new Date(time * 1000);
  const date = d.toISOString().slice(0, 10);
  if (granularity === "day") return date;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return granularity === "hour" ? `${date} ${hh}:00` : `${date} ${hh}:${mm}`;
}

/**
 * Pure: candles -> chart points. `alive` uses the Standard
 * thresholds' volume floor + 1% retention rule. The launch price is
 * the baseline; when it is unknown every point is unjudged (null),
 * never assumed alive or dead.
 */
export function candlesToTimeline(
  candles: Array<{ time: number; close: number; volumeUsd: number }>,
  granularity: TimelineGranularity,
  launchPriceUsd: number | null,
): AutopsyTimelinePoint[] {
  return candles.map((c) => {
    const obs =
      launchPriceUsd && launchPriceUsd > 0
        ? { volumeUsd: c.volumeUsd, priceRetention: c.close / launchPriceUsd }
        : null;
    return {
      date: candleLabel(c.time, granularity),
      closeUsd: c.close,
      volumeUsd: c.volumeUsd,
      alive: obs ? obs.volumeUsd >= 100 && (obs.priceRetention ?? 0) >= 0.01 : null,
    };
  });
}

export interface SecurityFlag {
  id: string;
  label: string;
  detail: string;
  severity: "high" | "medium";
}

/** Trust + authority fields from the token info endpoint, verbatim.
 * Authority / honeypot values are the endpoint's own strings:
 * "yes" / "no" / "unknown". `checked` is true when the info record
 * returned at least one of these fields — otherwise no check could
 * run and "no flags" must never be read as "checked and clean". */
export interface TokenSecurityInfo {
  gtScore: number | null;
  gtVerified: boolean | null;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isHoneypot: string | null;
  checked: boolean;
}

/**
 * Derive security flags from the info endpoint's fields. Pure — unit
 * tested. A flag fires only on a positive finding ("yes", or a trust
 * score below 25/100); "unknown" and null never produce a flag, they
 * produce a "could not check" state on the page instead.
 */
export function deriveSecurityFlags(sec: TokenSecurityInfo | null): SecurityFlag[] {
  if (!sec || !sec.checked) return [];
  const flags: SecurityFlag[] = [];
  if (sec.isHoneypot === "yes") {
    flags.push({
      id: "honeypot",
      label: "Honeypot detected",
      detail: "CoinGecko flags this token as a honeypot — sells may fail or be blocked, so holders can be unable to exit.",
      severity: "high",
    });
  }
  if (sec.mintAuthority === "yes") {
    flags.push({
      id: "mint-authority",
      label: "Mint authority still active",
      detail: "New tokens can still be minted, increasing supply and diluting every holder. (Normal for issuer-controlled tokens such as stablecoins — but it is a live lever over supply.)",
      severity: "medium",
    });
  }
  if (sec.freezeAuthority === "yes") {
    flags.push({
      id: "freeze-authority",
      label: "Freeze authority still active",
      detail: "Token accounts can be frozen by the authority — holders can lose the ability to move or sell their tokens.",
      severity: "medium",
    });
  }
  if (sec.gtScore !== null && sec.gtScore < 25) {
    flags.push({
      id: "low-gt-score",
      label: `Low trust score (${sec.gtScore.toFixed(0)}/100)`,
      detail: "CoinGecko's trust score — pool, transaction, creation, info and holder signals — is in the bottom quartile.",
      severity: "medium",
    });
  }
  return flags;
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
    /** Trust + authority fields from the same info record. Null when
     * the token has no info record; `checked` false when the record
     * returned none of these fields. */
    security: TokenSecurityInfo | null;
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
  /** Granularity of `timeline` — "day" normally, "hour"/"minute" for
   * pools too young for daily candles. The page labels the chart with
   * this so an hourly chart is never mistaken for daily history. */
  timelineGranularity: TimelineGranularity;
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
  /** Public tier cannot provide the top-holders wallet list — false/empty without a key. */
  holdersAvailable: boolean;
  /** Flags derived from the token info endpoint (see deriveSecurityFlags).
   * Empty means either "checked, none found" or "could not check" —
   * the page tells the two apart via info.security.checked. */
  securityFlags: SecurityFlag[];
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
  let timelineGranularity: TimelineGranularity = "day";
  let launchPriceUsd: number | null = null;
  let aliveAt: Partial<Record<SurvivalDay, boolean>> = {};
  let death: number | null = null;
  let lifespan = { days: 0, censored: true };

  if (main) {
    const daily = await getPoolOhlcv(main.address, { limit: 365 }).catch(
      () => [],
    );
    main.ohlcv = daily;
    // A pool launched today has no daily candles yet: fall back to
    // hourly, then minute candles so the timeline is not empty. The
    // fallback feeds only the chart + launch price; survival math
    // (aliveAt / death / lifespan) stays daily-only via main.ohlcv.
    let displayCandles = daily;
    if (daily.length < 2) {
      const hourly = await getPoolOhlcv(main.address, {
        timeframe: "hour",
        limit: 72,
      }).catch(() => []);
      if (hourly.length >= 2) {
        displayCandles = hourly;
        timelineGranularity = "hour";
      } else {
        const minute = await getPoolOhlcv(main.address, {
          timeframe: "minute",
          limit: 120,
        }).catch(() => []);
        if (minute.length >= 2) {
          displayCandles = minute;
          timelineGranularity = "minute";
        }
      }
    }
    if (daily.length > 0) {
      launchPriceUsd = daily[0].close;
      main.launchPriceUsd = launchPriceUsd;
      aliveAt = aliveAtDays(main, "standard");
      death = deathDay(main);
      lifespan = lifespanDays(main);
    } else if (displayCandles.length > 0) {
      // No daily history: the first observed close is the honest
      // launch-price baseline for price retention.
      launchPriceUsd = displayCandles[0].close;
      main.launchPriceUsd = launchPriceUsd;
    }
    timeline = candlesToTimeline(displayCandles, timelineGranularity, launchPriceUsd);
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

  // Security fields, extracted once from the info record and reused by
  // both the report's info.security and the derived securityFlags.
  const security: TokenSecurityInfo | null = info
    ? {
        gtScore: info.attributes.gt_score ?? null,
        gtVerified: info.attributes.gt_verified ?? null,
        mintAuthority: info.attributes.mint_authority ?? null,
        freezeAuthority: info.attributes.freeze_authority ?? null,
        isHoneypot: info.attributes.is_honeypot ?? null,
        checked:
          info.attributes.gt_score != null ||
          info.attributes.mint_authority != null ||
          info.attributes.freeze_authority != null ||
          info.attributes.is_honeypot != null,
      }
    : null;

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
          security,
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
    timelineGranularity,
    aliveAt,
    cohort,
    cohortNote,
    holdersAvailable: holders !== null,
    securityFlags: deriveSecurityFlags(security),
    source,
    fetchedAt,
  };
}
