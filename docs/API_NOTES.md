# TOMBSTONE — API notes (verified live, 2026-12-09)

All endpoints were probed from this VM with `curl` before any client
code was written. Nothing below is copied from docs alone.

## Data source

- **Default (no key): GeckoTerminal public API**
  `https://api.geckoterminal.com/api/v2`
- **With `COINGECKO_API_KEY` set: CoinGecko Pro onchain API**
  `https://pro-api.coingecko.com/api/v3/onchain` with header
  `x-cg-pro-api-key`. Same paths and response shapes (the onchain API
  mirrors GeckoTerminal). The swap is automatic in
  `src/lib/coingecko/client.ts`.
- Solana network id: `solana`.

## Verified endpoints (HTTP 200, real payloads)

| Endpoint | Powers |
|---|---|
| `GET /networks/solana/new_pools?page=N` | Live ticker, fresh-cohort stats. Sorted by creation desc, 20/page. |
| `GET /networks/solana/trending_pools` | "Notable survivors" strip. Top pools by volume. |
| `GET /networks/solana/dexes` | DEX list (raydium, orca, raydium-clmm, fluxbeam, meteora, dexlab, daos-fun, pumpswap, …). |
| `GET /networks/solana/dexes/{dex}/pools?page=N` | Established sample per DEX — sorted by reserve desc, includes pools days/weeks old. League table + retrospective cohorts. |
| `GET /networks/solana/pools/{address}` | Single pool: price, FDV, market cap, `reserve_in_usd`, volume windows, `pool_created_at`, dex via `relationships.dex.data.id`. |
| `GET /networks/solana/pools/{address}/ohlcv/day?aggregate=1&limit=N` | Daily candles `[ts, open, high, low, close, volumeUsd]` — price/volume history back to launch. Basis of retrospective survival. |
| `GET /networks/solana/tokens/{address}` | Token identity: name, symbol, decimals, image, price, FDV, `total_reserve_in_usd`, 24h volume, `launchpad_details`. |
| `GET /networks/solana/tokens/{address}/info` | Websites, Discord/Telegram/Twitter, description. |
| `GET /networks/solana/tokens/{address}/pools` | All pools for a token (autopsy pool picker). |

## Verified limits (public tier)

- **Pagination cap: page 10.** `new_pools?page=11` and
  `dexes/{dex}/pools?page=11` return **401**
  `{"status":"401","title":"Your request exceeds the allowed max number
  for page (10). Upgrade to Analyst plan or above…"}`. So the public
  tier exposes only the ~200 newest pools (~3 minutes of Solana
  launches at the observed rate) and the top ~200 pools per DEX.
- **Rate limit: 30 requests/minute.** The client serializes requests
  with a 2.1s minimum interval, retries 429/5xx with exponential
  backoff, coalesces identical in-flight calls, and caches per
  endpoint (new pools 45s, trending 60s, OHLCV 5min, token info 1h).
- **Top holders: 401 on public tier.**
  `GET /networks/solana/tokens/{address}/top_holders` requires an API
  key. The autopsy therefore reports holder concentration as
  explicitly unavailable instead of inventing it.
- **No security-flags endpoint on the public tier.** Same treatment.
- **`reserve_in_usd` is null for many fresh pools.** Treated as
  "liquidity unknown", never as zero.

## Consequences for the methodology

Because only ~200 newest pools are visible live, true launch cohorts
(day-30 survival of a given day's launches) cannot be read off the
live API on the public tier. TOMBSTONE therefore uses two honest
mechanisms, both documented on `/methodology`:

1. **Snapshot accumulation** — the daily cron + backfill record every
   pool seen; cohorts build over time and the store ships seeded.
2. **Retrospective OHLCV survival** — for any pool with daily candles,
   day-N status is derived from that day's candle (volume + close vs
   launch close). Historical liquidity is unobservable, so the
   liquidity leg is checked only at the latest observation.

## CoinGecko API usage (for the README / judges)

Every number on screen traces to one of the endpoints above. No
endpoint is called from the browser: all calls go through Next.js
Route Handlers (`src/app/api/*`), which proxy, validate (zod), cache,
and rate-limit. The key (when present) never leaves the server.

## What a CoinGecko Analyst key would unlock

- Unlimited pagination (full new_pools history → true day-30 cohorts
  without waiting for snapshots).
- Top holders (holder-concentration section of the autopsy).
- WebSocket streaming for the live ticker (currently polling).
- Higher rate limits (faster backfill).
