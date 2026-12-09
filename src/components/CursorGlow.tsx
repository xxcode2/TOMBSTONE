"use client";

import { useEffect, useState } from "react";

/** Soft radial glow following the pointer. Disabled on touch / reduced motion. */
export default function CursorGlow() {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const onMove = (e: PointerEvent) => setPos({ x: e.clientX, y: e.clientY });
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  if (!pos) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-0 h-96 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-25 blur-3xl transition-transform duration-150"
      style={{
        left: pos.x,
        top: pos.y,
        background: "radial-gradient(circle, rgba(124,92,255,0.35), transparent 70%)",
      }}
    />
  );
}
