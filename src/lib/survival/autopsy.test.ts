import { describe, expect, it } from "vitest";
import {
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
