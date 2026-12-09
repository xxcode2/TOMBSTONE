"use client";

import { useMemo, useState } from "react";
import { useApi, type CohortsResponse, type AutopsyReport } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import GlassCard from "@/components/GlassCard";
import LaunchpadTable from "@/components/LaunchpadTable";
import SurvivalChart, { colorForDex } from "@/components/SurvivalChart";
import TombstoneCard from "@/components/TombstoneCard";
import TokenInput from "@/components/TokenInput";
import { IconCheck, IconCopy } from "@/components/icons";

type ChartKind = "curve" | "league" | "tombstone";
type Theme = "dark" | "light";

export default function EmbedPage() {
  const [chart, setChart] = useState<ChartKind>("curve");
  const [dex, setDex] = useState("all");
  const [theme, setTheme] = useState<Theme>("dark");
  const [width, setWidth] = useState(640);
  const [height, setHeight] = useState(360);
  const [tokenAddress, setTokenAddress] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const cohorts = useApi<CohortsResponse>("/api/cohorts?strictness=standard", 120_000);
  const autopsy = useApi<AutopsyReport>(chart === "tombstone" && tokenAddress.length >= 32 ? `/api/autopsy/${tokenAddress}` : null);

  const dexOptions = useMemo(
    () => [...new Set((cohorts.data?.league ?? []).map((r) => r.dexId))].sort(),
    [cohorts.data],
  );

  const series = useMemo(() => {
    const rows = (cohorts.data?.cohorts ?? []).filter((c) => dex === "all" || c.dexId === dex);
    const byDex = new Map<string, { day: number; survival: number | null; n: number }[]>();
    for (const c of rows) {
      const pts = c.curve.map((p) => ({ day: p.day, survival: p.survival, n: p.n }));
      const ex = byDex.get(c.dexId);
      if (!ex) byDex.set(c.dexId, pts);
      else {
        for (let i = 0; i < pts.length; i++) {
          const a = ex[i];
          const b = pts[i];
          if (a.survival === null) ex[i] = b;
          else if (b.survival !== null) {
            const n = a.n + b.n;
            ex[i] = { day: a.day, survival: n > 0 ? (a.survival * a.n + b.survival * b.n) / n : null, n };
          }
        }
      }
    }
    return [...byDex.entries()].map(([label, points], i) => ({ label, color: colorForDex(label, i), points }));
  }, [cohorts.data, dex]);

  const frameParams = new URLSearchParams({ theme });
  if (dex !== "all") frameParams.set("dex", dex);
  if (chart === "tombstone") frameParams.set("address", tokenAddress);
  const framePath = `/embed/frame/${chart}?${frameParams.toString()}`;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const iframeSnippet = `<iframe src="${origin}${framePath}" width="${width}" height="${height}" frameborder="0" title="TOMBSTONE — Solana Token Survival Index"></iframe>`;
  const scriptSnippet = `<div id="tombstone-embed"></div>\n<script src="${origin}/embed.js" data-chart="${chart}" data-theme="${theme}"${dex !== "all" ? ` data-dex="${dex}"` : ""}${chart === "tombstone" ? ` data-address="${tokenAddress}"` : ""} data-width="${width}" data-height="${height}"></script>\n<!-- Note: /embed.js is a planned loader; the iframe snippet above works today. -->`;

  const copy = async (what: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };

  const light = theme === "light";

  return (
    <div className="flex flex-col gap-6">
      <header className="fade-rise">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Embed TOMBSTONE</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Put the survival curve, the launchpad league, or a single-token tombstone on your own site. Live data, with
          CoinGecko attribution baked in.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <GlassCard label="Widget builder">
          <div className="space-y-5">
            <div>
              <label htmlFor="embed-chart" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">Chart</label>
              <select id="embed-chart" className="input bg-crypt" value={chart} onChange={(e) => setChart(e.target.value as ChartKind)}>
                <option value="curve">Survival curve</option>
                <option value="league">Launchpad league</option>
                <option value="tombstone">Single-token tombstone</option>
              </select>
            </div>
            {chart !== "tombstone" ? (
              <div>
                <label htmlFor="embed-dex" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">Launchpad</label>
                <select id="embed-dex" className="input bg-crypt" value={dex} onChange={(e) => setDex(e.target.value)}>
                  <option value="all">All launchpads</option>
                  {dexOptions.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="embed-token" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">Token address</label>
                <input
                  id="embed-token"
                  className="input font-mono"
                  value={tokenAddress}
                  onChange={(e) => setTokenAddress(e.target.value.trim())}
                  placeholder="Solana mint address…"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            )}
            <div>
              <span id="embed-theme-label" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">Theme</span>
              <div className="flex gap-2" role="group" aria-labelledby="embed-theme-label">
                {(["dark", "light"] as Theme[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTheme(t)}
                    aria-pressed={theme === t}
                    className={`btn flex-1 justify-center ${theme === t ? "btn-violet" : ""}`}
                  >
                    {t === "dark" ? "Dark" : "Light"}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="embed-width" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">Width (px)</label>
                <input id="embed-width" className="input tnum" type="number" min={280} max={1200} value={width} onChange={(e) => setWidth(Number(e.target.value) || 640)} />
              </div>
              <div>
                <label htmlFor="embed-height" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">Height (px)</label>
                <input id="embed-height" className="input tnum" type="number" min={200} max={900} value={height} onChange={(e) => setHeight(Number(e.target.value) || 360)} />
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-muted">Embed code</p>
              <label htmlFor="snippet-iframe" className="sr-only">iframe snippet</label>
              <textarea id="snippet-iframe" readOnly rows={4} value={iframeSnippet} className="input font-mono text-xs" onFocus={(e) => e.target.select()} />
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn" onClick={() => void copy("iframe", iframeSnippet)}>
                  <IconCopy size={16} /> {copied === "iframe" ? "Copied!" : "Copy iframe"} {copied === "iframe" ? <IconCheck size={14} /> : null}
                </button>
                <button type="button" className="btn" onClick={() => void copy("script", scriptSnippet)}>
                  <IconCopy size={16} /> {copied === "script" ? "Copied!" : "Copy script"}
                </button>
              </div>
              <p className="mt-2 text-xs text-muted">
                The iframe snippet works today. The script loader (<code className="font-mono">/embed.js</code>) is
                planned and not yet shipped — it currently just documents the same parameters.
              </p>
            </div>
          </div>
        </GlassCard>

        <GlassCard label="Live preview">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Live preview</h2>
            <AttributionBadge />
          </div>
          <div
            className={`rounded-xl border p-4 ${light ? "border-black/10 bg-white text-black" : "border-white/10 bg-[#07080B] text-ink"}`}
            style={{ minHeight: 320 }}
          >
            {chart === "curve" ? (
              cohorts.status === "loading" ? (
                <div className="shimmer h-64 rounded-lg" />
              ) : cohorts.status === "error" ? (
                <ErrorState title="Preview unavailable" message={cohorts.error?.message} onRetry={cohorts.retry} rateLimited={cohorts.error?.status === 429} />
              ) : series.length > 0 ? (
                <SurvivalChart series={series} title="Survival curve — Standard thresholds" />
              ) : (
                <EmptyState title="No curve data yet" body="Cohorts are still accumulating." />
              )
            ) : chart === "league" ? (
              cohorts.status === "loading" ? (
                <div className="shimmer h-64 rounded-lg" />
              ) : cohorts.status === "error" ? (
                <ErrorState title="Preview unavailable" message={cohorts.error?.message} onRetry={cohorts.retry} rateLimited={cohorts.error?.status === 429} />
              ) : cohorts.data ? (
                <LaunchpadTable
                  league={(cohorts.data.league ?? []).filter((r) => dex === "all" || r.dexId === dex)}
                  cohorts={(cohorts.data.cohorts ?? []).filter((c) => dex === "all" || c.dexId === dex)}
                />
              ) : null
            ) : autopsy.status === "loading" ? (
              <div className="shimmer h-64 rounded-lg" />
            ) : autopsy.data ? (
              <TombstoneCard report={autopsy.data} />
            ) : tokenAddress.length < 32 ? (
              <div className="py-8">
                <TokenInput placeholder="Paste a token address to preview its tombstone…" />
              </div>
            ) : (
              <ErrorState title="Tombstone unavailable" message={autopsy.error?.message} onRetry={autopsy.retry} />
            )}
            <p className={`mt-3 text-xs ${light ? "text-black/60" : "text-muted"}`}>Data by CoinGecko · TOMBSTONE</p>
          </div>
          <p className="mt-3 text-xs text-muted">
            Frame URL: <code className="font-mono break-all">{origin}{framePath}</code>
          </p>
        </GlassCard>
      </div>
    </div>
  );
}
