"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtUsd } from "@/lib/survival/definitions";
import type { Verdict } from "@/lib/survival/definitions";
import { useApi, type AutopsyReport, isValidSolanaAddress, shortAddr } from "@/components/api";
import AttributionBadge from "@/components/AttributionBadge";
import EmptyState from "@/components/EmptyState";
import GlassCard from "@/components/GlassCard";
import VerdictStamp from "@/components/VerdictStamp";
import { IconWallet } from "@/components/icons";
import Link from "next/link";

const RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

interface Holding {
  mint: string;
  uiAmount: number;
  decimals: number;
}

interface RpcTokenAccount {
  account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmount: number; decimals: number } } } } };
}

function HoldingRow({ holding }: { holding: Holding }) {
  const { data, status, error } = useApi<AutopsyReport>(`/api/autopsy/${holding.mint}`);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <Link href={`/autopsy/${holding.mint}`} className="font-semibold hover:underline">
          {data?.name ?? data?.symbol ?? shortAddr(holding.mint)}
        </Link>
        <p className="font-mono text-xs text-muted">
          {shortAddr(holding.mint, 6, 6)} · balance <span className="tnum">{holding.uiAmount.toLocaleString("en-US")}</span>
          {data?.token?.priceUsd != null ? <> · ≈ {fmtUsd(holding.uiAmount * data.token.priceUsd)}</> : null}
        </p>
        {status === "error" ? <p className="text-xs text-dead">{error?.message ?? "Could not check this token."}</p> : null}
      </div>
      {status === "loading" ? (
        <span className="shimmer inline-block h-7 w-24 rounded-full" />
      ) : data ? (
        <VerdictStamp verdict={data.verdict} size="sm" />
      ) : (
        <span className="chip text-muted">unchecked</span>
      )}
    </li>
  );
}

export default function WalletPage() {
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [holdings, setHoldings] = useState<Holding[] | null>(null);
  const [checkedAddress, setCheckedAddress] = useState<string | null>(null);
  const [showAddress, setShowAddress] = useState(false);

  const scan = useCallback(async () => {
    const addr = address.trim();
    if (!isValidSolanaAddress(addr)) {
      setError("That does not look like a Solana wallet address — base58, 32–44 characters.");
      return;
    }
    setError(null);
    setLoading(true);
    setHoldings(null);
    try {
      const res = await fetch(RPC_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTokenAccountsByOwner",
          params: [
            addr,
            { programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" },
            { encoding: "jsonParsed" },
          ],
        }),
      });
      const json = (await res.json()) as {
        result?: { value?: RpcTokenAccount[] };
        error?: { message?: string };
      };
      if (json.error) throw new Error(json.error.message ?? "RPC error");
      const accounts = json.result?.value ?? [];
      const list: Holding[] = accounts
        .map((a) => {
          const info = a.account.data.parsed.info;
          return { mint: info.mint, uiAmount: info.tokenAmount.uiAmount, decimals: info.tokenAmount.decimals };
        })
        .filter((h) => h.uiAmount > 0)
        .sort((a, b) => b.uiAmount - a.uiAmount)
        .slice(0, 10);
      setHoldings(list);
      setCheckedAddress(addr);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to read token accounts from the Solana RPC.");
    } finally {
      setLoading(false);
    }
  }, [address]);

  return (
    <div className="flex flex-col gap-6">
      <header className="fade-rise">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Wallet Pulse</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Check the pulse of your own holdings. Read-only — we never ask you to sign anything, and nothing leaves your
          browser except the address you paste and the autopsy lookups for its tokens.
        </p>
        <p className="mt-2 text-xs text-muted"><AttributionBadge /></p>
      </header>

      <GlassCard label="Connect wallet">
        <div className="flex items-start gap-3">
          <span className="text-spectral"><IconWallet size={22} /></span>
          <div className="flex-1">
            <h2 className="font-display text-lg font-bold">Paste your wallet address</h2>
            <p className="mt-1 text-sm text-muted">
              Wallet-adapter connect is not wired up in this build (the adapter packages are not installed — see the
              note below), so paste your address instead. We read your top 10 token accounts via the Solana RPC and run
              an autopsy on each mint.
            </p>
          </div>
        </div>
        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void scan();
          }}
        >
          <label htmlFor="wallet-address" className="sr-only">Solana wallet address</label>
          <input
            id="wallet-address"
            className="input flex-1 font-mono"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setError(null);
            }}
            placeholder="Your Solana wallet address…"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn btn-primary justify-center" disabled={loading}>
            {loading ? "Reading wallet…" : "Check my pulse"}
          </button>
        </form>
        {error ? <p role="alert" className="mt-2 text-sm text-dead">{error}</p> : null}
        <p className="mt-3 text-xs text-muted">
          RPC endpoint: <code className="font-mono">{RPC_URL}</code> (override with NEXT_PUBLIC_SOLANA_RPC_URL).
          PnL is unavailable on the public tier — cost basis is not exposed by the free endpoints, so we do not guess it.
        </p>
      </GlassCard>

      {loading ? (
        <GlassCard label="Loading holdings">
          <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="shimmer h-12 rounded-lg" />)}</div>
        </GlassCard>
      ) : null}

      {holdings !== null ? (
        holdings.length === 0 ? (
          <EmptyState
            title="No token holdings found"
            body="This wallet has no SPL token accounts with a non-zero balance (or the RPC returned none). Native SOL is not shown — only token accounts."
          />
        ) : (
          <HoldingList holdings={holdings} address={checkedAddress ?? ""} showAddress={showAddress} onToggleShow={() => setShowAddress((s) => !s)} />
        )
      ) : null}
    </div>
  );
}

