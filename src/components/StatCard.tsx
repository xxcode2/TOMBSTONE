import type { ReactNode } from "react";
import GlassCard from "./GlassCard";

export default function StatCard({
  label,
  value,
  sub,
  tone = "ink",
  children,
  className = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "ink" | "alive" | "support" | "dead";
  children?: ReactNode;
  className?: string;
}) {
  const toneClass =
    tone === "alive" ? "text-alive" : tone === "support" ? "text-support" : tone === "dead" ? "text-dead" : "text-ink";
  return (
    <GlassCard label={label} className={className}>
      <p className="text-xs font-semibold uppercase tracking-widest text-muted">{label}</p>
      <p className={`mt-2 font-display text-3xl font-bold sm:text-4xl ${toneClass}`}>{value}</p>
      {sub ? <p className="mt-1 text-sm text-muted">{sub}</p> : null}
      {children}
    </GlassCard>
  );
}
