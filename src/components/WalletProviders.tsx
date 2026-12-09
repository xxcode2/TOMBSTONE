"use client";

import type { ReactNode } from "react";

/**
 * Wallet providers wrapper.
 *
 * NOTE (2026-12-09): the Solana wallet-adapter packages
 * (@solana/wallet-adapter-*, @solana/web3.js) were intentionally REMOVED
 * from package.json — nothing in src imported them, and their peer
 * dependency conflict (web3.js v3 vs the adapter's ^1.99.0 peer) broke
 * `npm install` on Vercel. Wallet Pulse therefore stays read-only via
 * direct Solana JSON-RPC calls (paste an address, no signing). To wire a
 * real connect button later, reinstall the adapter packages at mutually
 * compatible versions and wrap children in ConnectionProvider +
 * WalletProvider + WalletModalProvider here.
 */
export default function WalletProviders({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
