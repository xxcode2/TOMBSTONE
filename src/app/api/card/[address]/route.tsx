/**
 * GET /api/card/[address] — Tombstone share card as a 1200×630 PNG
 * (next/og ImageResponse). Same verdict + stats as the autopsy page,
 * with CoinGecko attribution baked into the image.
 */
import { ImageResponse } from "next/og";
import { dataSourceLabel } from "@/lib/coingecko/client";
import { buildAutopsy, isValidSolanaAddress } from "@/lib/survival/autopsy";
import { CAUSE_LABELS, fmtPct, fmtUsd } from "@/lib/survival/definitions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VERDICT_COLOR: Record<string, string> = {
  ALIVE: "#B6FF3C",
  "ON LIFE SUPPORT": "#FFB020",
  DEAD: "#FF4D5E",
};

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ address: string }> },
) {
  const { address } = await ctx.params;
  if (!isValidSolanaAddress(address)) {
    return new Response("invalid address", { status: 400 });
  }
  let report;
  try {
    report = await buildAutopsy(address, dataSourceLabel());
  } catch {
    return new Response("upstream failed", { status: 502 });
  }
  if (!report.token && !report.pool) {
    return new Response("not found", { status: 404 });
  }
  const color = VERDICT_COLOR[report.verdict] ?? "#8A93A6";
  const name = report.name ?? "Unknown token";
  const symbol = report.symbol ?? "";
  const age =
    report.ageDays === 0
      ? "born today"
      : report.ageDays === 1
        ? "1 day old"
        : `${report.ageDays} days old`;
  const lifespan = report.lifespan.censored
    ? `alive ${report.lifespan.days}d and counting`
    : `lived ${report.lifespan.days}d`;
  const retention =
    report.priceRetention !== null
      ? `${(report.priceRetention * 100).toFixed(1)}% of launch price`
      : "price history unknown";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#07080B",
          color: "#E8ECF4",
          padding: 56,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 22, letterSpacing: 4, color: "#8A93A6" }}>
              TOMBSTONE · SOLANA TOKEN AUTOPSY
            </div>
            <div style={{ fontSize: 64, fontWeight: 800, marginTop: 12 }}>
              {`${name} ${symbol}`}
            </div>
            <div style={{ fontSize: 26, color: "#8A93A6", marginTop: 8 }}>
              {`Born ${report.pool?.createdAt?.slice(0, 10) ?? "unknown"} · ${age} · ${lifespan}`}
            </div>
          </div>
          <div
            style={{
              border: `4px solid ${color}`,
              color,
              borderRadius: 12,
              padding: "10px 22px",
              fontSize: 30,
              fontWeight: 800,
              transform: "rotate(-3deg)",
            }}
          >
            {report.verdict}
          </div>
        </div>
        <div style={{ display: "flex", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 20, color: "#8A93A6" }}>LIQUIDITY</span>
            <span style={{ fontSize: 40, fontWeight: 700 }}>
              {fmtUsd(report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null)}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 20, color: "#8A93A6" }}>24H VOLUME</span>
            <span style={{ fontSize: 40, fontWeight: 700 }}>
              {fmtUsd(report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null)}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 20, color: "#8A93A6" }}>PRICE RETAINED</span>
            <span style={{ fontSize: 40, fontWeight: 700 }}>{retention}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 20, color: "#8A93A6" }}>CAUSE</span>
            <span style={{ fontSize: 28, fontWeight: 700 }}>
              {report.causes.length > 0
                ? report.causes.map((c) => CAUSE_LABELS[c as keyof typeof CAUSE_LABELS] ?? c).join(" · ")
                : "—"}
            </span>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, color: "#8A93A6" }}>
          <span>Every token leaves a record. · tombstone</span>
          <span>{`Data by CoinGecko · ${fmtPct(report.cohort?.survival30d) !== "—" ? `${fmtPct(report.cohort?.survival30d)} of its cohort survived 30d` : "cohort data pending"}`}</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
