"use client";

import { use, useEffect, useMemo, useState } from "react";
import { CAUSE_LABELS, SURVIVAL_DAYS, fmtPct, fmtUsd } from "@/lib/survival/definitions";
import { useApi, type AutopsyReport, shortAddr } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import GlassCard from "@/components/GlassCard";
import LiveTrades from "@/components/LiveTrades";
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

function TimelineChart({ report }: { report: AutopsyReport }) {
  const pts = report.timeline;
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
        aria-label={`Price timeline for ${report.name ?? "token"}: ${pts.length} daily closes, from ${pts[0]?.date} to ${pts[pts.length - 1]?.date}. Launch price ${report.launchPriceUsd !== null ? `$${report.launchPriceUsd}` : "unknown"}.`}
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
        Line = daily close price. Bars = daily volume (lime = judged alive that day, red = dead). Hover a bar for exact values.
      </figcaption>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-muted hover:text-ink">View timeline as data table</summary>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 pr-2 font-medium">Date</th>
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

export default function AutopsyPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = use(params);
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
              <GlassCard label="Liquidity and volume timeline">
                <h2 className="mb-3 font-display text-xl font-bold">Liquidity &amp; volume timeline</h2>
                {report.timeline.length > 1 ? (
                  <TimelineChart report={report} />
                ) : (
                  <EmptyState title="No price history yet" body="GeckoTerminal has no daily candles for this pool yet — it may have launched very recently." />
                )}
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Price now</dt><dd className="mt-1 font-bold tnum">{report.token?.priceUsd != null ? `$${report.token.priceUsd.toFixed(6)}` : "—"}</dd></div>
                  <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Launch price</dt><dd className="mt-1 font-bold tnum">{report.launchPriceUsd != null ? `$${report.launchPriceUsd.toFixed(6)}` : "—"}</dd></div>
                  <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">Liquidity</dt><dd className="mt-1 font-bold tnum">{fmtUsd(report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null)}</dd></div>
                  <div className="rounded-lg border border-white/8 p-3"><dt className="text-xs text-muted">24h volume</dt><dd className="mt-1 font-bold tnum">{fmtUsd(report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null)}</dd></div>
                </dl>
              </GlassCard>

              <LiveTrades address={report.address} symbol={report.symbol} />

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

              <GlassCard label="Holder concentration">
                <h2 className="mb-2 font-display text-xl font-bold">Holder concentration</h2>
                {report.info?.holders ? (
                  <>
                    <p className="text-sm">
                      <span className="font-bold tnum">
                        {report.info.holders.count !== null
                          ? report.info.holders.count.toLocaleString("en-US")
                          : "—"}
                      </span>{" "}
                      holders
                    </p>
                    <ul className="mt-3 space-y-2 text-sm">
                      {(
                        [
                          ["Top 10 holders", report.info.holders.top10Pct],
                          ["Holders 11–20", report.info.holders.p11_20Pct],
                          ["Holders 21–40", report.info.holders.p21_40Pct],
                          ["Rest", report.info.holders.restPct],
                        ] as Array<[string, number | null]>
                      ).map(([label, pct]) => (
                        <li key={label} className="flex items-center gap-3">
                          <span className="w-28 shrink-0 text-xs text-muted">{label}</span>
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/8">
                            <span
                              className="block h-full rounded-full bg-spectral"
                              style={{ width: `${Math.min(Math.max(pct ?? 0, 0), 100)}%` }}
                            />
                          </span>
                          <span className="w-14 shrink-0 text-right tnum">
                            {pct !== null ? `${pct.toFixed(1)}%` : "—"}
                          </span>
                        </li>
                      ))}
                    </ul>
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

              <GlassCard label="Security flags">
                <h2 className="mb-2 font-display text-xl font-bold">Security flags</h2>
                {report.securityFlags.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {report.securityFlags.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    title="No security flags on the public tier"
                    body="Mint/freeze authority and honeypot checks require a CoinGecko Analyst key. Nothing here means “checked and clean” — it means “not checked”."
                  />
                )}
              </GlassCard>

              <GlassCard label="Verdict and causes">
                <h2 className="mb-3 font-display text-xl font-bold">Verdict</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <VerdictStamp verdict={report.verdict} />
                  <p className="text-sm text-muted">
                    Lifespan: <span className="font-semibold text-ink tnum">{report.lifespan.days}d{report.lifespan.censored ? " and counting" : ""}</span>
                    {report.deathDay !== null ? <> · died on day <span className="tnum">{report.deathDay}</span></> : null}
                  </p>
                </div>
                {report.causes.length > 0 ? (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {report.causes.map((c) => (
                      <li key={c} className="chip border-dead/40 text-dead">
                        {CAUSE_LABELS[c as keyof typeof CAUSE_LABELS] ?? c}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-muted">No cause tags — the token is passing the Standard thresholds.</p>
                )}
                {report.pools.length > 1 ? (
                  <div className="mt-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted">Other pools ({report.pools.length})</p>
                    <ul className="space-y-1 text-sm">
                      {report.pools.slice(1, 6).map((p) => (
                        <li key={p.address} className="flex justify-between gap-2 text-muted">
                          <span>{p.name} · {p.dexId}</span>
                          <span className="tnum">liq {fmtUsd(p.reserveUsd)}</span>
                        </li>
                      ))}
                    </ul>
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
            </div>

            <div className="flex flex-col gap-6">
              <TombstoneCard report={report} />
              <GlassCard label="Share">
                <h2 className="mb-3 font-display text-lg font-bold">Share this autopsy</h2>
                <ShareMenu address={report.address} name={report.name} verdict={report.verdict} />
                <p className="mt-3 text-xs text-muted">
                  PNG is rendered server-side from the same report (<code className="font-mono">/api/card/[address]</code>).
                </p>
              </GlassCard>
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
