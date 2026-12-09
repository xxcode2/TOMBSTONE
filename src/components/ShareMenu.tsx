"use client";

import { useState } from "react";
import { IconCheck, IconCopy, IconShare } from "./icons";

export default function ShareMenu({ address, name, verdict }: { address: string; name: string | null; verdict: string }) {
  const [copied, setCopied] = useState<string | null>(null);

  const url = typeof window !== "undefined" ? `${window.location.origin}/autopsy/${address}` : `/autopsy/${address}`;
  const text = `${name ?? "This token"} — verdict: ${verdict}. Autopsy by TOMBSTONE, the Solana Token Survival Index.`;

  const copy = async (what: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };

  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Share this autopsy">
      <a className="btn" href={`/api/card/${address}`} download={`${address}-tombstone.png`}>
        <IconShare size={16} /> Download PNG
      </a>
      <button type="button" className="btn" onClick={() => void copy("link", url)}>
        <IconCopy size={16} /> {copied === "link" ? "Copied!" : "Copy link"}
      </button>
      <a className="btn" href={xUrl} target="_blank" rel="noopener noreferrer">
        <IconShare size={16} /> Share on X
      </a>
      <span className="self-center text-xs text-muted">
        {copied === "link" ? <IconCheck size={14} /> : null} Tag @coingecko_api and @superteam in your post.
      </span>
    </div>
  );
}
