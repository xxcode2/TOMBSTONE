/**
 * Brand art — the TOMBSTONE neon tombstone + shadow-guardian mascot.
 * Both images are transparent-background PNG/WebP art (dark art on
 * alpha), so they sit directly on the page gradient with no black box;
 * a soft lime/violet glow behind each melts them into the graveyard
 * palette (bg #07080B→#0B0E14, Alive #B6FF3C, accent #7C5CFF).
 * The mascot float uses Framer Motion and is disabled entirely under
 * prefers-reduced-motion.
 */
"use client";

import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";

/** Soft glow blob behind brand art — lime with a violet edge. */
function Glow({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 -z-10 rounded-full bg-[radial-gradient(circle_at_50%_45%,rgba(182,255,60,0.22),rgba(124,92,255,0.12)_55%,transparent_75%)] blur-2xl ${className}`}
    />
  );
}

export function TombstoneArt({
  width = 420,
  height = 403,
  priority = false,
  className = "",
}: {
  width?: number;
  height?: number;
  priority?: boolean;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Glow />
      <Image
        src="/images/tombstone.webp"
        alt="Neon tombstone with a glowing green pulse line and the Solana logo — the TOMBSTONE mark"
        width={width}
        height={height}
        priority={priority}
        sizes="(max-width: 640px) 70vw, 420px"
        className="h-auto w-full drop-shadow-[0_0_28px_rgba(182,255,60,0.28)]"
      />
    </div>
  );
}

export function MascotArt({
  size = 160,
  float = true,
  className = "",
}: {
  size?: number;
  float?: boolean;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const img = (
    <div className={`relative ${className}`}>
      <Glow />
      <Image
        src="/images/mascot.webp"
        alt="The TOMBSTONE shadow guardian — a hooded reaper with neon green eyes, holding a tiny tombstone"
        width={size}
        height={Math.round(size * 0.914)}
        sizes={`${size}px`}
        loading="lazy"
        className="h-auto w-full drop-shadow-[0_0_22px_rgba(124,92,255,0.35)]"
      />
    </div>
  );
  if (!float || reduceMotion) return img;
  return (
    <motion.div
      animate={{ y: [0, -10, 0] }}
      transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
      className="relative"
    >
      {img}
    </motion.div>
  );
}
