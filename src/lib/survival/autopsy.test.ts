import { describe, expect, it } from "vitest";
import {
  candleLabel,
  candlesToTimeline,
  deriveSecurityFlags,
  type TokenSecurityInfo,
} from "./autopsy";

function sec(over: Partial<TokenSecurityInfo>): TokenSecurityInfo {
  return {
    gtScore: null,
    gtVerified: null,
    mintAuthority: null,
    freezeAuthority: null,
    isHoneypot: null,
    checked: true,
    ...over,
  };
}

describe("deriveSecurityFlags", () => {
  it("returns no flags when nothing was checked", () => {
    expect(deriveSecurityFlags(null)).toEqual([]);
    expect(deriveSecurityFlags(sec({ checked: false }))).toEqual([]);
  });

  it("returns no flags for a clean record (authorities revoked, no honeypot, decent score)", () => {
    expect(
      deriveSecurityFlags(
        sec({ gtScore: 79.2, mintAuthority: "no", freezeAuthority: "no", isHoneypot: "no" }),
      ),
    ).toEqual([]);
  });

  it("flags mint + freeze authorities still active (USDC shape: yes/yes/unknown/79.2)", () => {
    const flags = deriveSecurityFlags(
      sec({ gtScore: 79.2, mintAuthority: "yes", freezeAuthority: "yes", isHoneypot: "unknown" }),
    );
    expect(flags.map((f) => f.id)).toEqual(["mint-authority", "freeze-authority"]);
    expect(flags.every((f) => f.severity === "medium")).toBe(true);
    expect(flags[0].detail).toMatch(/minted/);
  });

  it("flags a honeypot as high severity", () => {
    const flags = deriveSecurityFlags(sec({ isHoneypot: "yes" }));
    expect(flags).toHaveLength(1);
    expect(flags[0].id).toBe("honeypot");
    expect(flags[0].severity).toBe("high");
  });

  it("flags a trust score below 25 but not one at 25 or above", () => {
    expect(deriveSecurityFlags(sec({ gtScore: 12 })).map((f) => f.id)).toEqual(["low-gt-score"]);
    expect(deriveSecurityFlags(sec({ gtScore: 25 }))).toEqual([]);
    expect(deriveSecurityFlags(sec({ gtScore: 79.2 }))).toEqual([]);
  });

  it('"unknown" honeypot status never produces a flag', () => {
    expect(deriveSecurityFlags(sec({ isHoneypot: "unknown" }))).toEqual([]);
  });
});

describe("candleLabel", () => {
  // 2026-12-09T14:00:00Z
  const t = Date.UTC(2026, 11, 9, 14, 30) / 1000;
  it("labels daily candles as dates", () => {
    expect(candleLabel(t, "day")).toBe("2026-12-09");
  });
  it("labels hourly candles with the hour", () => {
    expect(candleLabel(t, "hour")).toBe("2026-12-09 14:00");
  });
  it("labels minute candles with hour and minute", () => {
    expect(candleLabel(t, "minute")).toBe("2026-12-09 14:30");
  });
});

describe("candlesToTimeline", () => {
  const candles = [
    { time: Date.UTC(2026, 11, 9, 10, 0) / 1000, close: 0.001, volumeUsd: 500 },
    { time: Date.UTC(2026, 11, 9, 11, 0) / 1000, close: 0.0012, volumeUsd: 50 },
    { time: Date.UTC(2026, 11, 9, 12, 0) / 1000, close: 0.000001, volumeUsd: 500 },
  ];
  it("maps hourly candles with time labels and Standard alive judgment", () => {
    const pts = candlesToTimeline(candles, "hour", 0.001);
    expect(pts.map((p) => p.date)).toEqual(["2026-12-09 10:00", "2026-12-09 11:00", "2026-12-09 12:00"]);
    // 120% retained + volume 500 -> alive; low volume -> unjudged dead;
    // 0.1% retained -> dead despite volume.
    expect(pts.map((p) => p.alive)).toEqual([true, false, false]);
    expect(pts[0].closeUsd).toBe(0.001);
  });
  it("marks every point unjudged when the launch price is unknown", () => {
    const pts = candlesToTimeline(candles, "minute", null);
    expect(pts.every((p) => p.alive === null)).toBe(true);
  });
  it("returns an empty timeline for no candles", () => {
    expect(candlesToTimeline([], "day", 0.001)).toEqual([]);
  });
});
