import type { Metadata } from "next";
import { headers } from "next/headers";
import { dataSourceLabel } from "@/lib/coingecko/client";
import { siteBaseUrl } from "@/lib/site";
import { buildAutopsy, isValidSolanaAddress } from "@/lib/survival/autopsy";
import { fmtPct, fmtUsd } from "@/lib/survival/definitions";
import AutopsyClient from "./AutopsyClient";

/**
 * Per-token Open Graph / Twitter meta so a shared autopsy renders its
 * Tombstone card image on X. Without og:image + summary_large_image,
 * X shows a bare link — that was the bug: the page only had the
 * generic site title and twitter:card "summary".
 *
 * The meta is built from the same live report as the page (cached +
 * coalesced server-side, so the client fetch below mostly reuses it).
 * Any failure falls back to the generic site meta — a broken upstream
 * must never break the page itself.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ address: string }>;
}): Promise<Metadata> {
  const { address } = await params;
  const host = (await headers()).get("host");
  const base = siteBaseUrl(host);
  const cardUrl = `${base}/api/card/${address}`;
  const pageUrl = `${base}/autopsy/${address}`;

  if (!isValidSolanaAddress(address)) {
    return { title: "Invalid address — TOMBSTONE" };
  }
  let report;
  try {
    report = await buildAutopsy(address, dataSourceLabel());
  } catch {
    return {
      title: "Autopsy unavailable — TOMBSTONE",
      openGraph: { url: pageUrl, images: [{ url: cardUrl, width: 1200, height: 630 }] },
      twitter: { card: "summary_large_image", images: [cardUrl] },
    };
  }
  if (!report.token && !report.pool) {
    return {
      title: "Token not found — TOMBSTONE",
      openGraph: { url: pageUrl, images: [{ url: cardUrl, width: 1200, height: 630 }] },
      twitter: { card: "summary_large_image", images: [cardUrl] },
    };
  }

  const name = report.name ?? "Unknown token";
  const symbol = report.symbol ? ` $${report.symbol}` : "";
  const title = `${name}${symbol} — ${report.verdict} · TOMBSTONE`;
  const lived = report.lifespan.censored
    ? `alive ${report.lifespan.days}d and counting`
    : `lived ${report.lifespan.days}d`;
  const description =
    `${name}${symbol}: ${report.verdict} — ${lived}. ` +
    `Liquidity ${fmtUsd(report.pool?.reserveUsd ?? report.token?.totalReserveUsd ?? null)}, ` +
    `24h volume ${fmtUsd(report.token?.volume24hUsd ?? report.pool?.volume24hUsd ?? null)}, ` +
    `price kept ${fmtPct(report.priceRetention)}. Autopsy by TOMBSTONE, the Solana Token Survival Index.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: pageUrl,
      type: "website",
      images: [{ url: cardUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [cardUrl],
    },
  };
}

export default async function AutopsyPage({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const { address } = await params;
  return <AutopsyClient address={address} />;
}
