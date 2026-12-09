import { CAUSE_LABELS, fmtPct, fmtUsd } from "@/lib/survival/definitions";
import type { AutopsyReport } from "@/lib/survival/autopsy";
import { TombstoneArt } from "./BrandArt";
import VerdictStamp from "./VerdictStamp";

export default function TombstoneCard({ report }: { report: AutopsyReport }) {
  const born = report.pool?.createdAt?.slice(0, 10) ?? "unknown";
  const died =
    !report.lifespan.censored && report.deathDay !== null
      ? `died day ${report.deathDay}`
      : report.lifespan.censored
        ? "still alive"
        : "death day unknown";
  const lifespan = report.lifespan.censored
    ? `${report.lifespan.days}d and counting`
    : `${report.lifespan.days}d`;

  return (
    <div
      className="mx-auto w-full max-w-md rounded-t-[10rem] border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] px-6 pb-8 pt-16 text-center shadow-2xl"
      role="img"
      aria-label={`Tombstone for ${report.name ?? "unknown token"} ${report.symbol ?? ""}. Verdict: ${report.verdict}. Lifespan ${lifespan}.`}
    >
      <TombstoneArt width={168} height={161} className="mx-auto -mt-4 w-40" />
      <p className="mt-2 text-xs font-semibold uppercase tracking-[0.3em] text-muted">Here lies</p>
      <p className="mt-2 font-display text-3xl font-bold leading-tight">{report.name ?? "Unknown token"}</p>
      {report.symbol ? <p className="mt-1 font-mono text-lg text-spectral">${report.symbol}</p> : null}
      <p className="mt-3 font-mono text-sm text-muted">
        {born} — {report.lifespan.censored ? "present" : died}
      </p>
      <p className="mt-1 text-sm text-muted">
        Lived <span className="tnum font-semibold text-ink">{lifespan}</span>
        {report.ageDays > 0 ? <> · age <span className="tnum">{report.ageDays}d</span></> : null}
      </p>

      <div className="mt-5 flex justify-center">
        <VerdictStamp verdict={report.verdict} />
      </div>

      <dl className="mt-6 grid grid-cols-3 gap-3 text-left">
        <div className="rounded-lg border border-white/8 bg-white/[0.03] p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-widest text-muted">Liquidity</dt>
          <dd className="mt-1 text-sm font-bold tnum">{fmtUsd(report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null)}</dd>
        </div>
        <div className="rounded-lg border border-white/8 bg-white/[0.03] p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-widest text-muted">24h volume</dt>
          <dd className="mt-1 text-sm font-bold tnum">{fmtUsd(report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null)}</dd>
        </div>
        <div className="rounded-lg border border-white/8 bg-white/[0.03] p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-widest text-muted">Price kept</dt>
          <dd className="mt-1 text-sm font-bold tnum">{fmtPct(report.priceRetention)}</dd>
        </div>
      </dl>

      {report.causes.length > 0 ? (
        <p className="mt-4 text-xs text-muted">
          Cause: {report.causes.map((c) => CAUSE_LABELS[c as keyof typeof CAUSE_LABELS] ?? c).join(" · ")}
        </p>
      ) : null}
      <p className="mt-2 text-[11px] text-muted">Data by CoinGecko · tombstone</p>
    </div>
  );
}
