import GlassCard from "@/components/GlassCard";
import AttributionBadge from "@/components/AttributionBadge";
import Link from "next/link";

export default function MethodologyPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="fade-rise">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Methodology</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Exactly how TOMBSTONE decides whether a token is alive, how cohorts are built, and what the data cannot tell us.
        </p>
        <p className="mt-2 text-xs text-muted"><AttributionBadge /></p>
      </header>

      <GlassCard label="What alive means">
        <h2 className="mb-3 font-display text-xl font-bold">What “alive” means</h2>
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

      <GlassCard label="Verdict rules">
        <h2 className="mb-3 font-display text-xl font-bold">Verdict rules</h2>
        <ul className="space-y-2 text-sm text-muted">
          <li><strong className="text-alive">ALIVE</strong> — passes the Standard thresholds.</li>
          <li><strong className="text-support">ON LIFE SUPPORT</strong> — fails Standard but passes Lenient.</li>
          <li><strong className="text-dead">DEAD</strong> — fails even Lenient.</li>
        </ul>
        <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-widest text-muted">Cause tags</h3>
        <ul className="space-y-1 text-sm text-muted">
          <li><strong className="text-ink">Liquidity pulled</strong> — liquidity below the Lenient floor.</li>
          <li><strong className="text-ink">Volume dried up</strong> — volume below the Lenient floor (or none observed).</li>
          <li><strong className="text-ink">Price collapse</strong> — price retained below the Lenient floor.</li>
          <li><strong className="text-ink">Stillborn — never traded</strong> — no volume ever observed and no liquidity.</li>
        </ul>
      </GlassCard>

      <GlassCard label="Cohorts and survival curves">
        <h2 className="mb-3 font-display text-xl font-bold">Cohorts &amp; survival curves</h2>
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

      <GlassCard label="Data sources">
        <h2 className="mb-3 font-display text-xl font-bold">Data sources</h2>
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

      <GlassCard label="Known limitations">
        <h2 className="mb-3 font-display text-xl font-bold">Known limitations</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
          <li>Public-tier list pagination caps at page 10 — only roughly the 200 newest pools are visible live at any moment.</li>
          <li>Historical liquidity is not available — day-N status uses that day’s volume + price retention; liquidity is checked only at the latest observation.</li>
          <li>Top holders and security flags (mint/freeze authority, honeypot checks) are unavailable without a CoinGecko Analyst key. The autopsy page says so instead of faking them.</li>
          <li>Day-14 / day-30 survival is measured only over the small OHLCV-enriched subset (top pools per DEX with price history). Coverage is thin by design — the public tier allows ~30 requests/minute — and small-n rows are flagged low-confidence. Nothing is extrapolated to hide that.</li>
          <li>Launch price is the first daily close (or first seen price) — for pools indexed late, the earliest observed price may already be after the real launch.</li>
        </ul>
      </GlassCard>

      <GlassCard label="Sample-size policy">
        <h2 className="mb-3 font-display text-xl font-bold">Sample-size policy</h2>
        <p className="text-sm text-muted">
          A cohort or launchpad with <span className="tnum">n &lt; 10</span> is flagged <strong className="text-ink">low-confidence</strong>
          (“small n”) wherever it appears. Its survival % is still shown — with n always visible — so you can judge it
          yourself, but the headline “safest / deadliest launchpad” picks only use rows with n ≥ 10.
        </p>
        <p className="mt-4">
          <Link href="/graveyard" className="btn btn-primary">See the data →</Link>
        </p>
      </GlassCard>
    </div>
  );
}
