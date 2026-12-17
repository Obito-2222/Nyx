import { describe, expect, it } from "vitest";

import {
  normaliseTradeAggregation,
  buildBucketSeries,
  summarizePriceHistory,
  decimalToStroops,
  stroopsToDecimal,
} from "../lib/stellar/aggregations";

describe("decimal helpers", () => {
  it("converts exact decimals to stroops", () => {
    expect(decimalToStroops("1.5")).toBe(15000000n);
    expect(stroopsToDecimal(15000000n)).toBe("1.5");
    expect(decimalToStroops("0.0000001")).toBe(1n);
  });
});

describe("normalise", () => {
  it("normalises a raw record", () => {
    const b = normaliseTradeAggregation({
      timestamp: 1000,
      trade_count: 2,
      base_volume: "1.5",
      counter_volume: "3.0",
      open: "1.0",
      high: "2.0",
      low: "0.5",
      close: "1.25",
    });
    expect(b).not.toBeNull();
    expect(b!.timestamp).toBe(1000);
    expect(b!.close).toBe("1.25");
    expect(b!.baseVolumeStroops).toBe(15000000n);
  });

  it("returns null for invalid", () => {
    expect(normaliseTradeAggregation(null)).toBeNull();
    expect(normaliseTradeAggregation({})).toBeNull();
  });
});

describe("gaps", () => {
  it("inserts nulls for missing buckets", () => {
    const b = normaliseTradeAggregation({
      timestamp: 0,
      trade_count: 1,
      base_volume: "1",
      counter_volume: "1",
      open: "1",
      high: "1",
      low: "1",
      close: "1",
    })!;
    const series = buildBucketSeries([b], 60000 as any, 0, 180000);
    expect(series).toHaveLength(3);
    expect(series[0]).not.toBeNull();
    expect(series[1]).toBeNull();
    expect(series[2]).toBeNull();
  });
});

describe("summary", () => {
  it("handles single bucket and flat price", () => {
    const b = normaliseTradeAggregation({
      timestamp: 0,
      trade_count: 1,
      base_volume: "1",
      counter_volume: "1",
      open: "5",
      high: "5",
      low: "5",
      close: "5",
    })!;
    const series = buildBucketSeries([b], 60000 as any, 0, 1000);
    const s = summarizePriceHistory(series);
    expect(s.firstClose).toBe("5");
    expect(s.lastClose).toBe("5");
    expect(s.range).toBe("0");
  });
});
