# TOMBSTONE — API notes (verified live, 2026-12-09)

All endpoints were probed from this VM with `curl` before any client
code was written. Nothing below is copied from docs alone.

## No database, no stored data

TOMBSTONE keeps **no database, no files, no snapshots, no cron jobs**.
Every number on screen is fetched live from the API below and held
only in a module-level in-memory cache (TTL per endpoint class, see
`src/lib/coingecko/client.ts`). Restart the server and everything is
re-fetched. Where live data cannot answer a question (e.g. true
day-30 cohorts, same-day cohort peers), the UI says so instead of
falling back to stored data — there is nothing stored to fall back on.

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
| _Derived from trending + fresh lists_ | Top gainers 24h (change desc) and Top losers 24h (change asc), ranked by 24h price change (see `docs/METHODOLOGY.md`). |
| `GET /networks/solana/tokens/multi/{addresses}` | Real token logos for the tables: one batched call for up to 30 tokens, `image_url` per token (verified 2026-12-09: 200; the plain `/tokens/{comma}` form 404s). Best-effort, cached 10 min; initials tiles when missing. |
| `GET /networks/solana/dexes` | DEX list (raydium, orca, raydium-clmm, fluxbeam, meteora, dexlab, daos-fun, pumpswap, …). |
| `GET /networks/solana/dexes/{dex}/pools?page=N` | Established sample per DEX — sorted by reserve desc, includes pools days/weeks old. League table + retrospective cohorts. |
| `GET /networks/solana/pools/{address}` | Single pool: price, FDV, market cap, `reserve_in_usd`, volume windows, `pool_created_at`, dex via `relationships.dex.data.id`. |
| `GET /networks/solana/pools/{address}/ohlcv/day?aggregate=1&limit=N` | Daily candles `[ts, open, high, low, close, volumeUsd]` — price/volume history back to launch. Basis of retrospective survival. Verified: returns newest-first (we sort ascending), up to ~183 days even with `limit=365`; pools older than the window cannot contribute day-N points. |
| `GET /onchain/pools/megafilter?networks=solana&pool_created_hour_min=&pool_created_hour_max=&reserve_in_usd_min=&sort=` | **Pro/Analyst only.** Pools in a given AGE window (min/max pool age in hours) with a reserve floor — the only endpoint that fetches pools actually 7/14/30 days old. Verified 2026-12-09: both the all-networks and per-network paths answer 401 "API Key Missing" without a key (paths exist); on lower plans it is plan-restricted (error 10005). Used only when `COINGECKO_API_KEY` is set; without a key the call is never made and the dex-page path is used instead. |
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
- **Rate limit: 30 requests/minute.** The client enforces a sliding
  window (max 24 requests per rolling 60s, max 4 in flight), retries
  429/5xx with exponential backoff (429s wait ≥ 20s), coalesces
  identical in-flight calls, and caches per endpoint (new pools 45s,
  trending 60s, OHLCV 5min, token info 1h). The live dataset
  (`src/lib/coingecko/live.ts`) is cached in memory for 3 minutes.
- **Pro/Analyst tier: 500 requests/minute.** When a key is set the
  budget opens to 300 requests per rolling 60s with max 8 in flight,
  which funds the wider enrichment (up to ~70 OHLCV calls per dataset
  build: top 10 + newest 2 per DEX, plus 4 Megafilter age windows and
  dex pages 1–2). First-load time stays in the ~10–15s range instead
  of the ~30–48s the public budget forced.
- **No top-gainers endpoint (public tier).** `GET /networks/solana/top_pools` → **404**;
  `GET /networks/solana/pools?sort=h24_price_change_percentage` → **400** (allowed sorts:
  `h24_volume_usd_desc`, `h24_tx_count_desc` only). Top gainers are therefore derived live
  from trending + fresh pools (see `docs/METHODOLOGY.md`).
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
live API on the public tier, and this app keeps no history to
compensate. TOMBSTONE therefore uses one honest mechanism, documented
on `/methodology`:

**Retrospective OHLCV survival** — for pools per DEX (the
established sample), day-N status is derived from that day's candle
(volume + close vs launch close). Historical liquidity is
unobservable, so the liquidity leg is checked only at the latest
observation. Enrichment is prime-age ordered (30–180 days first —
measurable for every survival day inside the 183-day OHLCV window —
then 7–30, then 180–213 days), because top-by-reserve alone picks
mostly 200+ day-old pools whose early days fell out of the window
and contribute zero points; on the Pro tier the Megafilter age
windows (~1–3, ~6–8, ~13–15, ~29–32 days) fetch pools that are
actually that old. Same-day cohort comparison in the autopsy reads
the same live dataset (peers in the current sample), and says so
when no peer is in the sample.

## CoinGecko API usage (for the README / judges)

Every number on screen traces to one of the endpoints above. No
endpoint is called from the browser: all calls go through Next.js
Route Handlers (`src/app/api/*`), which proxy, validate (zod), cache,
and rate-limit. The key (when present) never leaves the server.

## What a CoinGecko Analyst key unlocks (now used where it matters)

- Unlimited pagination (full new_pools history → true day-30 cohorts
  without stored history). Dex lists now fetch pages 1–2 per DEX.
- Top holders (holder-concentration section of the autopsy).
- **Pools Megafilter age windows** — now the source of the 7/14/30-day
  cohorts (see above); without a key the app falls back to the
  dex-page path and narrower enrichment.
- Higher rate limits (larger OHLCV-enriched sample — up to ~70 pools
  per build — and faster loads).
- WebSocket streaming for the live ticker (currently polling — not
  yet wired in).
