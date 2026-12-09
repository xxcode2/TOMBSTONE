"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Animated count-up / odometer number. Counts from 0 to the live value
 * (~600ms) the first time it scrolls into view, and re-animates from the
 * previous value when the value updates (e.g. a data refresh). The
 * `format` callback receives the raw animated value, so percentages keep
 * their decimals; without it the value renders as a rounded integer.
 * Respects prefers-reduced-motion (final value immediately) and starts
 * immediately when IntersectionObserver is unavailable.
 */
export default function OdometerNumber({
  value,
  format,
  duration = 600,
  className = "",
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  // Start counting only once the number is actually on screen.
  const [started, setStarted] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  const prev = useRef(0);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setStarted(true);
          obs.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!started) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = prev.current;
    const start = performance.now();
    const dur = reduced ? 0 : duration;
    let raf = 0;
    const tick = (t: number) => {
      const p = dur === 0 ? 1 : Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(from + (value - from) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else prev.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, started]);

  const text = format ? format(display) : Math.round(display).toLocaleString("en-US");
  return (
    <span ref={ref} className={`tnum ${className}`}>
      {text}
    </span>
  );
}
