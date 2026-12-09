"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isValidSolanaAddress } from "./api";
import { IconSearch } from "./icons";

export default function TokenInput({ placeholder = "Paste a Solana token address…", autoFocus = false }: { placeholder?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const addr = value.trim();
    if (!isValidSolanaAddress(addr)) {
      setError("That does not look like a Solana token address — base58, 32–44 characters, no 0, O, I or l.");
      return;
    }
    setError(null);
    router.push(`/autopsy/${addr}`);
  };

  return (
    <form onSubmit={submit} noValidate className="w-full">
      <label htmlFor="token-address" className="sr-only">
        Solana token address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
            <IconSearch size={16} />
          </span>
          <input
            id="token-address"
            className="input pl-9 font-mono"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            placeholder={placeholder}
            autoFocus={autoFocus}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={error ? "token-address-error" : undefined}
          />
        </div>
        <button type="submit" className="btn btn-primary justify-center">
          Perform autopsy
        </button>
      </div>
      {error ? (
        <p id="token-address-error" role="alert" className="mt-2 text-sm text-dead">
          {error}
        </p>
      ) : null}
    </form>
  );
}
