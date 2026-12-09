/**
 * Zod schemas for GeckoTerminal (public, no key) responses.
 * Verified live 2026-12-09 against:
 *   GET /networks/solana/new_pools
 *   GET /networks/solana/trending_pools
 *   GET /networks/solana/dexes
 *   GET /networks/solana/dexes/{dex}/pools
 *   GET /networks/solana/pools/{address}
 *   GET /networks/solana/pools/{address}/ohlcv/day
 *   GET /networks/solana/tokens/{address}
 *   GET /networks/solana/tokens/{address}/info
 *   GET /networks/solana/tokens/{address}/pools
 *   GET /networks/solana/pools/{address}/trades
 * NOT available on the public tier (verified 401):
 *   GET /networks/solana/tokens/{address}/top_holders  (needs API key)
 *   GET /networks/solana/tokens/{address}/trades  (Analyst+; 401/404
 *     on the public tier — the live-trades fallback is the token's main
 *     pool's /trades, which IS public)
 * Token info DOES return holder data on the public tier (verified live
 * 2026-12-09 for USDC): holders.count + distribution_percentage
 * {top_10, 11_20, 21_40, rest}. Some tokens have no info record at all
 * (BONK: /info and /pools both 404, verified twice) — callers must
 * treat a missing info record as "unknown", never as zero holders.
 * Pagination beyond page 10 on list endpoints returns 401 on the public
 * tier ("Upgrade to Analyst plan or above"). See docs/API_NOTES.md.
 */
import { z } from "zod";

/** GeckoTerminal encodes most numbers as strings; nulls are common. */
export const numOrNull = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((v) => {
    if (v === null || v === undefined) return null;
    const n = typeof v === "string" ? Number(v) : v;
    return Number.isFinite(n) ? n : null;
  });

const txBucket = z
  .object({
    buys: z.number().nullable().optional(),
    sells: z.number().nullable().optional(),
    buyers: z.number().nullable().optional(),
    sellers: z.number().nullable().optional(),
  })
  .passthrough()
  .optional();

const windows = ["m5", "m15", "m30", "h1", "h6", "h24"] as const;

function windowMap<T extends z.ZodTypeAny>(value: T) {
  return z
    .object(
      Object.fromEntries(windows.map((w) => [w, value.optional()])) as unknown as Record<
        (typeof windows)[number],
        T
      >,
    )
    .partial()
    .optional();
}

export const poolAttributesSchema = z
  .object({
    address: z.string(),
    name: z.string().nullable().optional(),
    pool_created_at: z.string().nullable().optional(),
    base_token_price_usd: numOrNull.optional(),
    quote_token_price_usd: numOrNull.optional(),
    fdv_usd: numOrNull.optional(),
    market_cap_usd: numOrNull.optional(),
    reserve_in_usd: numOrNull.optional(),
    price_change_percentage: windowMap(numOrNull).optional(),
    volume_usd: windowMap(numOrNull).optional(),
    transactions: z
      .object(
        Object.fromEntries(windows.map((w) => [w, txBucket])) as Record<
          (typeof windows)[number],
          typeof txBucket
        >,
      )
      .partial()
      .optional(),
  })
  .passthrough();

export const poolSchema = z.object({
  id: z.string(),
  type: z.string().optional(),
  attributes: poolAttributesSchema,
  relationships: z
    .object({
      base_token: z
        .object({ data: z.object({ id: z.string() }).nullable() })
        .optional(),
      quote_token: z
        .object({ data: z.object({ id: z.string() }).nullable() })
        .optional(),
      dex: z
        .object({ data: z.object({ id: z.string() }).nullable() })
        .optional(),
    })
    .passthrough()
    .optional(),
});

export const poolListResponseSchema = z.object({
  data: z.array(poolSchema),
  meta: z.object({ page: z.unknown().optional() }).passthrough().optional(),
});

export const ohlcvResponseSchema = z.object({
  data: z.object({
    attributes: z.object({
      ohlcv_list: z.array(
        z.tuple([
          z.number(), // unix timestamp
          z.number(), // open
          z.number(), // high
          z.number(), // low
          z.number(), // close
          z.number(), // volume usd
        ]),
      ),
    }),
  }),
});

export type OhlcvCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
};

export function parseOhlcv(raw: unknown): OhlcvCandle[] {
  const parsed = ohlcvResponseSchema.parse(raw);
  // The API returns candles newest-first; every consumer in this app
  // treats index 0 as launch (oldest), so sort ascending by time here.
  return parsed.data.attributes.ohlcv_list
    .map(([time, open, high, low, close, volumeUsd]) => ({
      time,
      open,
      high,
      low,
      close,
      volumeUsd,
    }))
    .sort((a, b) => a.time - b.time);
}

