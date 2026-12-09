import { describe, expect, it } from "vitest";
import {
  THRESHOLDS,
  ageDays,
  cohortDay,
  fmtAge,
  fmtChangePct,
  fmtPriceUsd,
  isAlive,
  median,
  percentileRank,
  survivalCurve,
  verdictFor,
  type PoolObservation,
} from "./definitions";

const std = THRESHOLDS.standard;

describe("isAlive", () => {
  it("passes when all legs clear the thresholds", () => {
    const obs: PoolObservation = { liquidityUsd: 10_000, volumeUsd: 2_000, priceRetention: 0.5 };
    expect(isAlive(obs, std).alive).toBe(true);
  });

  it("fails when any leg is below threshold", () => {
    expect(
      isAlive({ liquidityUsd: 100, volumeUsd: 2_000, priceRetention: 0.5 }, std).alive,
    ).toBe(false);
    expect(
      isAlive({ liquidityUsd: 10_000, volumeUsd: 10, priceRetention: 0.5 }, std).alive,
    ).toBe(false);
    expect(
      isAlive({ liquidityUsd: 10_000, volumeUsd: 2_000, priceRetention: 0.01 }, std).alive,
    ).toBe(false);
  });

  it("flags unknown liquidity instead of failing, and reports it", () => {
    const r = isAlive({ liquidityUsd: null, volumeUsd: 2_000, priceRetention: 0.5 }, std);
    expect(r.alive).toBe(true);
    expect(r.liquidityUnknown).toBe(true);
  });

  it("treats missing volume as a failed leg", () => {
    const r = isAlive({ liquidityUsd: 10_000, volumeUsd: null, priceRetention: 0.5 }, std);
    expect(r.alive).toBe(false);
    expect(r.failedLegs).toContain("volume");
  });
});

describe("verdictFor", () => {
  it("ALIVE when Standard passes", () => {
    const v = verdictFor({ liquidityUsd: 10_000, volumeUsd: 2_000, priceRetention: 0.5 });
    expect(v.verdict).toBe("ALIVE");
    expect(v.causes).toEqual([]);
  });

  it("ON LIFE SUPPORT when Standard fails but Lenient passes", () => {
    const v = verdictFor({ liquidityUsd: 2_000, volumeUsd: 500, priceRetention: 0.05 });
    expect(v.verdict).toBe("ON LIFE SUPPORT");
  });

  it("DEAD with cause tags when Lenient fails", () => {
    const v = verdictFor({ liquidityUsd: 10, volumeUsd: 5, priceRetention: 0.001 });
    expect(v.verdict).toBe("DEAD");
    expect(v.causes).toContain("liquidity-pulled");
    expect(v.causes).toContain("volume-dried-up");
    expect(v.causes).toContain("price-collapse");
  });

  it("marks a never-traded pool stillborn", () => {
    const v = verdictFor({ liquidityUsd: 0, volumeUsd: 0, priceRetention: null });
    expect(v.verdict).toBe("DEAD");
    expect(v.causes).toContain("stillborn");
  });

  it("respects strictness: a Standard-ALIVE pool can be DEAD under Strict", () => {
    const obs: PoolObservation = { liquidityUsd: 10_000, volumeUsd: 2_000, priceRetention: 0.5 };
    expect(verdictFor(obs, "standard").verdict).toBe("ALIVE");
    expect(verdictFor(obs, "strict").verdict).toBe("ON LIFE SUPPORT");
  });
});

describe("survivalCurve", () => {
  it("measures each day only over pools old enough to reach it", () => {
    const curve = survivalCurve({
      pools: [
        { ageDays: 30, aliveAt: { 1: true, 3: true, 7: true, 14: true, 30: false } },
        { ageDays: 30, aliveAt: { 1: true, 3: false, 7: false, 14: false, 30: false } },
        { ageDays: 2, aliveAt: { 1: true } },
      ],
    });
    const byDay = new Map(curve.map((c) => [c.day, c]));
    expect(byDay.get(1)).toEqual({ day: 1, survival: 1, n: 3 });
    expect(byDay.get(3)).toEqual({ day: 3, survival: 0.5, n: 2 });
    expect(byDay.get(30)).toEqual({ day: 30, survival: 0, n: 2 });
  });

  it("returns null survival when no pool is old enough", () => {
    const curve = survivalCurve({ pools: [{ ageDays: 0, aliveAt: {} }] });
    expect(curve.every((c) => c.survival === null && c.n === 0)).toBe(true);
  });
});

describe("helpers", () => {
  it("ageDays floors whole days", () => {
    expect(ageDays("2026-12-01T00:00:00Z", new Date("2026-12-09T12:00:00Z"))).toBe(8);
  });

  it("cohortDay is the UTC calendar day", () => {
    expect(cohortDay("2026-12-09T02:30:00Z")).toBe("2026-12-09");
  });

  it("median handles even and odd lists, null when empty", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it("percentileRank is 0..100", () => {
    expect(percentileRank(5, [1, 2, 3, 4])).toBe(100);
    expect(percentileRank(1, [1, 2, 3, 4])).toBe(0);
    expect(percentileRank(3, [1, 2, 3, 4])).toBe(50);
    expect(percentileRank(3, [])).toBeNull();
  });
});

describe("formatters", () => {
  it("fmtPriceUsd keeps significant figures for tiny prices", () => {
    expect(fmtPriceUsd(0.00001745)).toBe("$0.00001745");
    expect(fmtPriceUsd(0.00000557)).toBe("$0.00000557");
    expect(fmtPriceUsd(0.01234)).toBe("$0.0123");
    expect(fmtPriceUsd(1.234)).toBe("$1.23");
    expect(fmtPriceUsd(1234.5)).toBe("$1,234.50");
    expect(fmtPriceUsd(null)).toBe("—");
    expect(fmtPriceUsd(0)).toBe("$0");
  });

  it("fmtChangePct signs the percent and shows — when unknown", () => {
    expect(fmtChangePct(12.34)).toBe("+12.3%");
    expect(fmtChangePct(-5.26)).toBe("-5.3%");
    expect(fmtChangePct(0)).toBe("0.0%");
    expect(fmtChangePct(null)).toBe("—");
  });

  it("fmtAge renders relative age in m/h/d", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(fmtAge("2026-12-09T11:48:00Z", now)).toBe("12m");
    expect(fmtAge("2026-12-09T09:00:00Z", now)).toBe("3h");
    expect(fmtAge("2026-12-07T12:00:00Z", now)).toBe("2d");
    expect(fmtAge("2026-12-09T12:00:00Z", now)).toBe("0m");
    expect(fmtAge(null, now)).toBe("—");
    expect(fmtAge("not-a-date", now)).toBe("—");
  });
});
