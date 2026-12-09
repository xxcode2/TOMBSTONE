/**
 * Backfill: seed the snapshot store with real GeckoTerminal data so the
 * dashboard is populated on day one.
 *
 * Usage:
 *   npm run backfill            (uses tsx; see package.json)
 *
 * What it does:
 *  1. Fetches new_pools pages 1..10 (public-tier cap — the ~200 newest pools).
 *  2. Fetches trending pools (current survivors).
 *  3. Fetches top pools per major DEX (established sample: pumpswap,
 *     raydium, meteora, orca, raydium-clmm) — these are days/weeks old
 *     and carry the retrospective survival signal.
 *  4. For up to 40 pools old enough to have history, fetches 31 days of
 *     daily OHLCV and records the launch price (first daily close).
 *  5. Upserts everything into data/snapshots/pools.json (idempotent).
 *
 * Rate budget: the client serializes requests ~2.1s apart (public tier
 * is 30 req/min), so a full run takes a few minutes. Safe to re-run.
 */
import {
  getDexPools,
  getNewPools,
  getPoolOhlcv,
  getTrendingPools,
  maxPage,
} from "../src/lib/coingecko/client";
import { loadPools, recordRun, upsertPools } from "../src/lib/store/snapshots";
import { poolToRecord, type PoolRecord } from "../src/lib/survival/cohorts";
import { ageDays } from "../src/lib/survival/definitions";

const DEXES = ["pumpswap", "raydium", "meteora", "orca", "raydium-clmm"];
const OHLCV_POOL_CAP = 40;

async function main() {
  console.log("TOMBSTONE backfill — GeckoTerminal public tier");
  const fresh: PoolRecord[] = [];

  for (let page = 1; page <= maxPage(); page++) {
    const pools = await getNewPools(page);
    console.log(`new_pools page ${page}: ${pools.length} pools`);
    fresh.push(...pools.map((p) => poolToRecord(p)));
    if (pools.length === 0) break;
  }

  const trending = await getTrendingPools();
  console.log(`trending: ${trending.length} pools`);
  fresh.push(...trending.map((p) => poolToRecord(p)));

  for (const dex of DEXES) {
    const pools = await getDexPools(dex, 1);
    console.log(`dex ${dex}: ${pools.length} pools`);
    fresh.push(...pools.map((p) => poolToRecord(p)));
  }

  // Attach OHLCV history to the oldest established pools.
  const seen = new Map<string, PoolRecord>();
  for (const p of fresh) seen.set(p.address, p);
  const candidates = [...seen.values()]
    .filter((p) => ageDays(p.createdAt) >= 1 && (p.reserveUsd ?? 0) > 0)
    .sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))
    .slice(0, OHLCV_POOL_CAP);

  console.log(`fetching OHLCV for ${candidates.length} pools…`);
  for (const p of candidates) {
    try {
      const candles = await getPoolOhlcv(p.address, { limit: 31 });
      if (candles.length > 0) {
        p.ohlcv = candles;
        p.launchPriceUsd = candles[0].close;
      }
      console.log(`  ${p.name} (${p.dexId}): ${candles.length} candles`);
    } catch (e) {
      console.log(`  ${p.name}: ohlcv failed — ${e instanceof Error ? e.message : "?"}`);
    }
  }

  const merged = await upsertPools([...seen.values()]);
  await recordRun("backfill", merged.length);
  const withHistory = merged.filter((p) => p.ohlcv && p.ohlcv.length > 1).length;
  console.log(
    `done: ${merged.length} pools tracked (${withHistory} with OHLCV history), store=data/snapshots/pools.json`,
  );
}

main().catch((err) => {
  console.error("backfill failed:", err);
  process.exit(1);
});
