"use client";

import { useEffect, useMemo, useState } from "react";

import { Card, CardTitle } from "./ui/Card";
import { Button } from "./ui/Button";
import {
  AGGREGATION_RESOLUTIONS,
  fetchTradeAggregations,
  buildBucketSeries,
  summarizePriceHistory,
  type AggregationResolution,
  type TradeAggregationBucket,
} from "../lib/stellar/aggregations";
import { stellarConfig } from "../lib/stellar/config";

const RESOLUTION_LABELS: Record<AggregationResolution, string> = {
  60000: "1m",
  300000: "5m",
  900000: "15m",
  3600000: "1h",
  86400000: "1d",
  604800000: "1w",
};

export interface PriceHistoryProps {
  /** Base asset code (defaults to native XLM). */
  baseCode?: string;
  baseIssuer?: string;
  /** Counter asset code. */
  counterCode?: string;
  counterIssuer?: string;
  /** Injectable fetch for tests. */
  fetchFn?: (params: {
    baseCode: string;
    baseIssuer?: string;
    counterCode: string;
    counterIssuer?: string;
    resolution: AggregationResolution;
    startTime: number;
    endTime: number;
  }) => Promise<TradeAggregationBucket[]>;
}

export function PriceHistory({
  baseCode = "native",
  baseIssuer,
  counterCode = "native",
  counterIssuer,
  fetchFn,
}: PriceHistoryProps) {
  const [resolution, setResolution] = useState<AggregationResolution>(3_600_000);
  const [buckets, setBuckets] = useState<TradeAggregationBucket[]>([]);
  const [loading, setLoading] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [now] = useState(() => Date.now());
  const start = now - 7 * 24 * 60 * 60 * 1000;

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading state for fetch
    setLoading(true);
    setStale(true);
    setError(null);
    const run = fetchFn
      ? fetchFn({
          baseCode,
          baseIssuer,
          counterCode,
          counterIssuer,
          resolution,
          startTime: start,
          endTime: now,
        })
      : fetchTradeAggregations({
          baseCode,
          baseIssuer,
          counterCode,
          counterIssuer,
          resolution,
          startTime: start,
          endTime: now,
        });
    run
      .then((data) => {
        if (cancelled) return;
        setBuckets(data);
        setStale(false);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Failed to load price history.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolution, baseCode, counterCode]);

  const series = useMemo(
    () => buildBucketSeries(buckets, resolution, start, now),
    [buckets, resolution, start, now]
  );
  const summary = useMemo(() => summarizePriceHistory(series), [series]);

  const width = 320;
  const height = 120;
  const values = series.map((b) => (b ? Number(b.close) : null));
  // Build path with gaps for nulls.
  let path = "";
  let penDown = false;
  series.forEach((b, i) => {
    if (!b) {
      penDown = false;
      return;
    }
    const x = (i / Math.max(1, series.length - 1)) * width;
    const closes = presentValues(series);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const range = max - min || 1;
    const y = height - ((Number(b.close) - min) / range) * height;
    if (!penDown) {
      path += `M ${x.toFixed(1)} ${y.toFixed(1)} `;
      penDown = true;
    } else {
      path += `L ${x.toFixed(1)} ${y.toFixed(1)} `;
    }
  });

  return (
    <Card>
      <CardTitle>Price history</CardTitle>
      <p className="mb-3 text-xs text-dim">
        {stellarConfig.name} prices — not market prices.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        {AGGREGATION_RESOLUTIONS.map((r) => (
          <Button
            key={r}
            variant={resolution === r ? "primary" : "secondary"}
            onClick={() => setResolution(r)}
          >
            {RESOLUTION_LABELS[r]}
          </Button>
        ))}
      </div>
      {loading && <p className="text-sm text-dim">Loading…</p>}
      {stale && !loading && <p className="text-sm text-dim">Updating…</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-32 w-full"
        role="img"
        aria-label={`Price history: first close ${summary.firstClose ?? "n/a"}, last close ${summary.lastClose ?? "n/a"}`}
      >
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="text-blush-500"
        />
      </svg>
      <p className="mt-2 text-xs text-dim">
        Range {summary.low ?? "—"}–{summary.high ?? "—"}; first close{" "}
        {summary.firstClose ?? "—"}; last close {summary.lastClose ?? "—"}.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">Price history buckets</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">
                Time
              </th>
              <th scope="col" className="text-right">
                Open
              </th>
              <th scope="col" className="text-right">
                High
              </th>
              <th scope="col" className="text-right">
                Low
              </th>
              <th scope="col" className="text-right">
                Close
              </th>
              <th scope="col" className="text-right">
                Volume
              </th>
            </tr>
          </thead>
          <tbody>
            {series.map((b, i) =>
              b === null ? (
                <tr key={i}>
                  <td colSpan={6} className="text-dim">
                    no trades
                  </td>
                </tr>
              ) : (
                <tr key={i}>
                  <td>{new Date(b.timestamp).toLocaleString()}</td>
                  <td className="text-right">{b.open}</td>
                  <td className="text-right">{b.high}</td>
                  <td className="text-right">{b.low}</td>
                  <td className="text-right">{b.close}</td>
                  <td className="text-right">{b.baseVolume}</td>
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-dim">
        Testnet prices are not market prices. Chart is a visual summary; the table is the
        authoritative representation.
      </p>
    </Card>
  );
}

function presentValues(series: readonly (TradeAggregationBucket | null)[]): number[] {
  const out: number[] = [];
  for (const b of series) if (b) out.push(Number(b.close));
  return out.length ? out : [0];
}
