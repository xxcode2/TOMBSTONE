"use client";

import { useState } from "react";
import { useApi, type ObituaryResponse } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import GlassCard from "@/components/GlassCard";
import Reveal from "@/components/Reveal";
import { IconCheck, IconCopy } from "@/components/icons";

function threadify(markdown: string): string {
  // Split the markdown into ~240-char thread posts.
  const lines = markdown.split("\n").filter((l) => l.trim().length > 0);
  const posts: string[] = [];
  let current = "";
  for (const line of lines) {
    const piece = line.trim();
    if ((current + "\n" + piece).length > 240 && current.length > 0) {
      posts.push(current);
      current = piece;
    } else {
      current = current ? `${current}\n${piece}` : piece;
    }
  }
  if (current) posts.push(current);
  return posts.map((p, i) => `${i + 1}/${posts.length} ${p}`).join("\n\n");
}

export default function ObituaryPage() {
  const { data, error, status, retry } = useApi<ObituaryResponse>("/api/obituary");
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (what: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="fade-rise">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">The Weekly Obituary</h1>
        <p className="mt-2 max-w-2xl text-muted">
          One note a week: what died, what survived, and which launchpad buried the most — written from the same
          cohort data as the Graveyard.
        </p>
        <p className="mt-2 text-xs text-muted"><AttributionBadge /></p>
      </header>

      {status === "loading" ? (
        <div className="space-y-4">
          <div className="shimmer h-40 rounded-2xl" />
          <div className="shimmer h-48 rounded-2xl" />
        </div>
      ) : status === "error" ? (
        <ErrorState
          title="Weekly note not generated yet"
          message={error?.message ?? "The obituary could not be generated from live API data."}
          onRetry={retry}
          rateLimited={error?.status === 429}
        />
      ) : data ? (
        <>
          <Reveal>
          <GlassCard label="This week's obituary">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">
              Week of {data.weekOf} · generated {new Date(data.generatedAt).toLocaleString()} · {data.poolsTracked} pools tracked
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold sm:text-3xl">{data.headline}</h2>

            <h3 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-widest text-muted">Findings</h3>
            <ol className="list-decimal space-y-2 pl-5 text-sm">
              {data.findings.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ol>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-alive/25 bg-alive/5 p-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-alive">Safest launchpad</p>
                <p className="mt-1 font-display text-xl font-bold">{data.bestDex ?? "—"}</p>
              </div>
              <div className="rounded-xl border border-dead/25 bg-dead/5 p-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-dead">Deadliest launchpad</p>
                <p className="mt-1 font-display text-xl font-bold">{data.worstDex ?? "—"}</p>
              </div>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-widest text-muted">Notable deaths</h3>
                {data.notableDeaths.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {data.notableDeaths.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">None recorded this week.</p>
                )}
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-widest text-muted">Notable survivors</h3>
                {data.notableSurvivors.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {data.notableSurvivors.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">None recorded this week.</p>
                )}
              </div>
            </div>

            <div className="mt-6 rounded-xl border border-white/8 bg-white/[0.03] p-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">Chart of the week</p>
              <p className="mt-1 text-sm">{data.chartOfWeek}</p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => void copy("md", data.markdown)}>
                <IconCopy size={16} /> {copied === "md" ? "Copied!" : "Copy as Markdown"} {copied === "md" ? <IconCheck size={14} /> : null}
              </button>
              <button type="button" className="btn" onClick={() => void copy("thread", threadify(data.markdown))}>
                <IconCopy size={16} /> {copied === "thread" ? "Copied!" : "Copy as thread"}
              </button>
            </div>
          </GlassCard>
          </Reveal>

          <Reveal delay={120}>
          <GlassCard label="Archive">
            <h2 className="mb-3 font-display text-xl font-bold">Archive</h2>
            {data.archive && data.archive.length > 0 ? (
              <ul className="space-y-3">
                {data.archive.map((n) => (
                  <li key={n.weekOf} className="border-b border-white/5 pb-3 last:border-0">
                    <p className="font-mono text-xs text-muted">Week of {n.weekOf}</p>
                    <p className="mt-0.5 font-semibold">{n.headline}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">
                No archive — TOMBSTONE keeps no database, so past weeks cannot be stored. The note above is generated
                live from current API data each time you load this page.
              </p>
            )}
          </GlassCard>
          </Reveal>
        </>
      ) : (
        <EmptyState title="Weekly note not generated yet" body="The live API did not return usable data just now. Nothing is stored, so there is no older note to fall back on — retry in a moment." />
      )}
    </div>
  );
}
