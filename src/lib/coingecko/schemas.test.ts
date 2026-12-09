import { describe, expect, it } from "vitest";
import {
  parseOhlcv,
  tokenInfoResponseSchema,
  tradesResponseSchema,
} from "./schemas";

describe("parseOhlcv", () => {
  it("sorts candles oldest-first even though the API returns newest-first", () => {
    const raw = {
      data: {
        id: "x",
        type: "ohlcv_request_response",
        attributes: {
          ohlcv_list: [
            [1796774400, 0.002, 0.003, 0.001, 0.002, 100],
            [1796688000, 0.001, 0.002, 0.001, 0.001, 200],
            [1796601600, 0.0005, 0.001, 0.0005, 0.001, 300],
          ],
        },
      },
    };
    const candles = parseOhlcv(raw);
    expect(candles.map((c) => c.time)).toEqual([1796601600, 1796688000, 1796774400]);
    // Index 0 is the launch candle.
    expect(candles[0].close).toBe(0.001);
  });
});

describe("tradesResponseSchema", () => {
  // Trimmed real payload from GET /networks/solana/pools/{LIANG pool}/trades
  // (public tier, 2026-12-09): one sell and one buy of LIANG.
  const raw = {
    data: [
      {
        id: "solana_479424490_gBR9cYssyXPuChb95piJDRPyFy1eBRwCdxPvYe9NYYxa9dxshruQTUSfmPh18UrSzYGiBTGj7GA1v6Z4tmEJUY3_30_1796825288",
        type: "trade",
        attributes: {
          block_number: 479424490,
          block_timestamp: "2026-12-09T14:08:04Z",
          tx_hash:
            "gBR9cYssyXPuChb95piJDRPyFy1eBRwCdxPvYe9NYYxa9dxshruQTUSfmPh18UrSzYGiBTGj7GA1v6Z4tmEJUY3",
          tx_from_address: "Hek5inBq3R8VAoHxDZ8BUT3XoZNzrRUDJZHy5Zafp1Gy",
          kind: "sell",
          from_token_address: "h649hRTwuLGWh68BzEq8EZqburVdLoiX8ckRcV3pump",
          to_token_address: "So11111111111111111111111111111111111111112",
          from_token_amount: "75261.883853",
          to_token_amount: "0.247367613",
          price_from_in_usd: "0.00020458095153591874405862506251935646907129355982802513783077072",
          price_to_in_usd: "62.243992357368709325386429954692542941186273255",
          volume_in_usd: "15.3971478130325405187953886373941107257985078698084252907193805783645624677072",
          is_anomalous: false,
        },
      },
      {
        id: "solana_479424421_3wbTL_18_1796825277",
        type: "trade",
        attributes: {
          block_number: 479424421,
          block_timestamp: "2026-12-09T14:07:50Z",
          tx_hash: "3wbTL",
          tx_from_address: "9abc",
          kind: "buy",
          from_token_address: "So11111111111111111111111111111111111111112",
          to_token_address: "h649hRTwuLGWh68BzEq8EZqburVdLoiX8ckRcV3pump",
          from_token_amount: "0.0304",
          to_token_amount: "146.5",
          price_from_in_usd: "62.206742849252123229266405480898562571208518827",
          price_to_in_usd: "0.00020730388468216645233126906957143387094845412982362970815982643",
          volume_in_usd: "1.88587081343164023320062161651190738465002027429272086",
        },
      },
    ],
  };

  it("parses real pool-trades payloads, keeping long decimal strings numeric", () => {
    const parsed = tradesResponseSchema.parse(raw);
    expect(parsed.data).toHaveLength(2);
    const [sell, buy] = parsed.data;
    expect(sell.attributes.kind).toBe("sell");
    expect(sell.attributes.price_from_in_usd).toBeCloseTo(0.00020458, 8);
    expect(sell.attributes.from_token_amount).toBeCloseTo(75261.883853, 4);
    expect(buy.attributes.kind).toBe("buy");
    expect(buy.attributes.price_to_in_usd).toBeCloseTo(0.0002073, 8);
    expect(buy.attributes.volume_in_usd).toBeCloseTo(1.88587, 4);
  });
});

describe("tokenInfoResponseSchema holders", () => {
  // Trimmed real payload from GET /networks/solana/tokens/{USDC}/info
  // (public tier, 2026-12-09).
  const raw = {
    data: {
      id: "solana_EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      type: "token",
      attributes: {
        address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        name: "USD Coin",
        symbol: "USDC",
        decimals: 6,
        image_url: "https://coin-images.coingecko.com/coins/images/6319/large/USDC.png",
        websites: ["https://www.circle.com/en/usdc"],
        description: "USDC is a fully collateralized US dollar stablecoin.",
        gt_score: 79.22077922077922,
        gt_score_details: { pool: 57.143, transaction: 100.0, creation: 0.0, info: 100.0, holders: 87.5 },
        gt_verified: true,
        mint_authority: "yes",
        freeze_authority: "yes",
        is_honeypot: "unknown",
        holders: {
          count: 9686083,
          distribution_percentage: {
            top_10: "41.5855",
            "11_20": "5.0451",
            "21_40": "5.1051",
            rest: "48.2643",
          },
          last_updated: "2026-12-09T14:07:22Z",
        },
      },
    },
  };

  it("parses holder count + distribution percentages from the info endpoint", () => {
    const parsed = tokenInfoResponseSchema.parse(raw);
    expect(parsed.data.attributes.holders?.count).toBe(9686083);
    expect(parsed.data.attributes.holders?.distribution_percentage?.top_10).toBeCloseTo(41.5855, 4);
    expect(parsed.data.attributes.holders?.distribution_percentage?.rest).toBeCloseTo(48.2643, 4);
    expect(parsed.data.attributes.holders?.last_updated).toBe("2026-12-09T14:07:22Z");
  });

  it("parses trust + authority fields from the info endpoint", () => {
    const parsed = tokenInfoResponseSchema.parse(raw);
    const a = parsed.data.attributes;
    expect(a.gt_score).toBeCloseTo(79.22, 2);
    expect(a.gt_score_details?.holders).toBe(87.5);
    expect(a.gt_verified).toBe(true);
    expect(a.mint_authority).toBe("yes");
    expect(a.freeze_authority).toBe("yes");
    expect(a.is_honeypot).toBe("unknown");
  });

  it("tolerates a missing holders block (tokens with no info record)", () => {
    const parsed = tokenInfoResponseSchema.parse({
      data: { id: "solana_x", type: "token", attributes: { name: "No Info" } },
    });
    expect(parsed.data.attributes.holders).toBeUndefined();
  });
});
