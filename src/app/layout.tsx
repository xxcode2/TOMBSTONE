import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import AuroraBackground from "@/components/AuroraBackground";
import SoulParticles from "@/components/SoulParticles";
import WalletProviders from "@/components/WalletProviders";
import AttributionBadge from "@/components/AttributionBadge";
import { IconSkull } from "@/components/icons";

const display = Space_Grotesk({ variable: "--font-display", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  // Absolute base so relative OG URLs resolve to the live site.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://tombstone-psi.vercel.app"),
  title: "TOMBSTONE — Solana Token Survival Index",
  description:
    "Every Solana token leaves a record. TOMBSTONE tracks which tokens survive launch — and which die — with live cohort survival curves from CoinGecko data.",
  openGraph: {
    title: "TOMBSTONE — Solana Token Survival Index",
    description: "Most Solana tokens die within days. We keep the receipts.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "TOMBSTONE — Solana Token Survival Index",
    description: "Most Solana tokens die within days. We keep the receipts.",
  },
};

const NAV = [
  { href: "/graveyard", label: "Graveyard" },
  { href: "/obituary", label: "Obituary" },
  { href: "/wallet", label: "Wallet" },
  { href: "/methodology", label: "Methodology" },
  { href: "/embed", label: "Embed" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="grain relative min-h-full flex flex-col">
        <AuroraBackground />
        <SoulParticles />
        <WalletProviders>
          <header className="sticky top-0 z-40 border-b border-white/8 bg-[#07080b]/80 backdrop-blur-md">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
              <Link href="/" className="flex items-center gap-2.5" aria-label="TOMBSTONE home">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-alive">
                  <IconSkull size={20} />
                </span>
                <span className="font-display text-xl font-bold tracking-[0.18em] text-ink">
                  TOMBSTONE
                </span>
              </Link>
              <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
                {NAV.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-white/5 hover:text-ink"
                  >
                    {l.label}
                  </Link>
                ))}
              </nav>
              <Link href="/graveyard" className="btn btn-primary hidden sm:inline-flex">
                Enter the Graveyard
              </Link>
            </div>
            <nav aria-label="Primary mobile" className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
              {NAV.map((l) => (
                <Link key={l.href} href={l.href} className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium text-muted hover:bg-white/5 hover:text-ink">
                  {l.label}
                </Link>
              ))}
            </nav>
          </header>

          <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{children}</main>

          <footer className="relative z-10 border-t border-white/8">
            <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-center gap-2 text-sm text-muted">
                <IconSkull size={16} />
                <span>TOMBSTONE — every token leaves a record.</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <AttributionBadge />
                <Link href="/methodology" className="text-muted underline-offset-4 hover:text-ink hover:underline">
                  Methodology
                </Link>
                <a
                  href="https://github.com/xxcode2/TOMBSTONE"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted underline-offset-4 hover:text-ink hover:underline"
                >
                  GitHub
                </a>
              </div>
            </div>
          </footer>
        </WalletProviders>
      </body>
    </html>
  );
}
