/**
 * GET /obituary/rss.xml — RSS feed with the current weekly note as its
 * single item. Generated live on each request (no storage); there is no
 * archive because the app keeps no database.
 */
import { NextResponse } from "next/server";
import { allPools, getLiveDataset } from "@/lib/coingecko/live";
import { generateObituary } from "@/lib/obituary/generate";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET() {
  const base =
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://tombstone.example";
  try {
    const ds = await getLiveDataset();
    const note = generateObituary(allPools(ds));
    const pubDate = new Date(note.generatedAt).toUTCString();
    const description = note.findings.map((f) => `- ${f}`).join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>TOMBSTONE — Weekly Obituary</title>
<link>${esc(base)}/obituary</link>
<description>The weekly survival report for Solana launchpads. Data by CoinGecko.</description>
<language>en</language>
<item>
<title>${esc(note.headline)}</title>
<link>${esc(base)}/obituary</link>
<guid>${esc(base)}/obituary#${esc(note.weekOf)}</guid>
<pubDate>${pubDate}</pubDate>
<description>${esc(description)}</description>
</item>
</channel>
</rss>`;
    return new NextResponse(xml, {
      headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
    });
  } catch {
    return new NextResponse("obituary unavailable", { status: 502 });
  }
}
