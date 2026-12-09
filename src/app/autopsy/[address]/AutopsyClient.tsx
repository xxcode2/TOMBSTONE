"use client";

import { useEffect, useMemo, useState } from "react";
import { CAUSE_LABELS, SURVIVAL_DAYS, THRESHOLDS, fmtChangePct, fmtPct, fmtPriceUsd, fmtUsd } from "@/lib/survival/definitions";
import { useApi, type AutopsyReport, shortAddr } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import GlassCard from "@/components/GlassCard";
import LiveTrades from "@/components/LiveTrades";
import Reveal from "@/components/Reveal";
import ShareMenu from "@/components/ShareMenu";
import TombstoneCard from "@/components/TombstoneCard";
import TokenInput from "@/components/TokenInput";
import VerdictStamp from "@/components/VerdictStamp";

const LOADING_STEPS = [
  "Locating pool…",
  "Reading liquidity…",
  "Examining holders…",
  "Writing report…",
];

function LoadingState() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, LOADING_STEPS.length - 1)), 1200);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="flex flex-col gap-6" role="status" aria-live="polite">
      <div className="glass p-6">
        <ol className="space-y-2">
          {LOADING_STEPS.map((s, i) => (
            <li key={s} className={`flex items-center gap-3 text-sm ${i <= step ? "text-ink" : "text-muted"}`}>
              <span className={`h-2 w-2 rounded-full ${i < step ? "bg-alive" : i === step ? "bg-support pulse-dot" : "bg-white/20"}`} />
              {s}
            </li>
          ))}
        </ol>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="shimmer h-96 rounded-2xl" />
        <div className="shimmer h-96 rounded-t-[10rem]" />
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, explainer }: { label: string; value: string; sub?: React.ReactNode; explainer: string }) {
  return (
    <div className="rounded-lg border border-white/8 bg-white/[0.02] p-3">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-1 text-base font-bold tnum">{value}</dd>
      {sub ? <div className="mt-0.5 text-xs tnum">{sub}</div> : null}
      <p className="mt-1.5 text-[11px] leading-snug text-muted">{explainer}</p>
    </div>
  );
}

function SecurityCheck({ label, status, value }: { label: string; status: "pass" | "flag" | "unknown"; value: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="w-32 shrink-0 text-xs font-medium text-muted">{label}</span>
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
          status === "pass" ? "bg-alive/15 text-alive" : status === "flag" ? "bg-dead/15 text-dead" : "bg-white/8 text-muted"
        }`}
      >
        {status === "pass" ? "✓" : status === "flag" ? "!" : "?"}
      </span>
      <span className={`text-sm ${status === "flag" ? "font-semibold text-dead" : ""}`}>{value}</span>
    </li>
  );
}

function VerdictLeg({ label, value, threshold, format, thresholdLabel }: {
  label: string;
  value: number | null;
  threshold: number;
  format: (v: number) => string;
  thresholdLabel: string;
}) {
  const state = value === null ? "unknown" : value >= threshold ? "pass" : "fail";
  return (
    <li className="flex items-center gap-3">
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
          state === "pass" ? "bg-alive/15 text-alive" : state === "fail" ? "bg-dead/15 text-dead" : "bg-white/8 text-muted"
        }`}
      >
        {state === "pass" ? "✓" : state === "fail" ? "✗" : "?"}
      </span>
      <span className="w-24 shrink-0 text-xs font-medium text-muted">{label}</span>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/8">
        <span
          className={`block h-full rounded-full ${state === "pass" ? "bg-alive" : state === "fail" ? "bg-dead" : "bg-white/20"}`}
          style={{ width: `${value === null ? 0 : Math.min((value / threshold) * 100, 100)}%` }}
        />
      </span>
      <span className="w-32 shrink-0 text-right text-sm tnum">
        {value === null ? <span className="text-muted">unknown</span> : <span className={state === "pass" ? "text-alive" : "text-dead"}>{format(value)}</span>}
        <span className="text-muted"> {thresholdLabel}</span>
      </span>
    </li>
  );
}

