"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fmtPriceUsd, fmtUsd } from "@/lib/survival/definitions";
import { shortAddr } from "@/components/api";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import GlassCard from "@/components/GlassCard";
import type { NormalizedTrade } from "@/lib/coingecko/client";

interface TradesResponse {
  source: string;
  address: string;
  fetchedAt: string;
  scope: "token" | "pool";
  poolAddress: string | null;
  poolName: string | null;
  endpoint: string;
  trades: NormalizedTrade[];
  unavailable: string | null;
}

function fmtAmount(n: number | null): string {
  if (n === null || Number.isNaN(n)) return "—";
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (n >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return n.toFixed(4);
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { hour12: false });
}

/**
 * Live trades for one token, newest first. Polls /api/trades/[address]
 * every 10s only while the panel is on screen (IntersectionObserver)
 * and the tab is visible — the last trades stay on screen during a
 * refresh instead of flashing back to a loader. The route resolves
 * trades from the token endpoint (Pro key) or the token's main pool
 * (public tier); the exact upstream path is shown under the list.
 */
export default function LiveTrades({
  address,
  symbol,
}: {
  address: string;
  symbol: string | null;
}) {
  const [trades, setTrades] = useState<NormalizedTrade[] | null>(null);
  const [meta, setMeta] = useState<{
    endpoint: string;
    scope: "token" | "pool";
    poolName: string | null;
  } | null>(null);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [onScreen, setOnScreen] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setOnScreen(entry.isIntersecting),
      { threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const load = useCallback(async () => {
    if (document.hidden) return;
    try {
      const res = await fetch(`/api/trades/${address}`);
      const json = (await res.json().catch(() => null)) as TradesResponse | null;
      if (!res.ok) {
        setError(
          (json as { message?: string } | null)?.message ??
            `Request failed (${res.status}).`,
        );
        return;
      }
      if (!json) {
        setError("Empty response from the trades endpoint.");
        return;
      }
      setTrades(json.trades);
      setMeta({
        endpoint: json.endpoint,
        scope: json.scope,
        poolName: json.poolName,
      });
      setUnavailable(json.unavailable);
      setUpdatedAt(new Date().toISOString());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error.");
    }
  }, [address]);

  useEffect(() => {
    if (!onScreen) return;
    // Defer the first fetch past mount (setState-in-effect lint rule:
    // effects subscribe, they don't fetch synchronously).
    const t0 = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), 10_000);
    const onVis = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load, onScreen, retryTick]);

  return (
    <div ref={ref}>
      <GlassCard label="Live trades">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Live trades</h2>
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className="h-2 w-2 rounded-full bg-alive animate-pulse" aria-hidden />
            LIVE · 10s
            {updatedAt ? <span>· updated {fmtTime(updatedAt)}</span> : null}
          </span>
        </div>
        {error ? (
          <ErrorState
            title="Live trades unavailable"
            message={error}
            onRetry={() => setRetryTick((t) => t + 1)}
          />
        ) : trades === null ? (
          <div className="shimmer h-40 rounded-lg" />
        ) : trades.length === 0 ? (
          <EmptyState
            title="No recent trades"
            body={
              unavailable ??
              "No trades in the last 24h for this token."
            }
          />
        ) : (
          <>
            <ul className="divide-y divide-white/5">
              {trades.slice(0, 15).map((t) => (
                <li
                  key={t.txHash}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm"
                >
                  <span
                    className={`chip tnum ${
                      t.side === "buy"
                        ? "border-alive/50 text-alive"
                        : "border-dead/50 text-dead"
                    }`}
                  >
                    {t.side.toUpperCase()}
                  </span>
                  <span className="tnum font-semibold">
                    {fmtPriceUsd(t.priceUsd)}
                  </span>
                  <span className="tnum text-muted">
                    {fmtAmount(t.amount)} {symbol ?? ""}
                  </span>
                  <span className="tnum text-muted">{fmtUsd(t.volumeUsd)}</span>
                  <span className="tnum text-xs text-muted">
                    {fmtTime(t.timestamp)}
                  </span>
                  <a
                    href={`https://solscan.io/tx/${t.txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-xs text-spectral hover:underline"
                    aria-label={`View transaction ${t.txHash} on Solscan`}
                  >
                    {shortAddr(t.txHash, 6, 4)} ↗
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}
        {meta ? (
          <p className="mt-3 text-xs text-muted">
            {meta.scope === "pool"
              ? `Trades from the token's main pool${meta.poolName ? ` (${meta.poolName})` : ""} — the per-token trades endpoint needs a CoinGecko Analyst key. `
              : "Trades across all pools for this token. "}
            Source: GET {meta.endpoint} · Data by CoinGecko
          </p>
        ) : null}
      </GlassCard>
    </div>
  );
}
