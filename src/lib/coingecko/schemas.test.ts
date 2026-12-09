import { describe, expect, it } from "vitest";
import { parseOhlcv } from "./schemas";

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
