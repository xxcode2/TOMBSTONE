"use client";

import { Suspense, use, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useApi, type AutopsyReport, type CohortsResponse } from "@/components/api";
import LaunchpadTable from "@/components/LaunchpadTable";
import SurvivalChart, { colorForDex } from "@/components/SurvivalChart";
import TombstoneCard from "@/components/TombstoneCard";

function FrameInner({ chart }: { chart: string }) {
  const search = useSearchParams();
  const dex = search.get("dex") ?? "all";
  const theme = search.get("theme") === "light" ? "light" : "dark";
  const address = search.get("address") ?? "";

  const cohorts = useApi<CohortsResponse>(chart === "tombstone" ? null : "/api/cohorts?strictness=standard");
  const autopsy = useApi<AutopsyReport>(
    chart === "tombstone" && address.length >= 32 ? `/api/autopsy/${address}` : null,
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

  const light = theme === "light";
  const bg = light ? "#ffffff" : "#07080B";
  const fg = light ? "#111827" : "#E8ECF4";

  return (
    <div
      style={{ background: bg, color: fg, minHeight: "100vh", padding: 16, fontFamily: "Inter, system-ui, sans-serif" }}
    >
      <p style={{ fontSize: 11, letterSpacing: "0.2em", fontWeight: 700, opacity: 0.6 }}>TOMBSTONE</p>
      {chart === "curve" ? (
        cohorts.status === "loading" ? (
          <p style={{ fontSize: 14, opacity: 0.7 }}>Loading survival curve…</p>
        ) : cohorts.status === "error" ? (
          <p style={{ fontSize: 14 }}>Survival data unavailable right now.</p>
        ) : series.length > 0 ? (
          <SurvivalChart series={series} title="Share still alive by day after launch" />
        ) : (
          <p style={{ fontSize: 14 }}>No survival curves yet — cohorts are still accumulating.</p>
        )
      ) : chart === "league" ? (
        cohorts.status === "loading" ? (
          <p style={{ fontSize: 14, opacity: 0.7 }}>Loading league…</p>
        ) : cohorts.status === "error" ? (
          <p style={{ fontSize: 14 }}>League data unavailable right now.</p>
        ) : cohorts.data ? (
          <LaunchpadTable
            league={(cohorts.data.league ?? []).filter((r) => dex === "all" || r.dexId === dex)}
            cohorts={(cohorts.data.cohorts ?? []).filter((c) => dex === "all" || c.dexId === dex)}
          />
        ) : null
      ) : chart === "tombstone" ? (
        autopsy.status === "loading" ? (
          <p style={{ fontSize: 14, opacity: 0.7 }}>Performing autopsy…</p>
        ) : autopsy.data ? (
          <TombstoneCard report={autopsy.data} />
        ) : (
          <p style={{ fontSize: 14 }}>
            {address.length < 32 ? "Pass ?address=<solana mint> to embed a tombstone." : (autopsy.error?.message ?? "Tombstone unavailable.")}
          </p>
        )
      ) : (
        <p style={{ fontSize: 14 }}>Unknown embed chart: {chart}. Use curve, league, or tombstone.</p>
      )}
      <p style={{ fontSize: 11, opacity: 0.6, marginTop: 12 }}>Data by CoinGecko · TOMBSTONE — Solana Token Survival Index</p>
    </div>
  );
}

export default function EmbedFramePage({ params }: { params: Promise<{ chart: string }> }) {
  const { chart } = use(params);
  return (
    <Suspense fallback={<div style={{ padding: 16 }}>Loading embed…</div>}>
      <FrameInner chart={chart} />
    </Suspense>
  );
}
