"use client";

export type Strictness = "strict" | "standard" | "lenient";

export default function FilterBar({
  strictness,
  onStrictness,
  dex,
  dexOptions,
  onDex,
  minLiquidity,
  onMinLiquidity,
}: {
  strictness: Strictness;
  onStrictness: (s: Strictness) => void;
  dex: string;
  dexOptions: string[];
  onDex: (d: string) => void;
  minLiquidity: number;
  onMinLiquidity: (n: number) => void;
}) {
  const strictnessBtn = (s: Strictness, label: string) => (
    <button
      key={s}
      type="button"
      onClick={() => onStrictness(s)}
      aria-pressed={strictness === s}
      className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
        strictness === s ? "bg-spectral text-white" : "text-muted hover:bg-white/5 hover:text-ink"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="glass flex flex-wrap items-end gap-4 p-4" role="group" aria-label="Graveyard filters">
      <div>
        <label htmlFor="strictness" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">
          Strictness
        </label>
        <div id="strictness" className="flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {strictnessBtn("strict", "Strict")}
          {strictnessBtn("standard", "Standard")}
          {strictnessBtn("lenient", "Lenient")}
        </div>
      </div>
      <div>
        <label htmlFor="dex-filter" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">
          Launchpad / DEX
        </label>
        <select id="dex-filter" className="input w-48 bg-crypt" value={dex} onChange={(e) => onDex(e.target.value)}>
          <option value="all">All launchpads</option>
          {dexOptions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="min-liq" className="mb-1 block text-xs font-semibold uppercase tracking-widest text-muted">
          Min initial liquidity (fresh pools)
        </label>
        <select
          id="min-liq"
          className="input w-48 bg-crypt"
          value={String(minLiquidity)}
          onChange={(e) => onMinLiquidity(Number(e.target.value))}
        >
          <option value="0">Any</option>
          <option value="1000">$1,000+</option>
          <option value="5000">$5,000+</option>
          <option value="25000">$25,000+</option>
        </select>
      </div>
      <p className="max-w-sm text-xs leading-relaxed text-muted">
        The liquidity filter applies to the fresh-pools list below (per-pool reserves are known there). Cohort and
        league rows carry no per-cohort FDV in the API, so they are not filtered by it.
      </p>
    </div>
  );
}
