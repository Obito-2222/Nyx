import { Asset, Horizon } from "@stellar/stellar-sdk";

import { horizon, withTimeout } from "./client";
import { stellarConfig } from "./config";

/**
 * Price history from Horizon trade aggregations.
 *
 * Horizon returns one bucket per period that actually had trades; periods
 * with no trades are simply absent. Nyx treats those as gaps (breaks in
 * the line, "no trades" rows) and never interpolates zeroes into them.
 *
 * All prices/volumes are kept as exact decimal strings or integer stroops;
 * no floating point is used in normalisation or summary math.
 */

/** Resolutions Horizon supports (milliseconds). */
export const AGGREGATION_RESOLUTIONS = [
  60_000, // 1 minute
  300_000, // 5 minutes
  900_000, // 15 minutes
  3_600_000, // 1 hour
  86_400_000, // 1 day
  604_800_000, // 1 week
] as const;

export type AggregationResolution = (typeof AGGREGATION_RESOLUTIONS)[number];

export function isValidAggregationResolution(
  value: unknown
): value is AggregationResolution {
  return (AGGREGATION_RESOLUTIONS as readonly number[]).includes(Number(value));
}

/** One normalised bucket. Missing buckets are represented as `null` in series. */
export interface TradeAggregationBucket {
  /** Bucket start time (ms since epoch). */
  timestamp: number;
  tradeCount: number;
  baseVolume: string;
  counterVolume: string;
  baseVolumeStroops: bigint;
  counterVolumeStroops: bigint;
  open: string;
  high: string;
  low: string;
  close: string;
}

export interface PriceHistorySummary {
  firstClose: string | null;
  lastClose: string | null;
  high: string | null;
  low: string | null;
  range: string | null;
  bucketCount: number;
  tradeCount: number;
}

const STROOPS_PER_UNIT = 10_000_000n;

/** Convert a Horizon decimal volume string to stroops (BigInt). */
export function decimalToStroops(value: string): bigint {
  const trimmed = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,7})?$/.test(trimmed)) return 0n;
  const [whole, frac = ""] = trimmed.split(".");
  const padded = (frac + "0".repeat(7)).slice(0, 7);
  return BigInt(whole || "0") * STROOPS_PER_UNIT + BigInt(padded || "0");
}

/** Stroops back to a trimmed decimal string (max 7 places). */
export function stroopsToDecimal(value: bigint): string {
  const whole = value / STROOPS_PER_UNIT;
  const frac = (value % STROOPS_PER_UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** Normalise a raw Horizon trade aggregation record. */
export function normaliseTradeAggregation(raw: unknown): TradeAggregationBucket | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const timestamp = Number(r.timestamp);
  if (!Number.isFinite(timestamp)) return null;
  const tradeCount = Number(r.trade_count ?? r.tradeCount ?? 0);
  const baseVolume = String(r.base_volume ?? r.baseVolume ?? "0");
  const counterVolume = String(r.counter_volume ?? r.counterVolume ?? "0");
  const open = String(r.open ?? "0");
  const high = String(r.high ?? "0");
  const low = String(r.low ?? "0");
  const close = String(r.close ?? "0");
  return {
    timestamp,
    tradeCount: Number.isFinite(tradeCount) ? tradeCount : 0,
    baseVolume,
    counterVolume,
    baseVolumeStroops: decimalToStroops(baseVolume),
    counterVolumeStroops: decimalToStroops(counterVolume),
    open,
    high,
    low,
    close,
  };
}

/**
 * Build a complete series for a time range at a resolution, inserting
 * `null` for buckets Horizon omitted (no trades). Buckets are aligned to
 * resolution boundaries starting at `startMs`.
 */
export function buildBucketSeries(
  buckets: readonly TradeAggregationBucket[],
  resolution: AggregationResolution,
  startMs: number,
  endMs: number
): (TradeAggregationBucket | null)[] {
  const byTs = new Map<number, TradeAggregationBucket>();
  for (const b of buckets) byTs.set(b.timestamp, b);
  const out: (TradeAggregationBucket | null)[] = [];
  // Align first bucket to resolution boundary.
  const first = Math.floor(startMs / resolution) * resolution;
  for (let ts = first; ts < endMs; ts += resolution) {
    out.push(byTs.get(ts) ?? null);
  }
  return out;
}

/** Summary stats over a (possibly gap-filled) series. */
export function summarizePriceHistory(
  series: readonly (TradeAggregationBucket | null)[]
): PriceHistorySummary {
  const present = series.filter((b): b is TradeAggregationBucket => b !== null);
  if (present.length === 0) {
    return {
      firstClose: null,
      lastClose: null,
      high: null,
      low: null,
      range: null,
      bucketCount: series.length,
      tradeCount: 0,
    };
  }
  const first = present[0];
  const last = present[present.length - 1];
  // Use exact string compare via stroops for high/low.
  let highBucket = present[0];
  let lowBucket = present[0];
  for (const b of present) {
    if (compareDecimal(b.high, highBucket.high) > 0) highBucket = b;
    if (compareDecimal(b.low, lowBucket.low) < 0) lowBucket = b;
  }
  const rangeValue = subtractDecimal(highBucket.high, lowBucket.low);
  return {
    firstClose: first.close,
    lastClose: last.close,
    high: highBucket.high,
    low: lowBucket.low,
    range: rangeValue,
    bucketCount: series.length,
    tradeCount: present.reduce((sum, b) => sum + b.tradeCount, 0),
  };
}

function compareDecimal(a: string, b: string): number {
  // Exact compare using BigInt stroops (7 decimals). Falls back to string.
  const left = decimalToStroops(a);
  const right = decimalToStroops(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

function subtractDecimal(a: string, b: string): string {
  const left = decimalToStroops(a);
  const right = decimalToStroops(b);
  const diff = left - right;
  return stroopsToDecimal(diff > 0n ? diff : 0n);
}

/**
 * Fetch trade aggregations for a pair from Horizon.
 */
export async function fetchTradeAggregations(params: {
  baseCode: string;
  baseIssuer?: string;
  counterCode: string;
  counterIssuer?: string;
  resolution: AggregationResolution;
  startTime: number;
  endTime: number;
  offset?: number;
  horizonServer?: Horizon.Server;
}): Promise<TradeAggregationBucket[]> {
  const server = params.horizonServer ?? horizon;
  const base =
    params.baseCode === "native" || !params.baseIssuer
      ? Asset.native()
      : new Asset(params.baseCode, params.baseIssuer);
  const counter =
    params.counterCode === "native" || !params.counterIssuer
      ? Asset.native()
      : new Asset(params.counterCode, params.counterIssuer);
  if (!isValidAggregationResolution(params.resolution)) {
    throw new Error("Invalid aggregation resolution.");
  }
  if (typeof params.startTime !== "number" || typeof params.endTime !== "number") {
    throw new Error("Invalid time bounds for aggregation.");
  }
  const offset = params.offset ?? 0;
  const builder = server.tradeAggregation(
    base,
    counter,
    params.startTime,
    params.endTime,
    params.resolution,
    offset
  );
  const page = await withTimeout(builder.call());
  const records = (page.records ?? []) as unknown[];
  return records
    .map((r) => normaliseTradeAggregation(r))
    .filter((b): b is TradeAggregationBucket => b !== null);
}

export { stellarConfig };
