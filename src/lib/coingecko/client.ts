/**
 * GeckoTerminal client (public tier, no key) with a clean swap path to the
 * CoinGecko Pro onchain API when COINGECKO_API_KEY is set.
 *
 * Verified limits (2026-12-09, live probes):
 * - Public GeckoTerminal: 30 requests/minute, list pagination capped at
 *   page 10 (401 beyond), top_holders endpoint requires a key (401).
 * - Pro onchain API mirrors the same paths under
 *   https://pro-api.coingecko.com/api/v3/onchain/... with the
 *   x-cg-pro-api-key header. When a key is present we use it, which lifts
 *   the page cap and unlocks top holders.
 *
 * Protections: serialized requests with a minimum interval (rate budget),
 * retry with exponential backoff on 429/5xx, request coalescing for
 * identical in-flight calls, and a per-endpoint in-memory TTL cache.
 * Nothing here ever runs in the browser: only Next.js Route Handlers
 * import this module.
 */
import { z } from "zod";
import {
  dexListResponseSchema,
  ohlcvResponseSchema,
  parseOhlcv,
  poolListResponseSchema,
  poolSchema,
  tokenInfoResponseSchema,
  tokenResponseSchema,
  tradesResponseSchema,
  type OhlcvCandle,
  type PoolApiObject,
  type TradeApiObject,
} from "./schemas";

const PUBLIC_BASE = "https://api.geckoterminal.com/api/v2";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3/onchain";

export const NETWORK = "solana";
/** Public-tier page cap, verified live (401 past page 10). */
export const PUBLIC_MAX_PAGE = 10;
/** Public-tier rate limit: 30 req/min. Enforced in schedule() below
 * as a sliding window (see MAX_PER_WINDOW). */

function hasProKey(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY);
}

function baseUrl(): string {
  return hasProKey() ? PRO_BASE : PUBLIC_BASE;
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json" };
  if (hasProKey()) h["x-cg-pro-api-key"] = process.env.COINGECKO_API_KEY as string;
  return h;
}

/** Max page the current tier allows (unlimited with a Pro key). */
export function maxPage(): number {
  return hasProKey() ? 1000 : PUBLIC_MAX_PAGE;
}

export function dataSourceLabel(): string {
  return hasProKey() ? "CoinGecko Pro onchain API" : "GeckoTerminal public API";
}

// --- rate budget: sliding window + concurrency cap ----------------------
// Public tier: 30 req/min per IP. We stay under it with max 24 requests
// per rolling 60s and max 4 in flight, so live pages load in seconds
// instead of queueing one request every few seconds. 429s still back
// off hard (see fetchJson).
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 24;
const MAX_CONCURRENT = 4;
const requestTimes: number[] = [];
let inFlight = 0;
const waiters: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (requestTimes.length > 0 && requestTimes[0] <= now - WINDOW_MS) {
      requestTimes.shift();
    }
    if (requestTimes.length < MAX_PER_WINDOW && inFlight < MAX_CONCURRENT) {
      requestTimes.push(now);
      inFlight += 1;
      return;
    }
    const oldest = requestTimes[0] ?? now;
    const waitMs =
      inFlight >= MAX_CONCURRENT
        ? 250
        : Math.max(0, oldest + WINDOW_MS - now);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        const i = waiters.indexOf(resolve);
        if (i >= 0) waiters.splice(i, 1);
        resolve();
      }, Math.max(waitMs, 50));
      waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

function releaseSlot(): void {
  inFlight = Math.max(0, inFlight - 1);
  const next = waiters.shift();
  if (next) next();
}

function schedule<T>(fn: () => Promise<T>): Promise<T> {
  return (async () => {
    await acquireSlot();
    try {
      return await fn();
    } finally {
      releaseSlot();
    }
  })();
}

// --- in-memory cache + coalescing ----------------------------------------
type CacheEntry = { expires: number; value: unknown };
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

const TTL_MS: Record<string, number> = {
  new_pools: 45_000,
  trending: 60_000,
  dex_pools: 300_000,
  dexes: 3_600_000,
  pool: 60_000,
  ohlcv: 300_000,
  token: 300_000,
  token_info: 3_600_000,
  token_pools: 300_000,
  // Trades refresh fast (the autopsy panel polls every 10s) but the
  // upstream calls still go through the shared rate budget + coalescing,
  // so many viewers of one token share a single upstream fetch.
  trades: 10_000,
};

async function fetchJson(url: string, attempts = 5): Promise<unknown> {
  let delay = 5000;
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (res.ok) return (await res.json()) as unknown;
    if (res.status === 429 || res.status >= 500) {
      // 429s from the public tier can persist for a while; back off hard.
      const retryAfter = Number(res.headers.get("retry-after") ?? 0);
      const wait =
        res.status === 429
          ? Math.max(retryAfter > 0 ? retryAfter * 1000 : 0, 20_000, delay)
          : delay;
      await new Promise((r) => setTimeout(r, wait + Math.random() * 1000));
      delay *= 2;
      continue;
    }
    // 4xx other than 429: surface the body for diagnosis, do not retry.
    const body = await res.text().catch(() => "");
    throw new GeckoTerminalError(res.status, url, body.slice(0, 300));
  }
  throw new GeckoTerminalError(429, url, "rate limited after retries");
}