export const tokenAttributesSchema = z
  .object({
    address: z.string(),
    name: z.string().nullable().optional(),
    symbol: z.string().nullable().optional(),
    decimals: z.number().nullable().optional(),
    image_url: z.string().nullable().optional(),
    coingecko_coin_id: z.string().nullable().optional(),
    total_supply: numOrNull.optional(),
    price_usd: numOrNull.optional(),
    fdv_usd: numOrNull.optional(),
    market_cap_usd: numOrNull.optional(),
    total_reserve_in_usd: numOrNull.optional(),
    volume_usd: windowMap(numOrNull).optional(),
    launchpad_details: z.object({}).passthrough().nullable().optional(),
  })
  .passthrough();

export const tokenResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    attributes: tokenAttributesSchema,
  }),
});

/** Response of GET /networks/{network}/tokens/multi/{addresses}:
 * one token object per address, each with an image_url when known. */
export const tokenListResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: tokenAttributesSchema,
    }),
  ),
});

export const tokenInfoAttributesSchema = z
  .object({
    name: z.string().nullable().optional(),
    symbol: z.string().nullable().optional(),
    image_url: z.string().nullable().optional(),
    websites: z.array(z.string()).nullable().optional(),
    discord_url: z.string().nullable().optional(),
    telegram_handle: z.string().nullable().optional(),
    twitter_handle: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    // Trust + security fields, from the same info record. Verified
    // live on the PUBLIC tier (USDC 2026-12-09): gt_score 79.2,
    // mint_authority "yes", freeze_authority "yes",
    // is_honeypot "unknown". The *_authority / is_honeypot values are
    // the strings "yes" / "no" / "unknown" — never booleans.
    gt_score: z.number().nullable().optional(),
    gt_score_details: z
      .object({
        pool: z.number().nullable().optional(),
        transaction: z.number().nullable().optional(),
        creation: z.number().nullable().optional(),
        info: z.number().nullable().optional(),
        holders: z.number().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
    gt_verified: z.boolean().nullable().optional(),
    mint_authority: z.string().nullable().optional(),
    freeze_authority: z.string().nullable().optional(),
    is_honeypot: z.string().nullable().optional(),
    // Holder count + supply split. Verified live on the PUBLIC tier
    // (USDC 2026-12-09). Absent when the token has no info record.
    holders: z
      .object({
        count: z.number().nullable().optional(),
        distribution_percentage: z
          .object({
            top_10: numOrNull.optional(),
            "11_20": numOrNull.optional(),
            "21_40": numOrNull.optional(),
            rest: numOrNull.optional(),
          })
          .passthrough()
          .nullable()
          .optional(),
        last_updated: z.string().nullable().optional(),
      })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();

export const tokenInfoResponseSchema = z.object({
  data: z.object({
    id: z.string(),
    attributes: tokenInfoAttributesSchema,
  }),
});

export const dexSchema = z.object({
  id: z.string(),
  attributes: z.object({ name: z.string() }).passthrough(),
});

export const dexListResponseSchema = z.object({
  data: z.array(dexSchema),
});

/**
 * Trade (swap) objects, from GET /networks/solana/pools/{address}/trades
 * and GET /networks/solana/tokens/{address}/trades. Shape verified live
 * 2026-12-09 against a real pool-trades payload (LIANG/SOL pool):
 * `kind` is buy/sell relative to the pool's base token; from/to amounts
 * and prices follow from_token/to_token. price_*_in_usd are long decimal
 * strings, hence numOrNull.
 */
export const tradeAttributesSchema = z
  .object({
    block_number: z.number().nullable().optional(),
    block_timestamp: z.string(),
    tx_hash: z.string(),
    tx_from_address: z.string().nullable().optional(),
    kind: z.enum(["buy", "sell"]).nullable().optional(),
    from_token_address: z.string().nullable().optional(),
    to_token_address: z.string().nullable().optional(),
    from_token_amount: numOrNull.optional(),
    to_token_amount: numOrNull.optional(),
    price_from_in_usd: numOrNull.optional(),
    price_to_in_usd: numOrNull.optional(),
    volume_in_usd: numOrNull.optional(),
    is_anomalous: z.boolean().nullable().optional(),
  })
  .passthrough();

export const tradeSchema = z.object({
  id: z.string(),
  type: z.string().optional(),
  attributes: tradeAttributesSchema,
});

export const tradesResponseSchema = z.object({
  data: z.array(tradeSchema),
});

export type PoolApiObject = z.infer<typeof poolSchema>;
export type TokenApiObject = z.infer<typeof tokenResponseSchema>["data"];
export type TradeApiObject = z.infer<typeof tradeSchema>;
