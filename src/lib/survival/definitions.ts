/**
 * TOMBSTONE survival engine — typed definitions.
 *
 * Every number shown by the app is either fetched from GeckoTerminal /
 * CoinGecko onchain data or computed from it by the functions in this file.
 * Nothing here invents data: when an input is unknown (e.g. historical
 * liquidity, which no public endpoint returns), the result is flagged
 * `liquidityUnknown` instead of guessed.
 */

/** Days after launch at which survival is measured. */
export const SURVIVAL_DAYS = [1, 3, 7, 14, 30] as const;
export type SurvivalDay = (typeof SURVIVAL_DAYS)[number];

/** Minimum cohort size before a survival % is treated as meaningful. */
export const MIN_COHORT_N = 10;

export type Strictness = "strict" | "standard" | "lenient";

export interface Thresholds {
  /** Minimum pool liquidity (reserve) in USD. */
  minLiquidityUsd: number;
  /** Minimum 24h (or that day's) volume in USD. */
  minVolumeUsd: number;
  /** Minimum price retained vs launch price (0.10 = down at most 90%). */
  minPriceRetention: number;
}

export const THRESHOLDS: Record<Strictness, Thresholds> = {
  strict: { minLiquidityUsd: 25_000, minVolumeUsd: 5_000, minPriceRetention: 0.25 },
  standard: { minLiquidityUsd: 5_000, minVolumeUsd: 1_000, minPriceRetention: 0.1 },
  lenient: { minLiquidityUsd: 1_000, minVolumeUsd: 100, minPriceRetention: 0.01 },
};

export const STRICTNESS_LABELS: Record<Strictness, string> = {
  strict: "Strict",
  standard: "Standard",
  lenient: "Lenient",
};

/**
 * One observation of a pool at a point in time.
 * `liquidityUsd` is null when the source did not report a reserve
 * (GeckoTerminal returns reserve_in_usd: null for many fresh pools, and
 * historical liquidity is not available from any public endpoint).
 */
export interface PoolObservation {
  liquidityUsd: number | null;
  /** Volume in USD over the observed window (24h, or one daily candle). */
  volumeUsd: number | null;
  /** Price now (or candle close) divided by launch price. Null if unknown. */
  priceRetention: number | null;
}

export interface AliveCheck {
  alive: boolean;
  /** True when the liquidity leg could not be checked (unknown, not zero). */
  liquidityUnknown: boolean;
  failedLegs: Array<"liquidity" | "volume" | "price">;
}

/**
 * Alive at an observation: liquidity >= threshold AND volume >= threshold
 * AND price retention >= threshold. A null leg is treated as "unknown":
 * it cannot fail the check, but the result is flagged so the UI can say
 * "liquidity unknown" instead of pretending it passed cleanly.
 */
export function isAlive(obs: PoolObservation, t: Thresholds): AliveCheck {
  const failedLegs: AliveCheck["failedLegs"] = [];
  if (obs.liquidityUsd !== null && obs.liquidityUsd < t.minLiquidityUsd) {
    failedLegs.push("liquidity");
  }
  if (obs.volumeUsd !== null && obs.volumeUsd < t.minVolumeUsd) {
    failedLegs.push("volume");
  } else if (obs.volumeUsd === null) {
    // No volume reported at all: treat as failed volume — a pool with no
    // observable trades is not demonstrably alive.
    failedLegs.push("volume");
  }
  if (obs.priceRetention !== null && obs.priceRetention < t.minPriceRetention) {
    failedLegs.push("price");
  }
  return {
    alive: failedLegs.length === 0,
    liquidityUnknown: obs.liquidityUsd === null,
    failedLegs,
  };
}

export type Verdict = "ALIVE" | "ON LIFE SUPPORT" | "DEAD";

export type CauseOfDeath =
  | "liquidity-pulled"
  | "volume-dried-up"
  | "price-collapse"
  | "stillborn";

export const CAUSE_LABELS: Record<CauseOfDeath, string> = {
  "liquidity-pulled": "Liquidity pulled",
  "volume-dried-up": "Volume dried up",
  "price-collapse": "Price collapse",
  stillborn: "Stillborn — never traded",
};

export interface VerdictResult {
  verdict: Verdict;
  causes: CauseOfDeath[];
  /** Which threshold set produced this verdict. */
  strictness: Strictness;
  /** True when liquidity was unknown at verdict time. */
  liquidityUnknown: boolean;
}

/**
 * Verdict from the latest observation:
 * - ALIVE: passes the Standard thresholds.
 * - ON LIFE SUPPORT: fails Standard but passes Lenient.
 * - DEAD: fails even Lenient.
 * Cause tags are derived from whichever Lenient legs failed (plus
 * "stillborn" when the pool never recorded meaningful volume at all).
 */
