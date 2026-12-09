/**
 * Card route render test: the OG image must be a real 1200×630 PNG.
 * buildAutopsy is mocked (upstream is slow on the public tier); this
 * guards the Satori render itself — arch frame, embedded brand art,
 * verdict badge, stat boxes — not the data fetch.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/survival/autopsy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/survival/autopsy")>();
  return {
    ...actual,
    buildAutopsy: vi.fn(async () => ({
      address: "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx",
      name: "STONK",
      symbol: "STONK",
      imageUrl: null,
      decimals: 9,
      token: {
        priceUsd: 0.0603,
        fdvUsd: 45_760_000,
        marketCapUsd: 45_760_000,
        totalReserveUsd: 995_400,
        volume24hUsd: 1_260_000,
        totalSupply: 758_000_000,
      },
      info: null,
      pool: {
        address: "pool1",
        name: "STONK / SOL",
        dexId: "orca",
        baseTokenAddress: "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx",
        baseTokenSymbol: "STONK",
        baseTokenName: "STONK",
        createdAt: "2026-12-09T00:00:00Z",
        cohortDay: "2026-12-09",
        launchPriceUsd: 0.05,
        priceUsd: 0.0603,
        fdvUsd: 45_760_000,
        marketCapUsd: 45_760_000,
        reserveUsd: 995_400,
        volume24hUsd: 1_260_000,
        priceChange24hPct: 7.35,
        txns24hBuys: 100,
        txns24hSells: 80,
        firstSeenAt: "2026-12-09T00:00:00Z",
        lastSeenAt: "2026-12-09T12:00:00Z",
        ohlcv: null,
      },
      pools: [],
      verdict: "ALIVE",
      causes: [],
      liquidityUnknown: false,
      ageDays: 0,
      lifespan: { days: 0, censored: true },
      deathDay: null,
      launchPriceUsd: 0.05,
      priceRetention: 1.2,
      timeline: [],
      timelineGranularity: "day",
      aliveAt: {},
      cohort: null,
      cohortNote: null,
      holdersAvailable: false,
      securityFlags: [],
      source: "test",
      fetchedAt: "2026-12-09T12:00:00Z",
    })),
  };
});

import { GET } from "./route";

function pngDimensions(buf: Buffer): { width: number; height: number } {
  // PNG signature (8 bytes) + IHDR length/type, then width/height BE.
  expect(buf.subarray(0, 8)).toEqual(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("GET /api/card/[address]", () => {
  it("renders a 1200x630 PNG for a valid address", async () => {
    const res = await GET(new Request("http://localhost/api/card/6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx"), {
      params: Promise.resolve({ address: "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx" }),
    });
    expect(res.status).toBe(200);
    const buf = Buffer.from(await res.arrayBuffer());
    expect(pngDimensions(buf)).toEqual({ width: 1200, height: 630 });
    // A rendered card with art + text is tens of KB; a blank image
    // would be far smaller.
    expect(buf.length).toBeGreaterThan(10_000);
  }, 60_000);

  it("rejects an invalid address with 400", async () => {
    const res = await GET(new Request("http://localhost/api/card/notanaddress"), {
      params: Promise.resolve({ address: "notanaddress" }),
    });
    expect(res.status).toBe(400);
  });
});
