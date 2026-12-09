/**
 * Shared client-side API layer for TOMBSTONE.
 * All data comes from our own /api routes — never invented, never hardcoded.
 * (No SWR installed in this repo; this hook is a small fetch-based
 * equivalent with loading / empty / error / rate-limited states.)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AutopsyReport } from "@/lib/survival/autopsy";
import type { CohortSummary, LeagueRow, PoolRecord } from "@/lib/survival/cohorts";
import type { ObituaryNote } from "@/lib/obituary/generate";

export type { AutopsyReport, CohortSummary, LeagueRow, PoolRecord, ObituaryNote };

export interface CohortsResponse {
  source: string;
  strictness: string;
  generatedAt: string;
  poolsTracked: number;
  lastSnapshotAt: string | null;
  lastBackfillAt: string | null;
  storeEmpty: boolean;
  league: LeagueRow[];
  cohorts: CohortSummary[];
  fresh: { n: number; stillbornShare: number | null; deadShare: number | null; medianFdvUsd: number | null };
}

export interface PoolsResponse {
  source: string;
  kind: string;
  fetchedAt: string;
  pools: PoolRecord[];
}

export interface ObituaryResponse extends ObituaryNote {
  archive?: ObituaryNote[];
}

export type ApiStatus = "loading" | "ready" | "empty" | "error" | "rate-limited";

export interface ApiError {
  status: number;
  message: string;
}

export function useApi<T>(url: string | null, refreshMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [status, setStatus] = useState<ApiStatus>("loading");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const seq = useRef(0);

  const fetchNow = useCallback(async () => {
    if (!url) return;
    const my = ++seq.current;
    setStatus((s) => (s === "ready" ? s : "loading"));
    setError(null);
    try {
      const res = await fetch(url);
      if (my !== seq.current) return;
      if (res.status === 429) {
        setStatus("rate-limited");
        setError({ status: 429, message: "Rate limited by the upstream API. Please wait a moment and retry." });
        return;
      }
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok) {
        const msg =
          typeof json?.message === "string"
            ? json.message
            : `Request failed (${res.status}).`;
        setStatus("error");
        setError({ status: res.status, message: msg });
        return;
      }
      if (my !== seq.current) return;
      const empty =
        json === null ||
        (Array.isArray((json as { pools?: unknown }).pools) && ((json as { pools: unknown[] }).pools.length === 0)) ||
        (Array.isArray((json as { league?: unknown }).league) &&
          (json as { league: unknown[] }).league.length === 0 &&
          Array.isArray((json as { cohorts?: unknown }).cohorts) &&
          (json as { cohorts: unknown[] }).cohorts.length === 0);
      setData(json as T);
      setStatus(empty ? "empty" : "ready");
      setUpdatedAt(new Date().toISOString());
    } catch (e) {
      if (my !== seq.current) return;
      setStatus("error");
      setError({ status: 0, message: e instanceof Error ? e.message : "Network error. Check your connection and retry." });
    }
  }, [url]);

  useEffect(() => {
    setData(null);
    setError(null);
    setStatus("loading");
    void fetchNow();
    if (refreshMs && refreshMs > 0) {
      const t = setInterval(() => void fetchNow(), refreshMs);
      return () => clearInterval(t);
    }
    return undefined;
  }, [fetchNow, refreshMs]);

  return { data, error, status, updatedAt, retry: fetchNow };
}

/** Shorten a Solana address for display, e.g. 7xK…9fQ2. */
export function shortAddr(addr: string, head = 4, tail = 4): string {
  if (addr.length <= head + tail + 1) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaAddress(addr: string): boolean {
  return BASE58_RE.test(addr.trim());
}
