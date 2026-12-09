import { describe, expect, it } from "vitest";
import { normalizeTrade } from "./client";
import type { TradeApiObject } from "./schemas";

// LIANG mint, from the real pool-trades probe (2026-12-09).
const LIANG = "h649hRTwuLGWh68BzEq8EZqburVdLoiX8ckRcV3pump";
const SOL = "So11111111111111111111111111111111111111112";

function trade(
  kind: "buy" | "sell",
  overrides: Partial<TradeApiObject["attributes"]> = {},
): TradeApiObject {
  return {
    id: "solana_1_x",
    type: "trade",
    attributes: {
      block_number: 479424490,
      block_timestamp: "2026-12-09T14:08:04Z",
      tx_hash: "abc123",
      tx_from_address: "Hek5inBq3R8VAoHxDZ8BUT3XoZNzrRUDJZHy5Zafp1Gy",
      kind,
      from_token_address: kind === "sell" ? LIANG : SOL,
      to_token_address: kind === "sell" ? SOL : LIANG,
      from_token_amount: kind === "sell" ? 75261.883853 : 0.0304,
      to_token_amount: kind === "sell" ? 0.247367613 : 146.5,
      price_from_in_usd: kind === "sell" ? 0.00020458 : 62.20674,
      price_to_in_usd: kind === "sell" ? 62.24399 : 0.0002073,
      volume_in_usd: 15.397,
      ...overrides,
    },
  };
}

describe("normalizeTrade", () => {
  it("a sell reads price + amount from the from_token side", () => {
    const n = normalizeTrade(trade("sell"), LIANG);
    expect(n).not.toBeNull();
    expect(n?.side).toBe("sell");
    expect(n?.priceUsd).toBeCloseTo(0.00020458, 8);
    expect(n?.amount).toBeCloseTo(75261.883853, 4);
    expect(n?.volumeUsd).toBeCloseTo(15.397, 3);
    expect(n?.timestamp).toBe("2026-12-09T14:08:04Z");
  });

  it("a buy reads price + amount from the to_token side", () => {
    const n = normalizeTrade(trade("buy"), LIANG);
    expect(n).not.toBeNull();
    expect(n?.side).toBe("buy");
    expect(n?.priceUsd).toBeCloseTo(0.0002073, 8);
    expect(n?.amount).toBeCloseTo(146.5, 4);
  });

  it("derives the side from the addresses when kind is missing", () => {
    const sell = trade("sell", { kind: null });
    expect(normalizeTrade(sell, LIANG)?.side).toBe("sell");
    const buy = trade("buy", { kind: null });
    expect(normalizeTrade(buy, LIANG)?.side).toBe("buy");
  });

  it("a 'buy' of the base token is a SELL of the scanned quote token (USDC in MONERO/USDC)", () => {
    // Real shape from the USDC main pool (MONERO/USDC): kind "buy" means
    // buying MONERO with USDC — the scanned token was sold at ~$1.
    const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const xmr = "HmQttuEy8HNbXkVv8YDy2xGvRrB8rR7dG3mJkK9wQwErTy";
    const n = normalizeTrade(
      {
        id: "solana_1_x",
        type: "trade",
        attributes: {
          block_number: 479424490,
          block_timestamp: "2026-12-09T14:08:04Z",
          tx_hash: "usdcbuy",
          tx_from_address: "wallet1",
          kind: "buy",
          from_token_address: usdc,
          to_token_address: xmr,
          from_token_amount: 22239.29,
          to_token_amount: 78.85,
          price_from_in_usd: 1.00002524,
          price_to_in_usd: 282.01049,
          volume_in_usd: 22239.29,
        },
      },
      usdc,
    );
    expect(n).not.toBeNull();
    expect(n?.side).toBe("sell");
    expect(n?.priceUsd).toBeCloseTo(1.0, 2);
    expect(n?.amount).toBeCloseTo(22239.29, 2);
  });

  it("a 'sell' of the base token is a BUY of the scanned quote token", () => {
    const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const xmr = "HmQttuEy8HNbXkVv8YDy2xGvRrB8rR7dG3mJkK9wQwErTy";
    const n = normalizeTrade(
      {
        id: "solana_1_y",
        type: "trade",
        attributes: {
          block_number: 479424490,
          block_timestamp: "2026-12-09T14:08:04Z",
          tx_hash: "usdcsell",
          tx_from_address: "wallet1",
          kind: "sell",
          from_token_address: xmr,
          to_token_address: usdc,
          from_token_amount: 78.85,
          to_token_amount: 22220.04,
          price_from_in_usd: 281.794093,
          price_to_in_usd: 0.99905803,
          volume_in_usd: 22220.04,
        },
      },
      usdc,
    );
    expect(n).not.toBeNull();
    expect(n?.side).toBe("buy");
    expect(n?.priceUsd).toBeCloseTo(1.0, 2);
    expect(n?.amount).toBeCloseTo(22220.04, 2);
  });

  it("drops a trade that involves neither side of the scanned token", () => {
    const n = normalizeTrade(trade("buy"), "11111111111111111111111111111111");
    expect(n).toBeNull();
  });
});
