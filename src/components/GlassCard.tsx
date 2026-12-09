import type { ReactNode } from "react";

export default function GlassCard({
  children,
  className = "",
  label,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <section className={`glass p-5 ${className}`} aria-label={label}>
      {children}
    </section>
  );
}
