"use client";

import { SURVIVAL_DAYS, fmtPct } from "@/lib/survival/definitions";
import type { CohortSummary } from "@/lib/survival/cohorts";

function cellColor(survival: number | null): string {
  if (survival === null) return "rgba(255,255,255,0.05)";
  if (survival >= 0.5) return "rgba(182,255,60,0.85)";
  if (survival >= 0.25) return "rgba(182,255,60,0.45)";
  if (survival >= 0.1) return "rgba(255,176,32,0.6)";
  if (survival > 0) return "rgba(255,77,94,0.55)";
  return "rgba(255,77,94,0.85)";
}

function cellText(survival: number | null): string {
  if (survival === null) return "#0B0E14";
  return survival >= 0.25 ? "#0B0E14" : "#E8ECF4";
}

export default function CohortHeatmap({
  cohorts,
  onSelect,
}: {
  cohorts: CohortSummary[];
  onSelect?: (cohort: CohortSummary) => void;
}) {
  if (cohorts.length === 0) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-separate text-sm" style={{ borderSpacing: 3 }}>
        <caption className="sr-only">
          Cohort survival heatmap. Rows are launch days, columns are days after launch, cells show the share still alive.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="px-2 py-1 text-left text-xs font-semibold uppercase tracking-widest text-muted">
              Launch day · DEX
            </th>
            {SURVIVAL_DAYS.map((d) => (
              <th key={d} scope="col" className="px-1 py-1 text-center text-xs font-semibold text-muted tnum">
                Day {d}
              </th>
            ))}
            <th scope="col" className="px-2 py-1 text-right text-xs font-semibold uppercase tracking-widest text-muted">
              n
            </th>
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c, row) => (
            <tr key={c.key} className="fade-rise" style={{ animationDelay: `${Math.min(row, 12) * 40}ms` }}>
              <th scope="row" className="px-2 py-1 text-left font-medium">
                <span className="font-mono text-xs">{c.cohortDay}</span>
                <span className="ml-2 text-muted">{c.dexId}</span>
                {c.lowConfidence ? (
                  <span className="ml-2 rounded-full border border-support/40 px-1.5 py-0.5 text-[10px] font-semibold text-support">
                    small n
                  </span>
                ) : null}
              </th>
              {c.curve.map((p) => (
                <td key={p.day} className="p-0">
                  <button
                    type="button"
                    onClick={() => onSelect?.(c)}
                    className="block w-full rounded-md px-1 py-2 text-center text-xs font-semibold tnum transition-transform hover:scale-105 focus-visible:outline-2"
                    style={{ background: cellColor(p.survival), color: cellText(p.survival) }}
                    aria-label={`${c.cohortDay} ${c.dexId}, day ${p.day}: ${p.survival === null ? "not measurable yet" : `${fmtPct(p.survival)} alive`} of ${p.n} pools`}
                    title={`Day ${p.day}: ${p.survival === null ? "not measurable yet" : fmtPct(p.survival)} (n=${p.n}) — click for cohort summary`}
                  >
                    {fmtPct(p.survival)}
                  </button>
                </td>
              ))}
              <td className="px-2 py-1 text-right tnum text-muted">{c.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">
        Lime = most of the cohort still alive · amber = thinning out · red = mostly dead. Click a cell for the cohort summary.
      </p>
    </div>
  );
}
