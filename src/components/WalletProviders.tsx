"use client";

import type { ReactNode } from "react";

/**
 * Wallet providers wrapper.
 *
 * NOTE (dependency gap, 2026-12-09): @solana/wallet-adapter-react and
 * @solana/web3.js are listed in the task brief but are NOT installed in
 * this repo and package.json is outside this agent's ownership, so the
 * adapter providers cannot be imported (a static import would fail the
 * build). This wrapper is therefore a pass-through today; the Wallet
 * Pulse page works read-only via direct Solana JSON-RPC calls instead
 * (paste an address, no signing). Once the adapter packages are
 * installed, wrap children in ConnectionProvider + WalletProvider +
 * WalletModalProvider here.
 */
export default function WalletProviders({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
