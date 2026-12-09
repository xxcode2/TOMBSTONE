import { describe, expect, it } from "vitest";
import {
  buildLeague,
  cohortPercentile,
  deriveTopGainers,
  deriveTopLosers,
  ohlcvDayObservation,
  summarizeCohort,
  type PoolRecord,
} from "./cohorts";

function pool(over: Partial<PoolRecord>): PoolRecord {
  return {
    address: "addr",
    name: "TEST / SOL",
    dexId: "pumpswap",
    baseTokenAddress: "tok",
    baseTokenSymbol: "TEST",
    baseTokenName: null,
    createdAt: "2026-12-01T12:00:00Z",
    cohortDay: "2026-12-01",
    launchPriceUsd: 0.001,
    priceUsd: 0.001,
    fdvUsd: 100_000,
    marketCapUsd: 100_000,
    reserveUsd: 20_000,
    volume24hUsd: 5_000,
    priceChange24hPct: 0,
    txns24hBuys: 10,
    txns24hSells: 5,
    firstSeenAt: "2026-12-01T12:00:00Z",
    lastSeenAt: "2026-12-09T00:00:00Z",
    ohlcv: null,
    ...over,
  };
}

/** Daily candles: day 0 close 0.001, then closes that halve every day. */
function decayingCandles(days: number, startTs: number) {
  const out = [];
  let close = 0.001;
  for (let i = 0; i <= days; i++) {
    out.push({
      time: startTs + i * 86_400,
      open: close,
      high: close,
      low: close,
      close,
      volumeUsd: i === 0 ? 50_000 : 10_000 / (i + 1),
    });
    close /= 2;
  }
  return out;
}

describe("ohlcvDayObservation", () => {
  it("reads the candle N days after creation and computes retention", () => {
    const created = new Date("2026-12-01T12:00:00Z");
    const startTs = Math.floor(Date.UTC(2026, 11, 1) / 1000);
    const p = pool({
      createdAt: created.toISOString(),
      ohlcv: decayingCandles(7, startTs),
    });
    const obs = ohlcvDayObservation(p, 3);
    expect(obs).not.toBeNull();
    // close day 3 = 0.001 / 2^3
    expect(obs?.priceRetention).toBeCloseTo(0.125, 6);
    expect(obs?.liquidityUsd).toBeNull(); // historical liquidity unobservable
  });

  it("returns null when the day has no candle", () => {
    const p = pool({ ohlcv: decayingCandles(1, Math.floor(Date.UTC(2026, 11, 1) / 1000)) });
    expect(ohlcvDayObservation(p, 30)).toBeNull();
  });
});

describe("summarizeCohort", () => {
  it("reports survival, median lifespan, n and low-confidence flag", () => {
    const startTs = Math.floor(Date.UTC(2026, 11, 1) / 1000);
    const alive = pool({
      address: "a1",
      createdAt: "2026-11-20T00:00:00Z",
      cohortDay: "2026-11-20",
      ohlcv: Array.from({ length: 31 }, (_, i) => ({
        time: startTs - 11 * 86_400 + i * 86_400,
        open: 0.001,
        high: 0.001,
        low: 0.001,
        close: 0.001,
        volumeUsd: 10_000,
      })),
    });
    const dead = pool({
      address: "a2",
      createdAt: "2026-11-20T00:00:00Z",
      cohortDay: "2026-11-20",
      ohlcv: Array.from({ length: 31 }, (_, i) => ({
        time: startTs - 11 * 86_400 + i * 86_400,
        open: 0.001,
        high: 0.001,
        low: 0.001,
        close: 0.001 / 1000,
        volumeUsd: 1,
      })),
    });
    const s = summarizeCohort([alive, dead], "2026-11-20", "pumpswap", "standard", new Date("2026-12-09T00:00:00Z"));
    expect(s.n).toBe(2);
    expect(s.lowConfidence).toBe(true); // n < 10
    expect(s.survival7d).toBe(0.5);
    expect(s.survival30d).toBeNull(); // pools are 19 days old
  });
});

describe("buildLeague", () => {
  it("groups by DEX and sorts by 7-day survival", () => {
    const rows = buildLeague(
      [
        pool({ address: "x1", dexId: "pumpswap" }),
        pool({ address: "x2", dexId: "raydium" }),
      ],
      "standard",
      new Date("2026-12-09T00:00:00Z"),
    );
    expect(rows.map((r) => r.dexId).sort()).toEqual(["pumpswap", "raydium"]);
    expect(rows.every((r) => r.n === 1 && r.lowConfidence)).toBe(true);
  });

  it("reports the measured n behind survival figures, and flags thin measurement low-confidence", () => {
    // Two pools with full 31-day OHLCV history, both alive at day 7.
    const startTs = Math.floor(Date.UTC(2026, 11, 1) / 1000);
    const mk = (address: string) =>
      pool({
        address,
        createdAt: "2026-11-20T00:00:00Z",
        cohortDay: "2026-11-20",
        ohlcv: Array.from({ length: 20 }, (_, i) => ({
          time: startTs - 11 * 86_400 + i * 86_400,
          open: 0.001,
          high: 0.001,
          low: 0.001,
          close: 0.001,
          volumeUsd: 10_000,
        })),
      });
    const rows = buildLeague(
      [mk("y1"), mk("y2")],
      "standard",
      new Date("2026-12-09T00:00:00Z"),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].survival7d).toBe(1);
    expect(rows[0].survival7dN).toBe(2);
    // n=2 measured is below the 10-pool bar: must not rank as "safest".
    expect(rows[0].lowConfidence).toBe(true);
  });
});

