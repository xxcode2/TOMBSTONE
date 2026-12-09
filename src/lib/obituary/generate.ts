/**
 * Weekly Obituary — deterministic, template-driven data story.
 * Numbers come only from computed cohort/league data; the text is
 * assembled from fixed templates, so no figure can be fabricated.
 * An optional ENABLE_LLM_POLISH env flag is accepted but ignored by
 * design in this build (no LLM is wired in); the note is always
 * deterministic. See docs/METHODOLOGY.md.
 */
import { buildLeague, summarizeCohort, type PoolRecord } from "../survival/cohorts";
import { fmtPct, fmtUsd, type Strictness } from "../survival/definitions";

export interface ObituaryNote {
  weekOf: string; // YYYY-MM-DD (Monday)
  generatedAt: string;
  headline: string;
  findings: string[];
  bestDex: string | null;
  worstDex: string | null;
  notableDeaths: string[];
  notableSurvivors: string[];
  chartOfWeek: string;
  markdown: string;
  poolsTracked: number;
}

function weekStart(d = new Date()): string {
  const day = d.getUTCDay();
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((day + 6) % 7)));
  return monday.toISOString().slice(0, 10);
}

export function generateObituary(
  pools: PoolRecord[],
  strictness: Strictness = "standard",
  now = new Date(),
): ObituaryNote {
  const weekOf = weekStart(now);
  const generatedAt = now.toISOString();
  // Only rank launchpads whose 7-day figure was measured over >= 10
  // pools. A 100% survival computed from 2 pools must never be
  // reported as "safest" — the n shown is always the measured n.
  const rankable = buildLeague(pools, strictness, now).filter(
    (r) => r.survival7d !== null && r.survival7dN >= 10,
  );
  const best =
    rankable.length > 0
      ? [...rankable].sort((a, b) => (b.survival7d ?? -1) - (a.survival7d ?? -1))[0]
      : null;
  const worst =
    rankable.length > 0
      ? [...rankable].sort((a, b) => (a.survival7d ?? 2) - (b.survival7d ?? 2))[0]
      : null;

  // Overall 7-day survival across cohorts with history.
  const withHistory = pools.filter((p) => p.ohlcv && p.ohlcv.length > 1);
  const overall = summarizeCohort(withHistory, "all", "all", strictness, now);

  const findings: string[] = [];
  if (overall.survival7d !== null) {
    findings.push(
      `${fmtPct(overall.survival7d)} of tracked pools with price history were still alive at day 7 (n=${overall.curve.find((c) => c.day === 7)?.n ?? 0}).`,
    );
  } else {
    findings.push(
      "No cohort has enough pools with price history to measure 7-day survival yet — the live sample is too small right now.",
    );
  }
  if (best && best.survival7d !== null) {
    findings.push(
      `${best.dexId} is the safest launchpad this week at ${fmtPct(best.survival7d)} 7-day survival (n=${best.survival7dN} measured).`,
    );
  }
  if (worst && worst.survival7d !== null && worst.dexId !== best?.dexId) {
    findings.push(
      `${worst.dexId} is the deadliest launchpad this week at ${fmtPct(worst.survival7d)} 7-day survival (n=${worst.survival7dN} measured).`,
    );
  }
  const freshDead = pools.filter((p) => {
    const age = Math.floor((now.getTime() - new Date(p.createdAt).getTime()) / 86_400_000);
    return age < 1 && (p.volume24hUsd ?? 0) < 100 && (p.reserveUsd ?? 0) < 1000;
  });
  if (freshDead.length > 0) {
    findings.push(
      `${freshDead.length} of the freshest tracked pools never got off the ground — under $100 of volume and under $1,000 of liquidity in their first day.`,
    );
  }
  while (findings.length < 3) {
    findings.push(
      "Day-14 and day-30 survival are measured only over the small OHLCV-enriched live subset; with the public tier's request limits, coverage stays thin by design.",
    );
  }

  const dead = pools
    .filter((p) => (p.reserveUsd ?? 0) > 0 && (p.volume24hUsd ?? 0) < 100)
    .sort((a, b) => (b.fdvUsd ?? 0) - (a.fdvUsd ?? 0))
    .slice(0, 3)
    .map((p) => `${p.name} (${p.dexId}) — peaked at ${fmtUsd(p.fdvUsd)} FDV, now under $100/day volume.`);
  const survivors = pools
    .filter((p) => (p.volume24hUsd ?? 0) >= 5000 && (p.reserveUsd ?? 0) >= 25000)
    .sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0))
    .slice(0, 3)
    .map((p) => `${p.name} (${p.dexId}) — ${fmtUsd(p.volume24hUsd)} 24h volume on ${fmtUsd(p.reserveUsd)} liquidity.`);

  const curve7 = overall.curve.find((c) => c.day === 7);
  const headline =
    overall.survival7d !== null && (curve7?.n ?? 0) >= 10
      ? `Week of ${weekOf}: ${fmtPct(overall.survival7d)} of Solana tokens survive a week`
      : `Week of ${weekOf}: the graveyard is still counting`;

  const chartOfWeek =
    best && best.survival7d !== null
      ? `Launchpad league: ${best.dexId} leads 7-day survival at ${fmtPct(best.survival7d)}; ${worst?.dexId ?? "—"} trails at ${fmtPct(worst?.survival7d)}.`
      : "Launchpad league: not enough pools per launchpad yet to rank 7-day survival.";

  const lines = [
    `# ${headline}`,
    "",
    ...findings.map((f) => `- ${f}`),
    "",
    `**Safest launchpad:** ${best?.dexId ?? "—"}${best && best.survival7d !== null ? ` (${fmtPct(best.survival7d)} 7d survival, n=${best.survival7dN} measured)` : ""}`,
    `**Deadliest launchpad:** ${worst?.dexId ?? "—"}${worst && worst.survival7d !== null ? ` (${fmtPct(worst.survival7d)} 7d survival, n=${worst.survival7dN} measured)` : ""}`,
    "",
    "## Notable deaths",
    ...(dead.length > 0 ? dead.map((d) => `- ${d}`) : ["- None recorded this week."]),
    "",
    "## Notable survivors",
    ...(survivors.length > 0 ? survivors.map((s) => `- ${s}`) : ["- None recorded this week."]),
    "",
    `## Chart of the week`,
    chartOfWeek,
    "",
    `_Data by CoinGecko (GeckoTerminal public API). ${pools.length} pools tracked. Definitions: /methodology._`,
  ];

  return {
    weekOf,
    generatedAt,
    headline,
    findings: findings.slice(0, 3),
    bestDex: best?.dexId ?? null,
    worstDex: worst?.dexId ?? null,
    notableDeaths: dead,
    notableSurvivors: survivors,
    chartOfWeek,
    markdown: lines.join("\n"),
    poolsTracked: pools.length,
  };
}
