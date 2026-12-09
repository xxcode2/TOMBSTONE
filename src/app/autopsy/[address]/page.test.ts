/**
 * Autopsy OG/Twitter meta test: a shared autopsy must carry an
 * absolute og:image pointing at /api/card/[address] and
 * twitter:card summary_large_image — without them X shows a bare
 * link with no image. buildAutopsy is mocked (upstream is slow on
 * the public tier); this guards the meta assembly itself.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({
    get: (name: string) => (name === "host" ? "tombstone-psi.vercel.app" : null),
  })),
}));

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

import { generateMetadata } from "./page";

describe("generateMetadata for /autopsy/[address]", () => {
  it("emits per-token title + absolute og:image + summary_large_image", async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ address: "6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx" }),
    });
    expect(meta.title).toBe("STONK $STONK — ALIVE · TOMBSTONE");
    expect(meta.description).toMatch(/alive 0d and counting/);
    const ogImage = (meta.openGraph?.images as Array<{ url: string }>)?.[0]?.url;
    expect(ogImage).toBe(
      "https://tombstone-psi.vercel.app/api/card/6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx",
    );
    // `Twitter` is a union whose base member has no `card` — narrow it.
    expect((meta.twitter as { card?: string } | undefined)?.card).toBe("summary_large_image");
    expect(meta.twitter?.images).toEqual([ogImage]);
    expect(meta.openGraph?.url).toBe(
      "https://tombstone-psi.vercel.app/autopsy/6GmAFSYs4gk3FDao5FzzySQpPZaWsa4rUJHacpMpUNgx",
    );
  });

  it("rejects an invalid address without calling the upstream", async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ address: "notanaddress" }),
    });
    expect(meta.title).toBe("Invalid address — TOMBSTONE");
    expect(meta.openGraph).toBeUndefined();
  });
});
