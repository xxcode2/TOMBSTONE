"use client";

import { useEffect, useRef, useState } from "react";

/** Scroll-reveal wrapper: fades + rises once when the section enters
 * the viewport. No new dependency — plain IntersectionObserver + CSS.
 * Content is visible immediately when IO is unavailable. The transform
 * is visual only, so revealing never changes page height (no layout
 * shift). Under prefers-reduced-motion the global media query collapses
 * the transition, so content appears at once. */
export default function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Visible immediately when IntersectionObserver is unavailable
  // (no JS-driven reveal possible) — no setState in the effect.
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`reveal ${visible ? "is-visible" : ""} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