describe("cohortPercentile", () => {
  it("ranks the token against same-day peers; peers without launch price count toward n but not the percentile", () => {
    const mine = pool({
      address: "mine",
      createdAt: "2026-11-20T00:00:00Z",
      cohortDay: "2026-11-20",
      launchPriceUsd: 0.001,
      priceUsd: 0.002,
    });
    const peers = [
      pool({ address: "p1", createdAt: "2026-11-20T00:00:00Z", cohortDay: "2026-11-20", launchPriceUsd: 0.001, priceUsd: 0.001 }),
      pool({ address: "p2", createdAt: "2026-11-20T00:00:00Z", cohortDay: "2026-11-20", launchPriceUsd: 0.001, priceUsd: 0.0005 }),
      pool({ address: "p3", createdAt: "2026-11-20T00:00:00Z", cohortDay: "2026-11-20", launchPriceUsd: null, priceUsd: 0.009 }),
    ];
    const out = cohortPercentile(mine, peers);
    expect(out.n).toBe(3);
    expect(out.percentile).toBe(100); // retention 2.0 beats both measured peers (1.0, 0.5)
    expect(out.cohortSurvival30d).toBeNull(); // peers are 19 days old: no day-30 candle
  });

  it("measures 30-day survival when peers are old enough with full OHLCV", () => {
    const startTs = Math.floor(Date.UTC(2026, 11, 1) / 1000);
    const flat = (address: string) =>
      pool({
        address,
        createdAt: "2026-11-01T00:00:00Z",
        cohortDay: "2026-11-01",
        launchPriceUsd: 0.001,
        priceUsd: 0.001,
        ohlcv: Array.from({ length: 39 }, (_, i) => ({
          time: startTs + i * 86_400,
          open: 0.001,
          high: 0.001,
          low: 0.001,
          close: 0.001,
          volumeUsd: 10_000,
        })),
      });
    const mine = flat("mine");
    const out = cohortPercentile(mine, [flat("p1"), flat("p2")]);
    expect(out.n).toBe(2);
    expect(out.cohortSurvival30d).toBe(1);
  });
});

describe("deriveTopGainers", () => {
  it("ranks by 24h change desc and respects the limit", () => {
    const rows = deriveTopGainers(
      [
        pool({ address: "a", priceChange24hPct: 12.5, volume24hUsd: 100 }),
        pool({ address: "b", priceChange24hPct: 250, volume24hUsd: 100 }),
        pool({ address: "c", priceChange24hPct: -5, volume24hUsd: 100 }),
        pool({ address: "d", priceChange24hPct: 40, volume24hUsd: 100 }),
      ],
      2,
    );
    expect(rows.map((r) => r.address)).toEqual(["b", "d"]);
  });

  it("excludes null changes and zero volume instead of treating them as 0", () => {
    const rows = deriveTopGainers([
      pool({ address: "a", priceChange24hPct: null, volume24hUsd: 100_000 }),
      pool({ address: "b", priceChange24hPct: 10, volume24hUsd: 0 }),
      pool({ address: "c", priceChange24hPct: 10, volume24hUsd: null }),
      pool({ address: "d", priceChange24hPct: 5, volume24hUsd: 100 }),
    ]);
    expect(rows.map((r) => r.address)).toEqual(["d"]);
  });

  it("excludes huge moves on dust volume (below the $100 floor)", () => {
    const rows = deriveTopGainers([
      pool({ address: "a", priceChange24hPct: 2115, volume24hUsd: 0.14 }),
      pool({ address: "b", priceChange24hPct: 12, volume24hUsd: 500 }),
    ]);
    expect(rows.map((r) => r.address)).toEqual(["b"]);
  });

  it("dedupes by pool address, keeping the first occurrence", () => {
    const rows = deriveTopGainers([
      pool({ address: "a", priceChange24hPct: 10, volume24hUsd: 100 }),
      pool({ address: "a", priceChange24hPct: 99, volume24hUsd: 100 }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].priceChange24hPct).toBe(10);
  });
});

describe("deriveTopLosers", () => {
  it("ranks by 24h change ascending and respects the limit", () => {
    const rows = deriveTopLosers(
      [
        pool({ address: "a", priceChange24hPct: -12.5, volume24hUsd: 100 }),
        pool({ address: "b", priceChange24hPct: -95, volume24hUsd: 100 }),
        pool({ address: "c", priceChange24hPct: 250, volume24hUsd: 100 }),
        pool({ address: "d", priceChange24hPct: -40, volume24hUsd: 100 }),
      ],
      2,
    );
    expect(rows.map((r) => r.address)).toEqual(["b", "d"]);
  });

  it("excludes null changes and below-floor volume instead of treating them as 0", () => {
    const rows = deriveTopLosers([
      pool({ address: "a", priceChange24hPct: null, volume24hUsd: 100_000 }),
      pool({ address: "b", priceChange24hPct: -10, volume24hUsd: 0 }),
      pool({ address: "c", priceChange24hPct: -10, volume24hUsd: null }),
      pool({ address: "d", priceChange24hPct: -5, volume24hUsd: 100 }),
    ]);
    expect(rows.map((r) => r.address)).toEqual(["d"]);
  });

  it("excludes huge drops on dust volume (below the $100 floor)", () => {
    const rows = deriveTopLosers([
      pool({ address: "a", priceChange24hPct: -99.9, volume24hUsd: 0.14 }),
      pool({ address: "b", priceChange24hPct: -12, volume24hUsd: 500 }),
    ]);
    expect(rows.map((r) => r.address)).toEqual(["b"]);
  });

  it("dedupes by pool address, keeping the first occurrence", () => {
    const rows = deriveTopLosers([
      pool({ address: "a", priceChange24hPct: -10, volume24hUsd: 100 }),
      pool({ address: "a", priceChange24hPct: -99, volume24hUsd: 100 }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].priceChange24hPct).toBe(-10);
  });
});