export class GeckoTerminalError extends Error {
  constructor(
    public status: number,
    public url: string,
    public body: string,
  ) {
    super(`GeckoTerminal ${status} for ${url}: ${body}`);
    this.name = "GeckoTerminalError";
  }
}

async function cached<T>(key: string, ttlKey: string, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as T;
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;
  const p = schedule(fn).then((value) => {
    cache.set(key, { expires: Date.now() + TTL_MS[ttlKey], value });
    inflight.delete(key);
    return value;
  });
  inflight.set(key, p);
  p.catch(() => inflight.delete(key));
  return p;
}

function qs(params: Record<string, string | number | undefined>): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) s.set(k, String(v));
  }
  const out = s.toString();
  return out ? `?${out}` : "";
}

// --- typed endpoints ------------------------------------------------------

export async function getNewPools(page = 1): Promise<PoolApiObject[]> {
  const url = `${baseUrl()}/networks/${NETWORK}/new_pools${qs({ page: Math.min(page, maxPage()) })}`;
  return cached(`new_pools:${page}`, "new_pools", async () => {
    const raw = await fetchJson(url);
    return poolListResponseSchema.parse(raw).data;
  });
}

export async function getTrendingPools(): Promise<PoolApiObject[]> {
  const url = `${baseUrl()}/networks/${NETWORK}/trending_pools`;
  return cached("trending", "trending", async () => {
    const raw = await fetchJson(url);
    return poolListResponseSchema.parse(raw).data;
  });
}

export async function getDexes(): Promise<Array<{ id: string; name: string }>> {
  const url = `${baseUrl()}/networks/${NETWORK}/dexes`;
  return cached("dexes", "dexes", async () => {
    const raw = await fetchJson(url);
    return dexListResponseSchema.parse(raw).data.map((d) => ({
      id: d.id,
      name: d.attributes.name,
    }));
  });
}

export async function getDexPools(dexId: string, page = 1): Promise<PoolApiObject[]> {
  const url = `${baseUrl()}/networks/${NETWORK}/dexes/${dexId}/pools${qs({ page: Math.min(page, maxPage()) })}`;
  return cached(`dex_pools:${dexId}:${page}`, "dex_pools", async () => {
    const raw = await fetchJson(url);
    return poolListResponseSchema.parse(raw).data;
  });
}

export async function getPool(poolAddress: string): Promise<PoolApiObject> {
  const url = `${baseUrl()}/networks/${NETWORK}/pools/${poolAddress}`;
  return cached(`pool:${poolAddress}`, "pool", async () => {
    const raw = await fetchJson(url);
    return zParseSinglePool(raw);
  });
}

function zParseSinglePool(raw: unknown): PoolApiObject {
  const parsed = zSinglePoolResponse.parse(raw);
  return parsed.data;
}

const zSinglePoolResponse = z.object({ data: poolSchema });

export async function getPoolOhlcv(
  poolAddress: string,
  opts: { aggregate?: number; limit?: number; currency?: string } = {},
): Promise<OhlcvCandle[]> {
  const { aggregate = 1, limit = 30, currency = "usd" } = opts;
  const url = `${baseUrl()}/networks/${NETWORK}/pools/${poolAddress}/ohlcv/day${qs({ aggregate, limit, currency })}`;
  return cached(`ohlcv:${poolAddress}:${aggregate}:${limit}`, "ohlcv", async () => {
    const raw = await fetchJson(url);
    ohlcvResponseSchema.parse(raw);
    return parseOhlcv(raw);
  });
}

export async function getToken(tokenAddress: string) {
  const url = `${baseUrl()}/networks/${NETWORK}/tokens/${tokenAddress}`;
  return cached(`token:${tokenAddress}`, "token", async () => {
    const raw = await fetchJson(url);
    return tokenResponseSchema.parse(raw).data;
  });
}

export async function getTokenInfo(tokenAddress: string) {
  const url = `${baseUrl()}/networks/${NETWORK}/tokens/${tokenAddress}/info`;
  return cached(`token_info:${tokenAddress}`, "token_info", async () => {
    const raw = await fetchJson(url);
    return tokenInfoResponseSchema.parse(raw).data;
  });
}

export async function getTokenPools(
  tokenAddress: string,
  page = 1,
): Promise<PoolApiObject[]> {
  const url = `${baseUrl()}/networks/${NETWORK}/tokens/${tokenAddress}/pools${qs({ page: Math.min(page, maxPage()) })}`;
  return cached(`token_pools:${tokenAddress}:${page}`, "token_pools", async () => {
    const raw = await fetchJson(url);
    return poolListResponseSchema.parse(raw).data;
  });
}

/**
 * Top holders — NOT available on the public tier (verified 401).
 * Returns null instead of throwing so callers show an honest empty state;
 * with a Pro key it is attempted for real.
 */
export async function getTopHolders(
  tokenAddress: string,
): Promise<unknown | null> {
  if (!hasProKey()) return null;
  const url = `${baseUrl()}/networks/${NETWORK}/tokens/${tokenAddress}/top_holders`;
  try {
    return await fetchJson(url);
  } catch {
    return null;
  }
}

