/**
 * GET /api/card/[address] — Tombstone share card as a 1200×630 PNG
 * (next/og ImageResponse). Same verdict + stats as the autopsy page,
 * with CoinGecko attribution baked into the image.
 *
 * Design matches the reference Tombstone card: an arched frame with
 * the neon tombstone brand art on top, "HERE LIES", token name +
 * $SYMBOL, birth—present dates, "Lived Xd and counting", the verdict
 * badge, three stat boxes (LIQUIDITY / 24H VOLUME / PRICE KEPT) and a
 * "Data by CoinGecko · tombstone" footer. The brand art is embedded
 * as a data URI from public/images/tombstone-card.png (a 320px
 * downscale of the brand PNG) so Satori can render it without any
 * network fetch; if the file is missing the card still renders
 * without the art rather than failing.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { dataSourceLabel } from "@/lib/coingecko/client";
import { buildAutopsy, isValidSolanaAddress } from "@/lib/survival/autopsy";
import { fmtPct, fmtUsd } from "@/lib/survival/definitions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VERDICT_COLOR: Record<string, string> = {
  ALIVE: "#B6FF3C",
  "ON LIFE SUPPORT": "#FFB020",
  DEAD: "#FF4D5E",
};

/** Brand art as a data URI, read once and cached for the process. */
let artDataUri: string | null | undefined;
async function tombstoneArt(): Promise<string | null> {
  if (artDataUri !== undefined) return artDataUri;
  try {
    const buf = await readFile(
      path.join(process.cwd(), "public/images/tombstone-card.png"),
    );
    artDataUri = `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    artDataUri = null;
  }
  return artDataUri;
}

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
  const art = await tombstoneArt();
  const color = VERDICT_COLOR[report.verdict] ?? "#8A93A6";
  const name = report.name ?? "Unknown token";
  const symbol = report.symbol ?? "";
  const born = report.pool?.createdAt?.slice(0, 10) ?? "unknown";
  const end = report.lifespan.censored
    ? "present"
    : report.deathDay !== null && report.pool?.createdAt
      ? new Date(
          new Date(report.pool.createdAt).getTime() +
            report.deathDay * 86_400_000,
        )
          .toISOString()
          .slice(0, 10)
      : "unknown";
  const lived = report.lifespan.censored
    ? `Lived ${report.lifespan.days}d and counting`
    : `Lived ${report.lifespan.days}d`;
  // Long names shrink so the card never overflows its arch.
  const nameSize = name.length > 28 ? 26 : name.length > 20 ? 32 : 42;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#07080B",
          color: "#E8ECF4",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            width: 640,
            height: 606,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            borderTopLeftRadius: 320,
            borderTopRightRadius: 320,
            borderBottomLeftRadius: 20,
            borderBottomRightRadius: 20,
            border: "1px solid rgba(255,255,255,0.12)",
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.02))",
            paddingTop: 28,
          }}
        >
          {art ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={art} alt="" width={160} height={153} />
          ) : null}
          <div style={{ fontSize: 15, letterSpacing: 6, color: "#8A93A6", marginTop: 8 }}>
            HERE LIES
          </div>
          <div style={{ fontSize: nameSize, fontWeight: 800, marginTop: 6 }}>
            {name}
          </div>
          {symbol ? (
            <div style={{ fontSize: 22, color: "#7C5CFF", marginTop: 2 }}>
              {`$${symbol}`}
            </div>
          ) : null}
          <div style={{ fontSize: 16, color: "#8A93A6", marginTop: 6 }}>
            {`${born} — ${end}`}
          </div>
          <div style={{ fontSize: 18, marginTop: 4 }}>{lived}</div>
          <div
            style={{
              border: `3px solid ${color}`,
              color,
              borderRadius: 10,
              padding: "6px 20px",
              fontSize: 22,
              fontWeight: 800,
              marginTop: 12,
              transform: "rotate(-2deg)",
            }}
          >
            {report.verdict}
          </div>
          <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
            {(
              [
                ["LIQUIDITY", fmtUsd(report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null)],
                ["24H VOLUME", fmtUsd(report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null)],
                ["PRICE KEPT", fmtPct(report.priceRetention)],
              ] as Array<[string, string]>
            ).map(([label, value]) => (
              <div
                key={label}
                style={{
                  width: 176,
                  display: "flex",
                  flexDirection: "column",
                  border: "1px solid rgba(255,255,255,0.10)",
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.03)",
                  padding: 10,
                }}
              >
                <span style={{ fontSize: 11, letterSpacing: 2, color: "#8A93A6" }}>{label}</span>
                <span style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{value}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 13, color: "#8A93A6", marginTop: 12 }}>
            Data by CoinGecko · tombstone
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
