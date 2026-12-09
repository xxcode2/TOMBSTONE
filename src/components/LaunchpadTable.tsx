"use client";

import { useState } from "react";
import { fmtPct } from "@/lib/survival/definitions";
import type { CohortSummary, LeagueRow } from "@/lib/survival/cohorts";
import { IconChevron } from "./icons";

export default function LaunchpadTable({
  league,
  cohorts,
}: {
  league: LeagueRow[];
  cohorts: CohortSummary[];
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">Launchpad league table ranked by 7-day survival</caption>
        <thead>
          <tr className="border-b border-white/10 text-left text-xs uppercase tracking-widest text-muted">
            <th scope="col" className="py-2 pr-2 font-semibold">Launchpad</th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">n</th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">7d survival</th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">30d survival</th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">Median lifespan</th>
            <th scope="col" className="py-2 pr-2 text-right font-semibold">Stillborn</th>
            <th scope="col" className="py-2 text-right font-semibold">Dead share</th>
          </tr>
        </thead>
        <tbody>
          {league.map((row) => {
            const isOpen = expanded === row.dexId;
            const dexCohorts = cohorts.filter((c) => c.dexId === row.dexId);
            return (
              <tr key={row.dexId} className="border-b border-white/5 align-top">
                <td colSpan={7} className="p-0">
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : row.dexId)}
                    aria-expanded={isOpen}
                    className="grid w-full grid-cols-[1fr_64px_96px_96px_96px_80px_80px] items-center gap-2 py-3 text-left hover:bg-white/[0.03] sm:grid-cols-[1fr_64px_110px_110px_110px_90px_90px]"
                  >
                    <span className="flex items-center gap-2 font-semibold">
                      <span className={`transition-transform ${isOpen ? "rotate-180" : ""}`}>
                        <IconChevron size={16} />
                      </span>
                      {row.dexId}
                      {row.lowConfidence ? (
                        <span className="rounded-full border border-support/40 px-1.5 py-0.5 text-[10px] font-semibold text-support">
                          small n
                        </span>
                      ) : null}
                    </span>
                    <span className="text-right tnum">{row.n}</span>
                    <span className="text-right tnum font-semibold text-alive">
                      {fmtPct(row.survival7d)}
                      {row.survival7d !== null ? <span className="text-muted"> (n={row.survival7dN})</span> : null}
                    </span>
                    <span className="text-right tnum">
                      {fmtPct(row.survival30d)}
                      {row.survival30d !== null ? <span className="text-muted"> (n={row.survival30dN})</span> : null}
                    </span>
                    <span className="text-right tnum">{row.medianLifespanDays === null ? "—" : `${row.medianLifespanDays.toFixed(1)}d`}</span>
                    <span className="text-right tnum">{fmtPct(row.stillbornShare)}</span>
                    <span className="text-right tnum text-dead">{fmtPct(row.deadShare)}</span>
                  </button>
                  {isOpen ? (
                    <div className="fade-rise px-2 pb-4">
                      {dexCohorts.length === 0 ? (
                        <p className="text-xs text-muted">No per-day cohorts for this launchpad in the last 14 days.</p>
                      ) : (
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-muted">
                              <th className="py-1 pr-2 font-medium">Launch day</th>
                              <th className="py-1 pr-2 text-right font-medium">n</th>
                              <th className="py-1 pr-2 text-right font-medium">7d</th>
                              <th className="py-1 pr-2 text-right font-medium">30d</th>
                              <th className="py-1 text-right font-medium">Median lifespan</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dexCohorts.map((c) => (
                              <tr key={c.key} className="border-t border-white/5">
                                <td className="py-1 pr-2 font-mono">{c.cohortDay}</td>
                                <td className="py-1 pr-2 text-right tnum">{c.n}</td>
                                <td className="py-1 pr-2 text-right tnum">{fmtPct(c.survival7d)}</td>
                                <td className="py-1 pr-2 text-right tnum">{fmtPct(c.survival30d)}</td>
                                <td className="py-1 text-right tnum">{c.medianLifespanDays === null ? "—" : `${c.medianLifespanDays.toFixed(1)}d`}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