// --- live trades ----------------------------------------------------------

export interface NormalizedTrade {
  txHash: string;
  side: "buy" | "sell";
  /** Price of the scanned token in USD at trade time. */
  priceUsd: number | null;
  /** Amount of the scanned token traded. */
  amount: number | null;
  volumeUsd: number | null;
  timestamp: string; // ISO
  wallet: string | null; // tx_from_address
}

/**
 * Map one raw trade to the scanned token's perspective. The side is
 * decided by the from/to ADDRESSES, not by `kind`: kind is relative
 * to the pool's base token, and the scanned token is often the quote
 * (e.g. USDC in the MONERO/USDC pool — a "buy" there pays USDC to buy
 * MONERO, i.e. the scanned token was SOLD at ~$1). Returns null for a
 * trade that does not involve the scanned token at all.
 */
export function normalizeTrade(
  t: TradeApiObject,
  tokenAddress: string,
): NormalizedTrade | null {
  const a = t.attributes;
  const addr = tokenAddress.toLowerCase();
  const fromAddr = a.from_token_address?.toLowerCase() ?? null;
  const toAddr = a.to_token_address?.toLowerCase() ?? null;
  let side: "buy" | "sell" | null = null;
  if (fromAddr === addr) side = "sell";
  else if (toAddr === addr) side = "buy";
  else if (a.kind && (fromAddr === null || toAddr === null)) side = a.kind;
  else return null;
  const isSell = side === "sell";
  return {
    txHash: a.tx_hash,
    side,
    priceUsd: isSell
      ? (a.price_from_in_usd ?? null)
      : (a.price_to_in_usd ?? null),
    amount: isSell
      ? (a.from_token_amount ?? null)
      : (a.to_token_amount ?? null),
    volumeUsd: a.volume_in_usd ?? null,
    timestamp: a.block_timestamp,
    wallet: a.tx_from_address ?? null,
  };
}

/**
 * Recent trades for a token, newest first (max 30).
 *
 * Plan reality (verified live 2026-12-09):
 * - GET /tokens/{address}/trades is Analyst+ gated: 401/404 on the
 *   public tier. With a Pro key it is tried first (all pools at once).
 * - Fallback — also the only path on the public tier: trades of the
 *   token's main pool (highest reserve) via
 *   GET /pools/{pool}/trades?token={address}, which returned 200 with
 *   300 real trades on the public tier. Note the `token=` param does
 *   NOT flip `kind` to the scanned token — kind stays relative to the
 *   pool's base token, so normalizeTrade decides the side from the
 *   from/to addresses instead (verified live: a "buy" in the MONERO/USDC
 *   pool sells USDC at ~$1).
 * - No key present: the token-trades attempt is skipped entirely so the
 *   10s poll does not burn one rate-budget slot per refresh on a 401.
 * Returns an empty list (never throws for "no trades") when neither
 * path yields trades; callers show an honest empty state.
 */
export async function getTokenTrades(tokenAddress: string): Promise<{
  trades: NormalizedTrade[];
  scope: "token" | "pool";
  poolAddress: string | null;
  poolName: string | null;
  endpoint: string;
}> {
  const tokenEndpoint = `/networks/${NETWORK}/tokens/${tokenAddress}/trades`;
  return cached(`trades:${tokenAddress}`, "trades", async () => {
    if (hasProKey()) {
      try {
        const raw = await fetchJson(`${baseUrl()}${tokenEndpoint}`);
        const parsed = tradesResponseSchema.parse(raw);
        return {
          trades: parsed.data
            .map((t) => normalizeTrade(t, tokenAddress))
            .filter((t): t is NormalizedTrade => t !== null)
            .slice(0, 30),
          scope: "token" as const,
          poolAddress: null,
          poolName: null,
          endpoint: `/onchain${tokenEndpoint}`,
        };
      } catch {
        // Fall through to the main-pool fallback below.
      }
    }
    const pools = await getTokenPools(tokenAddress).catch(() => []);
    const sorted = [...pools].sort(
      (a, b) => (b.attributes.reserve_in_usd ?? 0) - (a.attributes.reserve_in_usd ?? 0),
    );
    const main = sorted[0];
    if (!main) {
      return {
        trades: [],
        scope: "pool" as const,
        poolAddress: null,
        poolName: null,
        endpoint: `/onchain${tokenEndpoint}`,
      };
    }
    const poolEndpoint = `/networks/${NETWORK}/pools/${main.attributes.address}/trades?token=${tokenAddress}`;
    const raw = await fetchJson(`${baseUrl()}${poolEndpoint}`);
    const parsed = tradesResponseSchema.parse(raw);
    return {
      trades: parsed.data
        .map((t) => normalizeTrade(t, tokenAddress))
        .filter((t): t is NormalizedTrade => t !== null)
        .slice(0, 30),
      scope: "pool" as const,
      poolAddress: main.attributes.address,
      poolName: main.attributes.name ?? null,
      endpoint: `/onchain${poolEndpoint}`,
    };
  });
}
