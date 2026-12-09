# TOMBSTONE — decisions

Recorded as built, 2026-12-09. The full spec is the master prompt in
the project brief; this file records where reality forced a choice.

## 1. Data source: GeckoTerminal public first, CoinGecko Pro swap-ready

No Analyst key was available at build time, so the client defaults to
the GeckoTerminal public API (no key, verified live). When
`COINGECKO_API_KEY` is set, the same code paths switch to the Pro
onchain API base + header. No browser call ever touches either API.

## 2. Public-tier page-10 cap shapes the product

Live probes showed list pagination stops at page 10 (401 beyond) and
Solana launches ~200 pools every ~3 minutes. Consequences:
- The live ticker shows genuinely fresh pools; "buried in the last
  24h" cannot be computed from the live API, so the landing hero
  reports tracked-pool counts and stillborn share instead of inventing
  a 24h death count.
- Day-30 cohorts come from retrospective OHLCV analysis of
  established per-DEX pools — labelled with n and confidence flags.
  Same-day cohort comparison in the autopsy is unavailable without
  stored launch history, and the report says so.

## 3. Historical liquidity is unobservable — say so

No public endpoint returns past liquidity. Day-N "alive" therefore
uses that day's volume + price retention; the liquidity leg applies
only to the latest observation and is flagged `liquidityUnknown`
when the source returns null. This is stated on `/methodology`, not
buried.

## 4. Holders + security flags: honest empty states

`top_holders` returns 401 without a key and there is no public
security-flags endpoint. The autopsy shows these sections as
"unavailable on the public tier" rather than fabricating values.

## 5. No database, no stored data (hard requirement, 2026-12-09)

Per the user's 9 Dec requirement, TOMBSTONE has **no database
backend at all**: no key-value store, no snapshot store, no JSON files on disk,
no backfill script, no cron jobs. The snapshot store
(`src/lib/store/`), `scripts/backfill.ts`, `/api/cron/*` and the
vercel.json crons were deleted the same day they were built. All data
is fetched live from the GeckoTerminal / CoinGecko API and held only
in a module-level in-memory cache (per-endpoint TTLs + a 3-minute
live-dataset cache). Where live data cannot answer a question, the UI
shows an honest limited/empty state — never a stored fallback.

## 6. Charts are hand-built SVG

D3 scales/shapes are available, but the survival charts and heatmap
are plain SVG computed from the same typed data as the tables, so a
chart can never disagree with its data-table fallback.

## 7. Obituary is deterministic templates, no LLM

The weekly note is assembled from fixed sentence templates filled
with computed numbers only. `ENABLE_LLM_POLISH` is not wired in;
there is no path by which a number can be hallucinated into the note.

## 8. Wallet Pulse is read-only

Wallet Pulse is read-only by pasted address — no wallet-adapter
dependency (removed 2026-12-09: unused, and its web3.js peer conflict
broke `npm install` on Vercel), no transaction requests and no signing.
Holdings are read via public RPC `getTokenAccountsByOwner`; PnL is
marked unavailable on the public tier (no wallet-PnL endpoint without
a key).

## 9. Cut order if time runs short

Embed → Wallet Pulse → Obituary RSS. Never cut Graveyard, Autopsy,
or the Tombstone Card.

## 10. Fresh repo, built from 1 Dec

Repo `xxcode2/TOMBSTONE` created 2026-12-09 (during the hackathon
window that opened 1 Dec). No code copied from the Builder Kit or any
prior project; the TailScope scaffold in
`~/workspace/superteam-longtail-dashboard/` was not reused.

## 11. Fresh pools table: dense data table, fallback token icons

The Graveyard "Fresh pools" list is a CoinGecko-style table
(TOKEN | PRICE | LIQUIDITY | FDV | 24H VOL | AGE) instead of plain
text rows. Default sort stays newest-first; the PRICE header toggles
price desc/asc (null prices sort last), AGE restores newest-first.
FDV and 24H VOL hide below the `sm` breakpoint; TOKEN + PRICE + AGE
stay visible. Prices use `fmtPriceUsd` (significant figures —
`fmtUsd` would render $0.00001745 as "$0"); 24h change is shown in
percentage points as the API reports it; AGE is relative ("12m",
"3h", "2d"). Unknown values render "—", never invented.

Token icons: **real logos since 2026-12-09, initials tiles as
fallback.** `image_url` exists only on token objects — pool objects
carry no image. The earlier blocker (one `/tokens/{address}` call per
row) is gone: the batched `GET /networks/solana/tokens/multi/{comma-
separated addresses}` returns logos for up to 30 tokens in ONE call
(verified live: 200, `image_url` for every returned token). The pools
route attaches them server-side (cached 10 min, 8s cap, best-effort);
a missing logo or failed lookup renders the initials tile. The table
also gained a "market" layout (TOKEN | PRICE | 24H CHANGE | VOLUME
24H | LIQUIDITY | FDV | AGE) used by the landing Market tabs and the
Graveyard fresh table, with the 24h change as its own sortable column.
No watchlist star: there is no watchlist feature, so no fake
interactivity.