function TimelineChart({ report }: { report: AutopsyReport }) {
  const pts = report.timeline;
  const gran = report.timelineGranularity;
  const unit = gran === "day" ? "daily" : gran === "hour" ? "hourly" : "minute";
  const unitNoun = gran === "day" ? "day" : gran === "hour" ? "hour" : "minute";
  const W = 640;
  const H = 220;
  const PAD = { l: 8, r: 8, t: 12, b: 28 };
  const maxPrice = Math.max(...pts.map((p) => p.closeUsd), 0);
  const minPrice = Math.min(...pts.map((p) => p.closeUsd), 0);
  const x = (i: number) => PAD.l + (i / Math.max(pts.length - 1, 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) =>
    PAD.t + (1 - (v - minPrice) / Math.max(maxPrice - minPrice, 1e-12)) * (H - PAD.t - PAD.b);
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.closeUsd).toFixed(1)}`).join(" ");
  const area = `${line} L${x(pts.length - 1).toFixed(1)},${H - PAD.b} L${x(0).toFixed(1)},${H - PAD.b} Z`;
  const maxVol = Math.max(...pts.map((p) => p.volumeUsd), 0);

  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={220}
        role="img"
        aria-label={`Price timeline for ${report.name ?? "token"}: ${pts.length} ${unit} closes, from ${pts[0]?.date} to ${pts[pts.length - 1]?.date}. Launch price ${report.launchPriceUsd !== null ? `$${report.launchPriceUsd}` : "unknown"}.`}
      >
        <path d={area} fill="rgba(124,92,255,0.15)" />
        <path d={line} fill="none" stroke="#7C5CFF" strokeWidth={2} className="draw-line" />
        {pts.map((p, i) => (
          <rect
            key={p.date}
            x={x(i) - 1.5}
            y={H - PAD.b - (p.volumeUsd / Math.max(maxVol, 1)) * 40}
            width={3}
            height={(p.volumeUsd / Math.max(maxVol, 1)) * 40}
            fill={p.alive ? "rgba(182,255,60,0.4)" : "rgba(255,77,94,0.4)"}
          >
            <title>{`${p.date}: close $${p.closeUsd.toFixed(6)}, volume ${fmtUsd(p.volumeUsd)}, ${p.alive === null ? "unjudged" : p.alive ? "alive" : "dead"}`}</title>
          </rect>
        ))}
        <text x={PAD.l} y={H - 8} fontSize={11} fill="#8A93A6">{pts[0]?.date}</text>
        <text x={W - PAD.r} y={H - 8} fontSize={11} fill="#8A93A6" textAnchor="end">{pts[pts.length - 1]?.date}</text>
      </svg>
      <figcaption className="mt-1 text-xs text-muted">
        Line = {unit} close price. Bars = {unit} volume (lime = judged alive that {unitNoun}, red = dead). Hover a bar for exact values.
        {gran !== "day"
          ? ` ${gran === "hour" ? "Hourly" : "Minute"} candles — this pool launched too recently for daily history yet.`
          : ""}
      </figcaption>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-muted hover:text-ink">View timeline as data table</summary>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 pr-2 font-medium">{gran === "day" ? "Date" : "Time"}</th>
              <th className="py-1 pr-2 text-right font-medium">Close (USD)</th>
              <th className="py-1 pr-2 text-right font-medium">Volume</th>
              <th className="py-1 text-right font-medium">Alive</th>
            </tr>
          </thead>
          <tbody>
            {pts.map((p) => (
              <tr key={p.date} className="border-t border-white/5">
                <td className="py-1 pr-2 font-mono text-xs">{p.date}</td>
                <td className="py-1 pr-2 text-right tnum">${p.closeUsd.toFixed(6)}</td>
                <td className="py-1 pr-2 text-right tnum">{fmtUsd(p.volumeUsd)}</td>
                <td className="py-1 text-right">{p.alive === null ? "—" : p.alive ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export default function AutopsyClient({ address }: { address: string }) {
  const { data, error, status, retry } = useApi<AutopsyReport>(`/api/autopsy/${address}`);
  const report = data;

  const born = report?.pool?.createdAt?.slice(0, 10) ?? null;
  const aliveDays = useMemo(
    () => SURVIVAL_DAYS.map((d) => ({ day: d, alive: report?.aliveAt?.[d] ?? null })),
    [report],
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <TokenInput placeholder="Autopsy another token…" />
      </div>

      {status === "loading" ? <LoadingState /> : null}

      {status === "error" ? (
        <ErrorState
          title={
            error?.status === 400
              ? "Invalid address"
              : error?.status === 404
                ? "Token not found"
                : error?.status === 502
                  ? "Upstream failed"
                  : "Autopsy unavailable"
          }
          message={error?.message}
          onRetry={retry}
          rateLimited={error?.status === 429}
        />
      ) : null}

      {report ? (
        <>
          <header className="fade-rise flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {report.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={report.imageUrl} alt={`${report.name ?? "Token"} logo`} className="h-14 w-14 rounded-full border border-white/10 object-cover" />
              ) : null}
              <div>
                <h1 className="font-display text-3xl font-bold sm:text-4xl">
                  {report.name ?? "Unknown token"} {report.symbol ? <span className="text-spectral">${report.symbol}</span> : null}
                </h1>
                <p className="mt-1 font-mono text-sm text-muted">
                  {shortAddr(report.address, 8, 8)} · {report.address}
                </p>
                <p className="mt-1 text-sm text-muted">
                  Born {born ?? "unknown"} · age {report.ageDays}d · {report.pool ? `main pool on ${report.pool.dexId}` : "no pool found"}
                  {report.liquidityUnknown ? " · liquidity unknown at latest observation" : ""}
                </p>
              </div>
            </div>
            <VerdictStamp verdict={report.verdict} size="lg" />
          </header>

          <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
            <div className="flex flex-col gap-6">
              <Reveal>
              <GlassCard label="Liquidity and volume timeline">
                <h2 className="mb-3 font-display text-xl font-bold">Liquidity &amp; volume timeline</h2>
                {report.timeline.length > 1 ? (
                  <TimelineChart report={report} />
                ) : (
                  <>
                    <EmptyState
                      title="No price history yet"
                      body="GeckoTerminal has no candles for this pool at any granularity yet — it may have launched minutes ago."
                    />
                    {report.token?.priceUsd != null || report.token?.volume24hUsd != null ? (
                      <p className="mt-3 text-sm text-muted">
                        Latest known:{" "}
                        {report.token?.priceUsd != null ? <>price {fmtPriceUsd(report.token.priceUsd)}</> : null}
                        {report.token?.priceUsd != null && report.token?.volume24hUsd != null ? " · " : null}
                        {report.token?.volume24hUsd != null ? <>24h volume {fmtUsd(report.token.volume24hUsd)}</> : null}
                      </p>
                    ) : null}
                  </>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm lg:grid-cols-3">
                  <StatCard
                    label="Price now"
                    value={report.token?.priceUsd != null ? fmtPriceUsd(report.token.priceUsd) : "—"}
                    sub={
                      report.pool?.priceChange24hPct != null ? (
                        <span className={report.pool.priceChange24hPct >= 0 ? "font-semibold text-alive" : "font-semibold text-dead"}>
                          {report.pool.priceChange24hPct >= 0 ? "▲" : "▼"} {fmtChangePct(report.pool.priceChange24hPct)} in 24h
                        </span>
                      ) : null
                    }
                    explainer="What one token costs right now. Compare it with the launch price — the gap is how much value survived."
                  />
                  <StatCard
                    label="Launch price"
                    value={report.launchPriceUsd != null ? fmtPriceUsd(report.launchPriceUsd) : "—"}
                    explainer="First daily close after launch. The baseline every survival check is measured against."
                  />
                  <StatCard
                    label="Market cap"
                    value={fmtUsd(report.token?.marketCapUsd ?? null)}
                    explainer="Price × circulating supply — what the market thinks all holders' tokens are worth today."
                  />
                  <StatCard
                    label="FDV (fully diluted valuation)"
                    value={fmtUsd(report.token?.fdvUsd ?? null)}
                    explainer="Price × total supply — the value if every token that will ever exist were circulating today."
                  />
                  <StatCard
                    label="Liquidity"
                    value={fmtUsd(report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null)}
                    explainer="Money actually sitting in the pool. If this is thin, holders may not be able to sell at all."
                  />
                  <StatCard
                    label="24h volume"
                    value={fmtUsd(report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null)}
                    explainer="How much changed hands in the last day. No volume means no buyers — whatever the price says."
                  />
                </dl>
              </GlassCard>
              </Reveal>

              <Reveal delay={80}>
              <LiveTrades address={report.address} symbol={report.symbol} />
              </Reveal>

              <Reveal delay={120}>
              <GlassCard label="Price path vs cohort">
                <h2 className="mb-3 font-display text-xl font-bold">Price path vs cohort median</h2>
                <p className="text-sm">
                  Price retained vs launch: <span className="font-bold tnum">{fmtPct(report.priceRetention)}</span>
                </p>
                {report.cohort ? (
                  <p className="mt-2 text-sm text-muted">
                    Its launch-day cohort ({report.cohort.day} · {report.cohort.dexId}, n={report.cohort.n}) had{" "}
                    <span className="font-semibold text-ink tnum">{fmtPct(report.cohort.survival30d)}</span> 30-day survival.
                    {report.cohort.percentile !== null ? (
                      <> This token ranks in the <span className="font-semibold text-ink tnum">{report.cohort.percentile.toFixed(0)}th percentile</span> of its cohort by price retention.</>
                    ) : (
                      " No percentile could be computed for this token."
                    )}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-muted">{report.cohortNote ?? "No cohort peers available for this launch day and DEX — nothing to compare against."}</p>
                )}
                <div className="mt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">Alive at day N</p>
                  <ul className="flex flex-wrap gap-2">
                    {aliveDays.map(({ day, alive }) => (
                      <li
                        key={day}
                        className={`chip tnum ${alive === null ? "text-muted" : alive ? "border-alive/50 text-alive" : "border-dead/50 text-dead"}`}
                      >
                        Day {day}: {alive === null ? "—" : alive ? "alive" : "dead"}
                      </li>
                    ))}
                  </ul>
                </div>
              </GlassCard>
              </Reveal>

              <Reveal delay={160}>
              <GlassCard label="Holder concentration">
                <h2 className="mb-1 font-display text-xl font-bold">Holder concentration</h2>
                <p className="mb-4 text-xs text-muted">Who holds the supply — the fewer wallets at the top, the harder a few sells can hit the price.</p>
                {report.info?.holders ? (
                  <>
                    <p className="text-sm text-muted">
                      <span className="font-display text-2xl font-bold text-ink tnum">
                        {report.info.holders.count !== null
                          ? report.info.holders.count.toLocaleString("en-US")
                          : "—"}
                      </span>{" "}
                      holders
                    </p>
                    {/* Stacked distribution bar */}
                    <div
                      className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-white/8"
                      role="img"
                      aria-label={`Supply split: top 10 ${report.info.holders.top10Pct ?? "—"}%, holders 11–20 ${report.info.holders.p11_20Pct ?? "—"}%, holders 21–40 ${report.info.holders.p21_40Pct ?? "—"}%, rest ${report.info.holders.restPct ?? "—"}%`}
                    >
                      {(
                        [
                          [report.info.holders.top10Pct, "#7C5CFF"],
                          [report.info.holders.p11_20Pct, "#A78BFA"],
                          [report.info.holders.p21_40Pct, "#FFB020"],
                          [report.info.holders.restPct, "#B6FF3C"],
                        ] as Array<[number | null, string]>
                      ).map(([pct, color], i) => (
                        <span
                          key={i}
                          className="h-full"
                          style={{ width: `${Math.min(Math.max(pct ?? 0, 0), 100)}%`, background: color }}
                        />
                      ))}
                    </div>
                    <ul className="mt-4 space-y-3">
                      {(
                        [
                          ["Top 10 holders", report.info.holders.top10Pct, "#7C5CFF"],
                          ["Holders 11–20", report.info.holders.p11_20Pct, "#A78BFA"],
                          ["Holders 21–40", report.info.holders.p21_40Pct, "#FFB020"],
                          ["Rest", report.info.holders.restPct, "#B6FF3C"],
                        ] as Array<[string, number | null, string]>
                      ).map(([label, pct, color]) => (
                        <li key={label} className="flex items-center gap-3">
                          <span className="w-28 shrink-0 text-xs font-medium text-muted">{label}</span>
                          <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/8">
                            <span
                              className="block h-full rounded-full"
                              style={{
                                width: `${Math.min(Math.max(pct ?? 0, 0), 100)}%`,
                                background: `linear-gradient(90deg, ${color}cc, ${color})`,
                              }}
                            />
                          </span>
                          <span className="w-16 shrink-0 text-right font-display text-base font-bold tnum">
                            {pct !== null ? `${pct.toFixed(1)}%` : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {report.info.holders.top10Pct !== null ? (
                      <p className="mt-4 rounded-lg border border-white/8 bg-white/[0.02] p-3 text-sm text-muted">
                        {report.info.holders.top10Pct >= 50
                          ? "Concentrated: more than half the supply sits with the top 10 wallets — a few sells can move the price hard."
                          : report.info.holders.top10Pct >= 25
                            ? "Concentrated: the top 10 hold over a quarter of the supply — worth watching before buying in."
                            : "Spread out: the top 10 hold under a quarter of the supply — no single wallet dominates."}
                      </p>
                    ) : null}
                    <p className="mt-3 text-xs text-muted">
                      Source: GET /onchain/networks/solana/tokens/{report.address}/info · Data by CoinGecko
                      {report.info.holders.lastUpdated
                        ? ` · holders as of ${new Date(report.info.holders.lastUpdated).toLocaleString()}`
                        : ""}
                    </p>
                  </>
                ) : (
                  <EmptyState
                    title="No holder data for this token"
                    body="CoinGecko has no info record for this token, so no holder count or distribution is available. We show this honestly instead of inventing a distribution."
                  />
                )}
              </GlassCard>
              </Reveal>

              <Reveal delay={200}>
              <GlassCard label="Security flags">
                <h2 className="mb-1 font-display text-xl font-bold">Security flags</h2>
                <p className="mb-4 text-xs text-muted">Mint/freeze authority, honeypot status and trust score, straight from CoinGecko&apos;s token record.</p>
                {report.info?.security?.checked ? (
                  <>
                    {report.securityFlags.length > 0 ? (
                      <ul className="space-y-2">
                        {report.securityFlags.map((f) => (
                          <li
                            key={f.id}
                            className={`rounded-lg border p-3 ${f.severity === "high" ? "border-dead/50 bg-dead/10" : "border-support/50 bg-support/10"}`}
                          >
                            <p className={`text-sm font-bold ${f.severity === "high" ? "text-dead" : "text-support"}`}>
                              ⚠ {f.label}
                            </p>
                            <p className="mt-0.5 text-xs leading-snug text-muted">{f.detail}</p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="rounded-lg border border-alive/40 bg-alive/10 p-3 text-sm text-alive">
                        ✓ No flags found among the checks we could run — honeypot, mint/freeze authority and trust score all came back clean.
                      </p>
                    )}
                    <ul className="mt-4 space-y-2.5 text-sm">
                      <SecurityCheck
                        label="Honeypot"
                        status={
                          report.info.security.isHoneypot === "yes" ? "flag"
                            : report.info.security.isHoneypot === "no" ? "pass"
                            : "unknown"
                        }
                        value={
                          report.info.security.isHoneypot === "yes" ? "Flagged as honeypot"
                            : report.info.security.isHoneypot === "no" ? "Not a honeypot"
                            : "Status unknown"
                        }
                      />
                      <SecurityCheck
                        label="Mint authority"
                        status={
                          report.info.security.mintAuthority === "yes" ? "flag"
                            : report.info.security.mintAuthority === "no" ? "pass"
                            : "unknown"
                        }
                        value={
                          report.info.security.mintAuthority === "yes" ? "Still active — supply can grow"
                            : report.info.security.mintAuthority === "no" ? "Revoked"
                            : "Unknown"
                        }
                      />
                      <SecurityCheck
                        label="Freeze authority"
                        status={
                          report.info.security.freezeAuthority === "yes" ? "flag"
                            : report.info.security.freezeAuthority === "no" ? "pass"
                            : "unknown"
                        }
                        value={
                          report.info.security.freezeAuthority === "yes" ? "Still active — accounts can be frozen"
                            : report.info.security.freezeAuthority === "no" ? "Revoked"
                            : "Unknown"
                        }
                      />
                      <li className="flex items-center gap-3">
                        <span className="w-32 shrink-0 text-xs font-medium text-muted">Trust score (GT)</span>
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/8">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.min(Math.max(report.info.security.gtScore ?? 0, 0), 100)}%`,
                              background:
                                (report.info.security.gtScore ?? 0) < 25
                                  ? "linear-gradient(90deg, #FF4D5Ecc, #FF4D5E)"
                                  : "linear-gradient(90deg, #7C5CFFcc, #7C5CFF)",
                            }}
                          />
                        </span>
                        <span className="w-16 shrink-0 text-right font-display text-base font-bold tnum">
                          {report.info.security.gtScore !== null ? `${report.info.security.gtScore.toFixed(0)}/100` : "—"}
                        </span>
                      </li>
                    </ul>
                    <p className="mt-3 text-xs text-muted">
                      {report.securityFlags.length} flag{report.securityFlags.length === 1 ? "" : "s"} found · 4 checks run ·
                      Source: GET /onchain/networks/solana/tokens/{report.address}/info · Data by CoinGecko
                      {report.info.security.gtVerified ? " · GT verified" : ""}
                    </p>
                  </>
                ) : (
                  <EmptyState
                    title="Security checks could not be run"
                    body={
                      report.info === null
                        ? "CoinGecko has no info record for this token, so mint/freeze authority and honeypot checks could not be run. Nothing here means “checked and clean” — it means “not checked”."
                        : "The token's info record returned no mint/freeze authority, honeypot or trust-score fields, so those checks could not be run. Nothing here means “checked and clean” — it means “not checked”."
                    }
                  />
                )}
              </GlassCard>
              </Reveal>

              <Reveal delay={240}>
              <GlassCard label="Verdict and causes">
                <h2 className="mb-3 font-display text-xl font-bold">Verdict</h2>
                <div className="flex flex-wrap items-start gap-4">
                  <VerdictStamp verdict={report.verdict} />
                  <div>
                    <p className="font-display text-2xl font-bold leading-none tnum">
                      {report.lifespan.days}d
                      <span className="ml-2 text-base font-semibold text-muted">
                        {report.lifespan.censored ? "and counting" : "total lifespan"}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {report.deathDay !== null
                        ? `Died on day ${report.deathDay} after launch.`
                        : "Still alive — the clock is still running."}
                    </p>
                  </div>
                </div>

                {/* How it passes the Standard thresholds */}
                <div className="mt-5">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">
                    How it holds up — Standard thresholds
                  </p>
                  <ul className="space-y-2.5">
                    <VerdictLeg
                      label="Liquidity"
                      value={report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null}
                      threshold={THRESHOLDS.standard.minLiquidityUsd}
                      format={(v) => fmtUsd(v)}
                      thresholdLabel={`≥ ${fmtUsd(THRESHOLDS.standard.minLiquidityUsd)}`}
                    />
                    <VerdictLeg
                      label="24h volume"
                      value={report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null}
                      threshold={THRESHOLDS.standard.minVolumeUsd}
                      format={(v) => fmtUsd(v)}
                      thresholdLabel={`≥ ${fmtUsd(THRESHOLDS.standard.minVolumeUsd)}`}
                    />
                    <VerdictLeg
                      label="Price retained"
                      value={report.priceRetention !== null ? report.priceRetention * 100 : null}
                      threshold={THRESHOLDS.standard.minPriceRetention * 100}
                      format={(v) => `${v.toFixed(0)}%`}
                      thresholdLabel={`≥ ${(THRESHOLDS.standard.minPriceRetention * 100).toFixed(0)}%`}
                    />
                  </ul>
                  <p className="mt-2 text-[11px] leading-snug text-muted">
                    A leg that cannot be observed is shown as unknown — never counted as a pass or a fail.
                  </p>
                </div>

                {report.causes.length > 0 ? (
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {report.causes.map((c) => (
                      <li key={c} className="chip border-dead/40 text-dead">
                        {CAUSE_LABELS[c as keyof typeof CAUSE_LABELS] ?? c}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-muted">No cause tags — the token is passing the Standard thresholds.</p>
                )}
                {report.pools.length > 1 ? (
                  <div className="mt-5">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">
                      Other pools ({new Set(report.pools.map((p) => p.address)).size - 1})
                    </p>
                    <ul className="space-y-2.5">
                      {(() => {
                        const seen = new Set<string>();
                        const others = report.pools.filter((p) => p.address !== report.pool?.address && !seen.has(p.address) && seen.add(p.address)).slice(0, 5);
                        const maxLiq = Math.max(...others.map((p) => p.reserveUsd ?? 0), 1);
                        return others.map((p) => (
                          <li key={p.address} className="flex items-center gap-3 text-sm">
                            <span className="w-44 shrink-0 truncate text-muted">{p.name} · {p.dexId}</span>
                            <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/8">
                              <span
                                className="block h-full rounded-full bg-spectral"
                                style={{ width: `${Math.min(((p.reserveUsd ?? 0) / maxLiq) * 100, 100)}%` }}
                              />
                            </span>
                            <span className="w-20 shrink-0 text-right tnum">liq {fmtUsd(p.reserveUsd)}</span>
                          </li>
                        ));
                      })()}
                    </ul>
                    <p className="mt-2 text-[11px] text-muted">Same token, different pools — showing the 5 deepest; the main pool above is the deepest of all.</p>
                  </div>
                ) : null}
                {report.info?.description ? <p className="mt-4 text-sm text-muted">{report.info.description}</p> : null}
                {report.info && (report.info.websites.length > 0 || report.info.twitter || report.info.telegram || report.info.discord) ? (
                  <div className="mt-3 flex flex-wrap gap-3 text-sm">
                    {report.info.websites.map((w) => (
                      <a key={w} href={w} target="_blank" rel="noopener noreferrer" className="text-spectral hover:underline">Website ↗</a>
                    ))}
                    {report.info.twitter ? <a href={`https://x.com/${report.info.twitter}`} target="_blank" rel="noopener noreferrer" className="text-spectral hover:underline">X ↗</a> : null}
                    {report.info.telegram ? <a href={`https://t.me/${report.info.telegram}`} target="_blank" rel="noopener noreferrer" className="text-spectral hover:underline">Telegram ↗</a> : null}
                    {report.info.discord ? <a href={report.info.discord} target="_blank" rel="noopener noreferrer" className="text-spectral hover:underline">Discord ↗</a> : null}
                  </div>
                ) : null}
              </GlassCard>
              </Reveal>
            </div>

            <div className="flex flex-col gap-6">
              <Reveal>
              <TombstoneCard report={report} />
              </Reveal>
              <Reveal delay={80}>
              <GlassCard label="Share">
                <h2 className="mb-3 font-display text-lg font-bold">Share this autopsy</h2>
                <ShareMenu address={report.address} name={report.name} verdict={report.verdict} />
                <p className="mt-3 text-xs text-muted">
                  PNG is rendered server-side from the same report (<code className="font-mono">/api/card/[address]</code>).
                </p>
              </GlassCard>
              </Reveal>
              <p className="text-xs text-muted">
                <AttributionBadge /> · Source: {report.source} · fetched {new Date(report.fetchedAt).toLocaleString()}
              </p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