function HoldingList({
  holdings,
  address,
  showAddress,
  onToggleShow,
}: {
  holdings: Holding[];
  address: string;
  showAddress: boolean;
  onToggleShow: () => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <GlassCard label="Portfolio pulse">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold">My portfolio pulse</h2>
            <p className="mt-1 font-mono text-sm text-muted">
              {showAddress ? address : shortAddr(address, 6, 6)}
              <button type="button" onClick={onToggleShow} className="ml-3 text-xs font-semibold text-spectral hover:underline">
                {showAddress ? "Hide address" : "Show address"}
              </button>
            </p>
          </div>
          <PulseScore holdings={holdings} />
        </div>
        <ul className="mt-2 divide-y divide-white/5">
          {holdings.map((h) => (
            <HoldingRow key={h.mint} holding={h} />
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          Dead holdings are shown with a red stamp. PnL is unavailable on the public tier — the free endpoints expose no
          cost basis, so we show value at current price only where a price is known.
        </p>
      </GlassCard>
    </div>
  );
}

/** Portfolio health score: % of checked holdings ALIVE. Computed client-side from each row's verdict via a shared fetch. */
function PulseScore({ holdings }: { holdings: Holding[] }) {
  const [score, setScore] = useState<{ alive: number; checked: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const results = await Promise.all(
          holdings.map(async (h) => {
            const res = await fetch(`/api/autopsy/${h.mint}`);
            if (!res.ok) return null;
            const j = (await res.json()) as AutopsyReport;
            return j.verdict;
          }),
        );
        if (cancelled) return;
        const checked = results.filter((v): v is Verdict => v !== null);
        setScore({ alive: checked.filter((v) => v === "ALIVE").length, checked: checked.length });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) return <p className="text-sm text-muted">Health score unavailable.</p>;
  if (!score) return <span className="shimmer inline-block h-10 w-32 rounded-lg" />;
  if (score.checked === 0) return <p className="text-sm text-muted">No holdings could be checked.</p>;
  const pct = Math.round((score.alive / score.checked) * 100);
  return (
    <div className="text-right">
      <p className="font-display text-3xl font-bold tnum">
        <span className={pct >= 50 ? "text-alive" : pct >= 25 ? "text-support" : "text-dead"}>{pct}%</span>
      </p>
      <p className="text-xs text-muted">
        portfolio health · {score.alive} of {score.checked} checked holdings alive
      </p>
    </div>
  );
}
