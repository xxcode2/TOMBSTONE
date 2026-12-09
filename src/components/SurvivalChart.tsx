"use client";

import { useMemo, useState } from "react";
import { SURVIVAL_DAYS, fmtPct } from "@/lib/survival/definitions";
import type { CohortSummary } from "@/lib/survival/cohorts";

export interface ChartSeries {
  label: string;
  color: string;
  points: { day: number; survival: number | null; n: number }[];
}

const W = 640;
const H = 300;
const PAD = { l: 44, r: 16, t: 16, b: 36 };

export function cohortsToSeries(cohorts: CohortSummary[], colorFor: (dexId: string) => string): ChartSeries[] {
  const byDex = new Map<string, { day: number; survival: number | null; n: number }[]>();
  for (const c of cohorts) {
    const pts = c.curve.map((p) => ({ day: p.day, survival: p.survival, n: p.n }));
    const existing = byDex.get(c.dexId);
    if (!existing) {
      byDex.set(c.dexId, pts);
    } else {
      // Average across cohort days for the same DEX (n-weighted where measurable).
      for (let i = 0; i < pts.length; i++) {
        const a = existing[i];
        const b = pts[i];
        if (a.survival === null) {
          existing[i] = b;
        } else if (b.survival !== null) {
          const n = a.n + b.n;
          existing[i] = { day: a.day, survival: n > 0 ? (a.survival * a.n + b.survival * b.n) / n : null, n };
        }
      }
    }
  }
  return [...byDex.entries()].map(([label, points]) => ({ label, color: colorFor(label), points }));
}

export const DEX_COLORS = ["#B6FF3C", "#7C5CFF", "#FFB020", "#FF4D5E", "#4DD8FF", "#FF7AD9", "#8A93A6"];

export function colorForDex(dexId: string, index = 0): string {
  let hash = index;
  for (let i = 0; i < dexId.length; i++) hash = (hash * 31 + dexId.charCodeAt(i)) >>> 0;
  return DEX_COLORS[hash % DEX_COLORS.length];
}

export default function SurvivalChart({
  series,
  title,
  height = 300,
  animate = true,
}: {
  series: ChartSeries[];
  title?: string;
  height?: number;
  animate?: boolean;
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);

  const x = (day: number) => PAD.l + ((day - 1) / 29) * (W - PAD.l - PAD.r);
  const y = (s: number) => PAD.t + (1 - s) * (H - PAD.t - PAD.b);

  const visible = series.filter((s) => !hidden.has(s.label));
  const hoverDay = hover !== null ? SURVIVAL_DAYS.reduce((best, d) => (Math.abs(d - hover) < Math.abs(best - hover) ? d : best), 1) : null;

  const paths = useMemo(
    () =>
      visible.map((s) => {
        const pts = s.points.filter((p) => p.survival !== null);
        if (pts.length === 0) return { label: s.label, d: "", dots: [] as { cx: number; cy: number; day: number; survival: number; n: number }[] };
        const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.day).toFixed(1)},${y(p.survival as number).toFixed(1)}`).join(" ");
        return {
          label: s.label,
          d,
          dots: pts.map((p) => ({ cx: x(p.day), cy: y(p.survival as number), day: p.day, survival: p.survival as number, n: p.n })),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible],
  );

  const toggle = (label: string) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const tableFallback = (
    <table className="mt-4 w-full text-sm">
      <caption className="sr-only">Survival by day after launch</caption>
      <thead>
        <tr className="text-left text-muted">
          <th className="py-1 pr-2 font-medium">Launchpad</th>
          {SURVIVAL_DAYS.map((d) => (
            <th key={d} className="py-1 pr-2 font-medium tnum">Day {d}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {series.map((s) => (
          <tr key={s.label} className="border-t border-white/5">
            <th scope="row" className="py-1 pr-2 text-left font-medium">{s.label}</th>
            {s.points.map((p) => (
              <td key={p.day} className="py-1 pr-2 tnum">{fmtPct(p.survival)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <figure>
      {title ? <figcaption className="mb-2 text-sm font-semibold text-muted">{title}</figcaption> : null}
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={height}
          role="img"
          aria-label={`Survival curve chart. ${series.map((s) => `${s.label}: day 7 survival ${fmtPct(s.points.find((p) => p.day === 7)?.survival ?? null)}`).join("; ")}`}
          onMouseMove={(e) => {
            const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = ((e.clientX - rect.left) / rect.width) * W;
            const day = 1 + ((px - PAD.l) / (W - PAD.l - PAD.r)) * 29;
            setHover(Math.max(1, Math.min(30, day)));
          }}
          onMouseLeave={() => setHover(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.07)" strokeWidth={1} />
              <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#8A93A6" className="tnum">
                {Math.round(v * 100)}%
              </text>
            </g>
          ))}
          {SURVIVAL_DAYS.map((d) => (
            <text key={d} x={x(d)} y={H - 10} textAnchor="middle" fontSize={11} fill="#8A93A6">
              day {d}
            </text>
          ))}
          {paths.map((p) => {
            const s = visible.find((v) => v.label === p.label);
            if (!s || !p.d) return null;
            return (
              <g key={p.label}>
                <path d={p.d} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" className={animate ? "draw-line" : undefined} />
                {p.dots.map((dot) => (
                  <circle key={dot.day} cx={dot.cx} cy={dot.cy} r={hoverDay === dot.day ? 5 : 3.5} fill="#0B0E14" stroke={s.color} strokeWidth={2} />
                ))}
              </g>
            );
          })}
          {hover !== null && hoverDay !== null ? (
            <line x1={x(hoverDay)} x2={x(hoverDay)} y1={PAD.t} y2={H - PAD.b} stroke="rgba(232,236,244,0.35)" strokeDasharray="4 4" />
          ) : null}
        </svg>
        {hoverDay !== null ? (
          <div className="glass-strong pointer-events-none absolute right-2 top-2 max-w-[220px] px-3 py-2 text-xs" role="status">
            <p className="font-semibold">Day {hoverDay} after launch</p>
            {visible.map((s) => {
              const p = s.points.find((pt) => pt.day === hoverDay);
              return (
                <p key={s.label} className="mt-0.5 flex justify-between gap-3">
                  <span style={{ color: s.color }}>{s.label}</span>
                  <span className="tnum">{p ? `${fmtPct(p.survival)} (n=${p.n})` : "—"}</span>
                </p>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Toggle chart series">
        {series.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => toggle(s.label)}
            aria-pressed={!hidden.has(s.label)}
            className={`chip ${hidden.has(s.label) ? "opacity-40" : ""}`}
          >
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
            {s.label}
          </button>
        ))}
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-muted hover:text-ink">View as data table</summary>
        {tableFallback}
      </details>
    </figure>
  );
}
