"use client";

import { useEffect, useRef, useState } from "react";
import GlassCard from "@/components/GlassCard";
import AttributionBadge from "@/components/AttributionBadge";
import Link from "next/link";

/** Scroll-reveal wrapper: fades + rises once when the section enters
 * the viewport. No new dependency — plain IntersectionObserver + CSS.
 * Content is visible immediately when IO is unavailable. */
function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // Visible immediately when IntersectionObserver is unavailable
  // (no JS-driven reveal possible) — no setState in the effect.
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`reveal ${visible ? "is-visible" : ""}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

function SectionHeading({ num, title }: { num: string; title: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-3">
      <span className="font-display text-sm font-bold text-spectral tnum">{num}</span>
      <h2 className="font-display text-xl font-bold">{title}</h2>
    </div>
  );
}

/** The verdict ladder, animated: each step reveals in sequence, from
 * the hardest bar (ALIVE) down to DEAD. The thresholds shown are the
 * real ones from the survival engine — nothing is restated here. */
const LADDER = [
  {
    name: "ALIVE",
    color: "#B6FF3C",
    desc: "Passes the Standard thresholds.",
    chips: ["Liquidity ≥ $5,000", "Volume ≥ $1,000", "Retained ≥ 10%"],
  },
  {
    name: "ON LIFE SUPPORT",
    color: "#FFB020",
    desc: "Fails Standard, but passes Lenient.",
    chips: ["Liquidity ≥ $1,000", "Volume ≥ $100", "Retained ≥ 1%"],
  },
  {
    name: "DEAD",
    color: "#FF4D5E",
    desc: "Fails even Lenient.",
    chips: ["Below every floor"],
  },
] as const;

export default function MethodologyPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="fade-rise">
        <p className="text-xs font-semibold uppercase tracking-widest text-spectral">How it works</p>
        <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">Methodology</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Exactly how TOMBSTONE decides whether a token is alive, how cohorts are built, and what the data cannot tell us.
        </p>
        <p className="mt-2 text-xs text-muted"><AttributionBadge /></p>
      </header>

      <Reveal>
        <GlassCard label="What alive means">
          <SectionHeading num="01" title="What “alive” means" />
          <p className="text-sm text-muted">
            A token is <strong className="text-ink">alive</strong> at an observation when all three legs pass: pool liquidity ≥
            threshold <em>and</em> volume ≥ threshold <em>and</em> price retained vs launch ≥ floor. A leg that cannot be
            observed (for example historical liquidity, which no public endpoint returns) cannot fail the check — but the
            result is flagged “liquidity unknown” instead of pretending it passed cleanly.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <caption className="sr-only">Alive thresholds by strictness</caption>
              <thead>
                <tr className="border-b border-white/10 text-left text-xs uppercase tracking-widest text-muted">
                  <th className="py-2 pr-2 font-semibold">Strictness</th>
                  <th className="py-2 pr-2 text-right font-semibold">Min liquidity</th>
                  <th className="py-2 pr-2 text-right font-semibold">Min volume</th>
                  <th className="py-2 text-right font-semibold">Min price retained</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-white/5"><td className="py-2 pr-2 font-semibold">Strict</td><td className="py-2 pr-2 text-right tnum">$25,000</td><td className="py-2 pr-2 text-right tnum">$5,000</td><td className="py-2 text-right tnum">25%</td></tr>
                <tr className="border-b border-white/5"><td className="py-2 pr-2 font-semibold">Standard</td><td className="py-2 pr-2 text-right tnum">$5,000</td><td className="py-2 pr-2 text-right tnum">$1,000</td><td className="py-2 text-right tnum">10%</td></tr>
                <tr><td className="py-2 pr-2 font-semibold">Lenient</td><td className="py-2 pr-2 text-right tnum">$1,000</td><td className="py-2 pr-2 text-right tnum">$100</td><td className="py-2 text-right tnum">1%</td></tr>
              </tbody>
            </table>
          </div>
        </GlassCard>
      </Reveal>

      <Reveal delay={80}>
        <GlassCard label="Verdict rules">
          <SectionHeading num="02" title="Verdict rules" />
          <div className="space-y-3">
            {LADDER.map((step, i) => (
              <Reveal key={step.name} delay={i * 140}>
                <div
                  className="rounded-lg border border-white/8 bg-white/[0.02] p-3"
                  style={{ borderLeft: `3px solid ${step.color}` }}
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-display text-sm font-bold tracking-wide" style={{ color: step.color }}>
                      {step.name}
                    </span>
                    <span className="text-sm text-muted">{step.desc}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {step.chips.map((c) => (
                      <span key={c} className="chip tnum">{c}</span>
                    ))}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-widest text-muted">Cause tags</h3>
          <ul className="space-y-1 text-sm text-muted">
            <li><strong className="text-ink">Liquidity pulled</strong> — liquidity below the Lenient floor.</li>
            <li><strong className="text-ink">Volume dried up</strong> — volume below the Lenient floor (or none observed).</li>
            <li><strong className="text-ink">Price collapse</strong> — price retained below the Lenient floor.</li>
            <li><strong className="text-ink">Stillborn — never traded</strong> — no volume ever observed and no liquidity.</li>
          </ul>
        </GlassCard>
      </Reveal>

      <Reveal delay={80}>
        <GlassCard label="Cohorts and survival curves">
          <SectionHeading num="03" title="Cohorts &amp; survival curves" />
          <p className="text-sm text-muted">
            A <strong className="text-ink">cohort</strong> is all pools launched on the same UTC calendar day on the same DEX
            (launchpad). Survival is measured at days <span className="tnum">1, 3, 7, 14, 30</span> after launch. A day is only
            measured over pools old enough to have reached it; days with no measurable pools show “—”, never a guessed
            number. Median lifespan is the median of each pool’s lifespan — the death day when a pool died, otherwise its
            current age (censored, i.e. still alive).
          </p>
          <p className="mt-3 text-sm text-muted">
            Day-N status is derived from that day’s OHLCV candle (volume that day + close vs launch close) because
            historical liquidity is not available from any public endpoint. The liquidity leg is therefore checked only at
            the latest observation.
          </p>
        </GlassCard>
      </Reveal>

      <Reveal delay={80}>
        <GlassCard label="Data sources">
          <SectionHeading num="04" title="Data sources" />
          <p className="text-sm text-muted">
            Live data comes from the GeckoTerminal public API (no key required). When a CoinGecko Pro onchain API key is
            configured (<code className="font-mono">COINGECKO_API_KEY</code>), the same endpoints are served from
            api.coingecko.com with a higher rate limit. All figures shown are fetched from these sources or computed
            directly from them — nothing is invented.
          </p>
          <p className="mt-3 text-sm text-muted">
            Refresh cadence: the home ticker refreshes every 60 seconds; cohort data is rebuilt live from the API on
            each load and held in an in-memory cache for 3 minutes. <strong className="text-ink">There is no database
            in TOMBSTONE</strong> — no stored snapshots, no history files, no cron jobs. Every number is fetched live;
            restart the server and everything is re-fetched from the API.
          </p>
        </GlassCard>
      </Reveal>

      <Reveal delay={80}>
        <GlassCard label="Known limitations">
          <SectionHeading num="05" title="Known limitations" />
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
            <li>Public-tier list pagination caps at page 10 — only roughly the 200 newest pools are visible live at any moment.</li>
            <li>Historical liquidity is not available — day-N status uses that day’s volume + price retention; liquidity is checked only at the latest observation.</li>
            <li>The top-holders wallet list needs a CoinGecko Analyst key. Security checks (mint/freeze authority, honeypot, trust score) come from the token info endpoint and run whenever that record exists — the autopsy page shows the checks it could run and says plainly when it could not.</li>
            <li>Day-14 / day-30 survival is measured only over the OHLCV-enriched subset (prime-age pools per DEX with price history, plus Pro-tier Megafilter age windows). Coverage is thin by design — the public tier allows ~30 requests/minute — and small-n rows are flagged low-confidence. Nothing is extrapolated to hide that.</li>
            <li>Launch price is the first daily close (or first seen price) — for pools indexed late, the earliest observed price may already be after the real launch.</li>
          </ul>
        </GlassCard>
      </Reveal>

      <Reveal delay={80}>
        <GlassCard label="Sample-size policy">
          <SectionHeading num="06" title="Sample-size policy" />
          <p className="text-sm text-muted">
            A cohort or launchpad with <span className="tnum">n &lt; 10</span> is flagged <strong className="text-ink">low-confidence</strong>
            (“small n”) wherever it appears. Its survival % is still shown — with n always visible — so you can judge it
            yourself, but the headline “safest / deadliest launchpad” picks only use rows with n ≥ 10.
          </p>
          <p className="mt-4">
            <Link href="/graveyard" className="btn btn-primary">See the data →</Link>
          </p>
        </GlassCard>
      </Reveal>
    </div>
  );
}
