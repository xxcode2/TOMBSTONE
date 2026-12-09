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

**Launch price** is the close of the pool's first daily OHLCV candle.
For pools first seen by the snapshot job, it is the first observed
price.

## Survival curve

Share of a cohort alive at day 1, 3, 7, 14, 30. A day is measured
only over pools old enough to have reached it. Every point shows n.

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

## Sample-size policy

Cohorts with n < 10 are flagged **low confidence** everywhere and are
excluded from "safest/deadliest" rankings. n is always displayed.

## Data sources and refresh

- Pool/token/OHLCV data: GeckoTerminal public API (no key) by default;
  CoinGecko Pro onchain API when `COINGECKO_API_KEY` is set. See
  `docs/API_NOTES.md` for the verified endpoint list and limits.
- Fresh pools: live, cached 45s. Trending: live, cached 60s.
- Cohorts: computed from the snapshot store, seeded by
  `scripts/backfill.ts` and refreshed by the daily snapshot cron
  (`/api/cron/snapshot`, 02:00 UTC). The store accumulates pools over
  time; early in the project, older survival days have small n and
  say so.
- Public-tier limits that affect the numbers: list pagination stops
  at page 10 (~200 newest pools); top holders and security flags
  require an API key and are shown as unavailable, not estimated.

## Attribution

All data: CoinGecko (GeckoTerminal). "Data by CoinGecko" appears on
every screen that shows their data and on every generated share card.
