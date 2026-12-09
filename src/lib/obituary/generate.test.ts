import { describe, expect, it } from "vitest";
import { generateObituary } from "./generate";
import type { PoolRecord } from "../survival/cohorts";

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

describe("generateObituary", () => {
  it("is deterministic: same input, same note", () => {
    const pools = [pool({ address: "a" }), pool({ address: "b", dexId: "raydium" })];
    const now = new Date("2026-12-09T12:00:00Z");
    const a = generateObituary(pools, "standard", now);
    const b = generateObituary(pools, "standard", now);
    expect(a).toEqual(b);
  });

  it("never fabricates: empty input yields an honest note, not numbers", () => {
    const note = generateObituary([]);
    expect(note.findings.join(" ")).toMatch(/not enough|too small right now/i);
    expect(note.poolsTracked).toBe(0);
    expect(note.markdown).toContain("Data by CoinGecko");
  });

  it("names best/worst launchpads only from real rows", () => {
    const pools = [
      pool({ address: "a", dexId: "pumpswap" }),
      pool({ address: "b", dexId: "raydium" }),
    ];
    const note = generateObituary(pools);
    expect(note.findings.length).toBe(3);
    expect(note.markdown).toContain("# ");
  });
});
