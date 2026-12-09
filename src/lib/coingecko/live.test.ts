import { describe, expect, it } from "vitest";
import { getMegafilterPools } from "./client";
import {
  ageBand,
  pickEnrichmentCandidates,
  type EnrichmentPickOptions,
} from "./live";
import type { PoolRecord } from "../survival/cohorts";

const NOW = new Date("2026-12-09T00:00:00Z");

function pool(over: Partial<PoolRecord>): PoolRecord {
  return {
    address: "addr",
    name: "TEST / SOL",
    dexId: "pumpswap",
    baseTokenAddress: "tok",
    baseTokenSymbol: "TEST",
    baseTokenName: null,
    createdAt: "2026-11-01T00:00:00Z",
    cohortDay: "2026-11-01",
    launchPriceUsd: null,
    priceUsd: 0.001,
    fdvUsd: null,
    marketCapUsd: null,
    reserveUsd: 10_000,
    volume24hUsd: 1_000,
    priceChange24hPct: 0,
    txns24hBuys: null,
    txns24hSells: null,
    firstSeenAt: "2026-12-09T00:00:00Z",
    lastSeenAt: "2026-12-09T00:00:00Z",
    ohlcv: null,
    ...over,
  };
}

const OPTS: EnrichmentPickOptions = { topPerDex: 2, newestPerDex: 1, cap: 15 };

describe("ageBand", () => {
  it("prime band 30–180d is measurable for every survival day", () => {
    expect(ageBand(30)).toBe(0);
    expect(ageBand(180)).toBe(0);
  });
  it("7–30d is next, then 180–213d, then the rest", () => {
    expect(ageBand(7)).toBe(1);
    expect(ageBand(29)).toBe(1);
    expect(ageBand(181)).toBe(2);
    expect(ageBand(213)).toBe(2);
    expect(ageBand(6)).toBe(3);
    expect(ageBand(214)).toBe(3);
    expect(ageBand(400)).toBe(3);
  });
});

describe("pickEnrichmentCandidates", () => {
  it("a prime-age pool beats a higher-reserve ancient pool (unmeasurable OHLCV)", () => {
    const byDex = new Map([
      [
        "raydium",
        [
          pool({ address: "ancient", createdAt: "2026-04-03T00:00:00Z", reserveUsd: 1_000_000 }),
          pool({ address: "prime", createdAt: "2026-10-25T00:00:00Z", reserveUsd: 50_000 }),
          pool({ address: "young", createdAt: "2026-11-29T00:00:00Z", reserveUsd: 40_000 }),
        ],
      ],
    ]);
    const picked = pickEnrichmentCandidates(byDex, { topPerDex: 1, newestPerDex: 0, cap: 15 }, NOW);
    expect(picked.map((p) => p.address)).toEqual(["prime"]);
  });

  it("picks the newest eligible pool separately so recent cohorts stay measurable", () => {
    const byDex = new Map([
      [
        "pumpswap",
        [
          pool({ address: "prime", createdAt: "2026-10-25T00:00:00Z", reserveUsd: 50_000 }),
          pool({ address: "ancient", createdAt: "2026-04-03T00:00:00Z", reserveUsd: 1_000_000 }),
          pool({ address: "new", createdAt: "2026-12-07T00:00:00Z", reserveUsd: 1_000 }),
        ],
      ],
    ]);
    const picked = pickEnrichmentCandidates(byDex, { topPerDex: 1, newestPerDex: 1, cap: 15 }, NOW);
    expect(picked.map((p) => p.address).sort()).toEqual(["new", "prime"]);
  });

  it("excludes pools younger than 1 day and pools with no/zero reserve", () => {
    const byDex = new Map([
      [
        "orca",
        [
          pool({ address: "fresh", createdAt: "2026-12-09T00:00:00Z", reserveUsd: 99_000 }),
          pool({ address: "noreserve", createdAt: "2026-10-25T00:00:00Z", reserveUsd: null }),
          pool({ address: "zeroreserve", createdAt: "2026-10-25T00:00:00Z", reserveUsd: 0 }),
          pool({ address: "ok", createdAt: "2026-10-25T00:00:00Z", reserveUsd: 5_000 }),
        ],
      ],
    ]);
    const picked = pickEnrichmentCandidates(byDex, OPTS, NOW);
    expect(picked.map((p) => p.address)).toEqual(["ok"]);
  });

  it("respects the total cap, preferring prime band then reserve", () => {
    const byDex = new Map([
      [
        "meteora",
        [
          pool({ address: "prime-big", createdAt: "2026-10-25T00:00:00Z", reserveUsd: 90_000 }),
          pool({ address: "prime-small", createdAt: "2026-10-25T00:00:00Z", reserveUsd: 10_000 }),
          pool({ address: "ancient-big", createdAt: "2026-04-03T00:00:00Z", reserveUsd: 500_000 }),
        ],
      ],
    ]);
    const picked = pickEnrichmentCandidates(byDex, { topPerDex: 10, newestPerDex: 0, cap: 2 }, NOW);
    expect(picked.map((p) => p.address)).toEqual(["prime-big", "prime-small"]);
  });
});

describe("getMegafilterPools", () => {
  it("returns [] without a key and makes no network call", async () => {
    const prev = process.env.COINGECKO_API_KEY;
    delete process.env.COINGECKO_API_KEY;
    try {
      await expect(
        getMegafilterPools({ poolCreatedHourMin: 144, poolCreatedHourMax: 192 }),
      ).resolves.toEqual([]);
    } finally {
      if (prev === undefined) delete process.env.COINGECKO_API_KEY;
      else process.env.COINGECKO_API_KEY = prev;
    }
  });
});
