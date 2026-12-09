/**
 * GET /api/wallet/[address]
 * Server-side proxy for Solana getTokenAccountsByOwner.
 *
 * The public mainnet RPC (api.mainnet-beta.solana.com) works from a
 * server IP but returns 403 for many browser clients, so the wallet
 * page must not call it directly — it calls this route instead. The
 * primary RPC is tried first; on failure (non-200, 403/429, timeout)
 * it falls back once to the free Ankr endpoint. If every RPC fails,
 * the response is an honest 502 with no invented holdings.
 * No database, no key, no new dependency.
 */
import { NextResponse } from "next/server";
import { isValidSolanaAddress } from "@/lib/survival/autopsy";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const FALLBACK_RPC_URL = "https://rpc.ankr.com/solana";
const RPC_TIMEOUT_MS = 10_000;

interface Holding {
  mint: string;
  uiAmount: number;
  decimals: number;
}

interface RpcTokenAccount {
  account: {
    data: {
      parsed: {
        info: { mint: string; tokenAmount: { uiAmount: number; decimals: number } };
      };
    };
  };
}

function rpcUrls(): string[] {
  const urls = [
    process.env.SOLANA_RPC_URL,
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
    "https://api.mainnet-beta.solana.com",
    FALLBACK_RPC_URL,
  ].filter((u): u is string => Boolean(u));
  return [...new Set(urls)];
}

async function fetchHoldings(rpcUrl: string, address: string, signal: AbortSignal): Promise<Holding[]> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTokenAccountsByOwner",
      params: [
        address,
        { programId: TOKEN_PROGRAM_ID },
        { encoding: "jsonParsed" },
      ],
    }),
    signal,
  });
  if (!res.ok) {
    throw new Error(`RPC ${res.status} ${res.statusText || "error"}`);
  }
  const json = (await res.json()) as {
    result?: { value?: RpcTokenAccount[] };
    error?: { message?: string };
  };
  if (json.error) throw new Error(json.error.message ?? "RPC error");
  const accounts = json.result?.value ?? [];
  return accounts
    .map((a) => {
      const info = a.account.data.parsed.info;
      return { mint: info.mint, uiAmount: info.tokenAmount.uiAmount, decimals: info.tokenAmount.decimals };
    })
    .filter((h) => h.uiAmount > 0)
    .sort((a, b) => b.uiAmount - a.uiAmount)
    .slice(0, 10);
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ address: string }> },
) {
  const { address } = await ctx.params;
  if (!isValidSolanaAddress(address)) {
    return NextResponse.json(
      {
        error: "invalid_address",
        message: "That does not look like a Solana wallet address — base58, 32–44 characters.",
      },
      { status: 400 },
    );
  }
  const addr = address.trim();
  for (const url of rpcUrls()) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS);
    try {
      const holdings = await fetchHoldings(url, addr, controller.signal);
      return NextResponse.json({ address: addr, fetchedAt: new Date().toISOString(), holdings });
    } catch {
      // Try the next RPC in the list; the final failure is reported below.
    } finally {
      clearTimeout(timer);
    }
  }
  return NextResponse.json(
    {
      error: "rpc_unavailable",
      message: "Solana RPC is blocking this request right now — try again in a minute",
    },
    { status: 502 },
  );
}