export function verdictFor(
  obs: PoolObservation,
  strictness: Strictness = "standard",
): VerdictResult {
  const t = THRESHOLDS[strictness];
  const lenient = THRESHOLDS.lenient;
  const std = isAlive(obs, t);
  const causes: CauseOfDeath[] = [];
  if (std.alive) {
    return { verdict: "ALIVE", causes, strictness, liquidityUnknown: std.liquidityUnknown };
  }
  const len = isAlive(obs, lenient);
  if (len.alive) {
    return {
      verdict: "ON LIFE SUPPORT",
      causes,
      strictness,
      liquidityUnknown: std.liquidityUnknown,
    };
  }
  if (obs.liquidityUsd !== null && obs.liquidityUsd < lenient.minLiquidityUsd) {
    causes.push("liquidity-pulled");
  }
  if (obs.volumeUsd === null || obs.volumeUsd < lenient.minVolumeUsd) {
    causes.push("volume-dried-up");
  }
  if (obs.priceRetention !== null && obs.priceRetention < lenient.minPriceRetention) {
    causes.push("price-collapse");
  }
  // Never traded at all (no volume ever observed and no liquidity): stillborn.
  if (
    (obs.volumeUsd === null || obs.volumeUsd === 0) &&
    (obs.liquidityUsd === null || obs.liquidityUsd === 0)
  ) {
    causes.unshift("stillborn");
  }
  return { verdict: "DEAD", causes, strictness, liquidityUnknown: std.liquidityUnknown };
}

/** Whole days between two dates (floor). */
export function ageDays(createdAt: string, at: Date = new Date()): number {
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return 0;
  return Math.max(0, Math.floor((at.getTime() - created) / 86_400_000));
}

/** UTC calendar day (YYYY-MM-DD) of a timestamp — cohort key. */
export function cohortDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return d.toISOString().slice(0, 10);
}

export interface CohortPoint {
  day: SurvivalDay;
  /** Share of the cohort alive at this day (0..1), null when not measurable. */
  survival: number | null;
  /** Number of cohort pools old enough to be measured at this day. */
  n: number;
}

export interface CohortInput {
  /** Pools in the cohort, each with its age and alive-at-day-N status. */
  pools: Array<{
    ageDays: number;
    /** alive[day] — true/false when measurable, undefined when the pool is too young. */
    aliveAt: Partial<Record<SurvivalDay, boolean>>;
  }>;
}

/**
 * Survival curve for one cohort. A day is only measured over pools old
 * enough to have reached it; days with n < MIN_COHORT_N are still
 * reported (n is always shown) so the UI can flag low confidence.
 */
export function survivalCurve(input: CohortInput): CohortPoint[] {
  return SURVIVAL_DAYS.map((day) => {
    const eligible = input.pools.filter(
      (p) => p.ageDays >= day && p.aliveAt[day] !== undefined,
    );
    if (eligible.length === 0) return { day, survival: null, n: 0 };
    const alive = eligible.filter((p) => p.aliveAt[day]).length;
    return { day, survival: alive / eligible.length, n: eligible.length };
  });
}

/**
 * Median of a list of numbers (null when empty). Lifespans of pools that
 * are still alive are censored at their current age — callers must pass
 * the censored value and mark it; this helper is purely arithmetic.
 */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Percentile rank of `value` within `population` (0..100). */
export function percentileRank(value: number, population: number[]): number | null {
  if (population.length === 0) return null;
  const below = population.filter((v) => v < value).length;
  return (below / population.length) * 100;
}

/** Format helpers — tabular numerals are enforced in CSS. */
export function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

export function fmtPct(ratio: number | null | undefined, digits = 1): string {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

/**
 * Price formatting for token prices, which are usually far below $1.
 * fmtUsd would render $0.00001745 as "$0", so prices get significant
 * figures instead: $0.00001745, $0.0123, $1.23, $1,234.56.
 */
export function fmtPriceUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  if (abs === 0) return "$0";
  if (abs >= 1000) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (abs >= 1) return `$${n.toFixed(2)}`;
  if (abs >= 0.01) return `$${n.toFixed(4)}`;
  // Tiny prices: keep up to 4 significant figures (0.00001745 ->
  // $0.00001745), trimming the padding zeros toFixed adds.
  const decimals = Math.min(12, Math.max(2, -Math.floor(Math.log10(abs)) + 3));
  return `$${n.toFixed(decimals).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}`;
}

/**
 * 24h change, in percentage points as the API reports it
 * (e.g. -5.2 means -5.2%, not a ratio). Always signed when known.
 */
export function fmtChangePct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return "—";
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

/** Relative age from an ISO timestamp: "12m", "3h", "2d". "—" when unknown/invalid. */
export function fmtAge(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const diffMs = now.getTime() - t;
  if (diffMs < 0) return "—";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "0m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
