# TOMBSTONE — Every token leaves a record.

**The live survival index for Solana launchpads, plus a shareable
autopsy report card for any token.**

Solana launchpads mint thousands of tokens a day, and almost nobody
knows the real base rate: how many survive a week or a month, and
which launchpads are better or worse. TOMBSTONE follows launch
cohorts and publishes the survival numbers, then turns any single
token into a shareable "autopsy" that compares it with its cohort.

Built for the **Superteam Earn × CoinGecko API hackathon**, track
**Long Tail: Analytics, Data & Media**. Built from 1 Dec 2026 with no
pre-existing code.

> **Live demo:** _(add Vercel URL after deploy)_
> **Demo video (3 min):** _(add link)_

## What it is

- **/** — Live overview: fresh-pool ticker, headline survival stats,
  mini survival curve, paste-an-address autopsy input.
- **/graveyard** — Cohort dashboard: survival curves per launchpad,
  cohort heatmap (day 1/3/7/14/30), launchpad league table with n
  always shown, strictness control (Strict/Standard/Lenient), CSV export.
- **/autopsy/[address]** — Token autopsy: identity, age, liquidity +
  volume timeline, price vs cohort median, cohort percentile, verdict
  (ALIVE / ON LIFE SUPPORT / DEAD) with cause-of-death tags, and a
  downloadable Tombstone Card (PNG via `/api/card/[address]`).
- **/wallet** — Wallet Pulse: read-only Solana wallet connect, per-
  holding pulse, portfolio health score.
- **/obituary** — Weekly auto-written data story (deterministic
  templates, no LLM), RSS at `/obituary/rss.xml`.
- **/embed** — Widget builder for writers (iframe + script snippets).
- **/methodology** — Exact definitions, thresholds, limitations.

## Quick start

```bash
git clone https://github.com/xxcode2/TOMBSTONE.git
cd TOMBSTONE
npm install
cp .env.example .env.local   # all values optional — see below
npm run backfill             # seed the snapshot store with real data
npm run dev                  # http://localhost:3000
```

The app runs fully **without any API key** (GeckoTerminal public
API). To lift the public-tier limits, add a CoinGecko API key:

```bash
# .env.local
COINGECKO_API_KEY=your_key_here
```

Other optional env vars: `SOLANA_RPC_URL`,
`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (snapshot
mirror), `CRON_SECRET` (protects `/api/cron/*`),
`NEXT_PUBLIC_SITE_URL`. See `.env.example`.

## How CoinGecko API is used

Every number on screen comes from the CoinGecko / GeckoTerminal API
or is computed from it — see `docs/API_NOTES.md` for the verified
endpoint list, response shapes, and limits. Summary:

| Endpoint | Powers |
|---|---|
| `GET /networks/solana/new_pools` | Live ticker, fresh-cohort stats |
| `GET /networks/solana/trending_pools` | Notable survivors |
| `GET /networks/solana/dexes` + `dexes/{dex}/pools` | Launchpad league table, retrospective cohorts |
| `GET /networks/solana/pools/{address}` | Pool price, liquidity, volume, DEX attribution |
| `GET /networks/solana/pools/{address}/ohlcv/day` | Price/volume history — retrospective day-N survival |
| `GET /networks/solana/tokens/{address}` (+ `/info`, `/pools`) | Autopsy identity, pools, links |

All calls are server-side through Next.js Route Handlers
(`src/app/api/*`) with zod validation, caching, request coalescing
and a rate-limit budget. The key never reaches the browser.

**Verified public-tier limits (2026-12-09):** list pagination caps
at page 10 (401 beyond); 30 req/min; top holders requires a key
(401). These shape the methodology — see below.

## How Solana is used

- **Onchain data is the core dataset:** Solana pool/token data from
  the CoinGecko onchain API (network id `solana`): pool creation
  times, DEX attribution, prices, liquidity, volumes, OHLCV.
- **Token addresses:** autopsy input validates base58 Solana mint
  addresses; every report is keyed by mint address.
- **Wallet connect:** `/wallet` connects read-only via the Solana
  wallet adapter (Phantom/Solflare) — no transactions, no signing.
  Holdings are read via public RPC `getTokenAccountsByOwner`.

## Architecture

```mermaid
flowchart TB
  subgraph sources["Data sources"]
    GT["GeckoTerminal public API\n(no key)"]
    CG["CoinGecko Pro onchain API\n(COINGECKO_API_KEY)"]
    RPC["Solana RPC\n(public mainnet)"]
  end
  subgraph server["Next.js server (Route Handlers)"]
    CL["lib/coingecko/client\nretry · cache · rate budget"]
    SV["lib/survival\ndefinitions · cohorts · verdict"]
    ST["lib/store/snapshots\nJSON store (+ optional Redis)"]
    API["/api/pools /api/cohorts\n/api/autopsy/* /api/card/*\n/api/cron/* /api/obituary"]
  end
  subgraph jobs["Jobs"]
    BF["scripts/backfill.ts\nseed last N days"]
    CR["Vercel Cron\nsnapshot daily · weekly obituary"]
  end
  subgraph ui["App Router pages"]
    L["/ landing"]
    G["/graveyard"]
    A["/autopsy/[address]"]
    W["/wallet"]
    O["/obituary · /embed · /methodology"]
  end
  GT --> CL
  CG --> CL
  CL --> API
  SV --> API
  ST --> API
  BF --> ST
  CR --> ST
  RPC --> W
  API --> ui
```

## Methodology (summary)

- **Cohort:** tokens whose first pool was created on a given UTC day,
  grouped by launchpad/DEX.
- **Alive at day N** (Standard): liquidity ≥ $5,000 **and** 24h volume
  ≥ $1,000 **and** price retained ≥ 10% of launch. Strict/Lenient
  variants on the Graveyard recompute all charts.
- **Verdict:** ALIVE (passes Standard), ON LIFE SUPPORT (passes only
  Lenient), DEAD (fails Lenient) — with cause tags (liquidity pulled,
  volume dried up, price collapse, stillborn).
- **Survival curve:** share alive at day 1/3/7/14/30, n always shown,
  n < 10 flagged low-confidence.
- Full definitions, thresholds and limitations: `/methodology` and
  `docs/METHODOLOGY.md`.

## Limitations (honest)

- The public GeckoTerminal tier caps list pagination at page 10, so
  only the ~200 newest pools are visible live; true launch cohorts
  accumulate via the snapshot store, and older survival days are
  derived retrospectively from OHLCV (see Methodology).
- Historical liquidity is not available from any public endpoint:
  day-N status uses that day's volume + price retention; liquidity is
  checked only at the latest observation.
- Holder concentration and security flags need a CoinGecko Analyst
  key; without one the autopsy says so instead of estimating.
- A CoinGecko Analyst key would unlock unlimited pagination, top
  holders, WebSocket streaming, and higher limits.

## Attribution

Data by [CoinGecko](https://www.coingecko.com/) (GeckoTerminal).
"Data by CoinGecko" appears on every screen showing their data and
on every generated share card.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Next.js |
| `npm run lint` | ESLint |
| `npm test` | Vitest (survival definitions, verdicts, cohort bucketing, obituary templates) |
| `npm run backfill` | Seed `data/snapshots/` from live GeckoTerminal data |

## License

MIT.
