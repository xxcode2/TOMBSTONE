# TOMBSTONE — Methodology

## Cohort

A **cohort** is the set of tokens whose first pool was created on a
given UTC day, grouped by launchpad/DEX (the `dex` id on the pool
object, e.g. `pumpswap`, `raydium`, `meteora`). "First pool" is the
earliest pool GeckoTerminal reports for the token.

## Alive at day N

A pool is **alive at day N** (N ∈ 1, 3, 7, 14, 30) when, at that age,
all three hold:

| | Strict | Standard (default) | Lenient |
|---|---|---|---|
| Pool liquidity (reserve) | ≥ $25,000 | ≥ $5,000 | ≥ $1,000 |
| Volume (24h, or that day's candle) | ≥ $5,000 | ≥ $1,000 | ≥ $100 |
| Price retained vs launch | ≥ 25% | ≥ 10% | ≥ 1% |

The strictness control on the Graveyard recomputes every chart from
the same underlying observations.

**Important limitation — historical liquidity.** No public CoinGecko /
GeckoTerminal endpoint returns past liquidity. For day N in the past,
the liquidity leg cannot be checked, so day-N status is decided by
the volume + price legs from that day's OHLCV candle, and the result
is marked "liquidity unknown". The liquidity leg is applied in full
only to the latest observation (where `reserve_in_usd` is reported).
When the source returns no reserve at all, liquidity is "unknown",
never zero.

**Launch price** is the close of the pool's first daily OHLCV candle
in the returned window. The API returns at most ~183 days of daily
candles (verified live), so for pools older than that window the
earliest candle is not the true launch candle — and day-N status is
only measurable when the candle for that day is inside the window.
Pools whose early days fall outside the window simply do not
contribute day-N points; nothing is estimated for them.

## Survival curve

Share of a cohort alive at day 1, 3, 7, 14, 30. A day is measured
only over pools old enough to have reached it. Every point shows n.

## How survival is measured (enrichment)

Day-N status needs that day's OHLCV candle, and the API returns at
most ~183 days of candles — so a pool only contributes day-N points
when it is at least N days old *and* its day-N date falls inside the
183-day window. Pools are therefore enriched with OHLCV in
measurability order, per DEX: pools aged 30–180 days first
(measurable for every survival day), then 7–30 days, then 180–213
days, then anything else; top by reserve inside each band, plus the
newest eligible pools so recent cohorts stay measurable. Top by
reserve alone would pick mostly 200+ day-old pools whose early days
fell out of the OHLCV window — they would contribute zero points.

On the Pro/Analyst tier the sample is widened with the CoinGecko
Pools Megafilter (`pool_created_hour_min/max` age windows of ~1–3,
~6–8, ~13–15 and ~29–32 days, reserve ≥ $100): the only endpoint
that can fetch pools that are actually 7/14/30 days old. Without a
key the same enrichment runs narrower (top 2 + newest 1 per DEX) to
fit the public 30 req/min budget. Cohort rows cover the last 31 days
(a cohort must be ~30 days old before its day-30 point exists).

## Verdicts (autopsy, latest observation, Standard thresholds)

- **ALIVE** — passes Standard.
- **ON LIFE SUPPORT** — fails Standard but passes Lenient.
- **DEAD** — fails even Lenient.

Cause-of-death tags are derived from the failed Lenient legs:
liquidity pulled (reserve < $1,000), volume dried up (volume <
$100/day), price collapse (retained < 1% of launch). A pool that never
recorded volume or liquidity is tagged **stillborn**.

## Lifespan

Days from pool creation to the first day failing Lenient (death day),
or current age if still passing (censored — shown as "alive N days
and counting"). Median lifespan is the median over the cohort,
counting censored pools at their current age.

## Top gainers 24h

No dedicated top-gainers endpoint exists on the public GeckoTerminal
API (verified 2026-12-09: `/top_pools` 404s; `/pools` only sorts by
h24 volume / tx count). The list is derived live instead: the union of
the trending list (20 pools) and the fresh list (page 1, 20 pools),
deduped by pool address, keeping only pools with a reported 24h price
change and 24h volume of at least $100 (below that, a +2000% move on
cents of volume is noise), ranked by 24h price change
descending, top 20. Pools with no reported change are excluded — never
treated as 0%. The CoinGecko `/coins/top_gainers_losers` endpoint is
not used: it covers listed coins only, not onchain long-tail pools.

## Top losers 24h

Same source and rules as Top gainers 24h (union of trending + fresh,
dedupe, reported 24h change only, 24h volume ≥ $100), ranked by 24h
price change **ascending** — most negative first, top 20.

## Token icons

Pool objects carry no image. Logos come from one batched call per
table render — `GET /networks/solana/tokens/multi/{comma-separated
addresses}` (verified 2026-12-09 on the public tier: 200, `image_url`
present for every returned token; the plain `/tokens/{comma}` form
404s — the `/multi/` path segment is required). The lookup is cached
10 minutes, capped at 8s, and best-effort: when it fails or a token
has no logo, the table shows the initials tile. No image URL is ever
guessed.

## Sample-size policy

Cohorts with n < 10 are flagged **low confidence** everywhere and are
excluded from "safest/deadliest" rankings. n is always displayed.

## Data sources and refresh

- Pool/token/OHLCV data: GeckoTerminal public API (no key) by default;
  CoinGecko Pro onchain API when `COINGECKO_API_KEY` is set. See
  `docs/API_NOTES.md` for the verified endpoint list and limits.
- Fresh pools: live, cached 45s. Trending: live, cached 60s.
- Cohorts: computed live from the API on each load
  (`src/lib/coingecko/live.ts` — fresh pools + trending + top pools
  per DEX, plus Pro-tier Megafilter age windows, with OHLCV
  enrichment for prime-age pools — see "How survival is measured"
  above) and held in an in-memory cache for 3 minutes.
- **No database.** There are no stored snapshots, no history files,
  no cron jobs. Every number is fetched live; restart the server and
  everything is re-fetched. Same-day cohort comparison in the autopsy
  reads the same live dataset (peers launched the same day on the
  same DEX that happen to be in the current sample); when no peers
  are in the sample, or no peer has enough price history yet, the
  autopsy says so instead of comparing against an unrelated sample.
- Public-tier limits that affect the numbers: list pagination stops
  at page 10 (~200 newest pools); top holders and security flags
  require an API key and are shown as unavailable, not estimated.

## Attribution

All data: CoinGecko (GeckoTerminal). "Data by CoinGecko" appears on
every screen that shows their data and on every generated share card.
