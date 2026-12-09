"use client";

import { useEffect, useRef } from "react";

/**
 * Canvas soul particles: 40–80 tiny dots rising and fading, with mouse
 * parallax. Paused when the tab is hidden; disabled entirely under
 * prefers-reduced-motion.
 */
export default function SoulParticles({ count = 60 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let w = 0;
    let h = 0;
    let running = true;
    const mouse = { x: 0.5, y: 0.5 };
    const colors = ["182,255,60", "255,176,32", "255,77,94", "124,92,255", "232,236,244"];

    interface P {
      x: number;
      y: number;
      r: number;
      speed: number;
      drift: number;
      alpha: number;
      fade: number;
      color: string;
    }
    const spawn = (anywhere: boolean): P => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 4,
      r: 0.6 + Math.random() * 1.8,
      speed: 0.15 + Math.random() * 0.45,
      drift: (Math.random() - 0.5) * 0.3,
      alpha: 0.15 + Math.random() * 0.5,
      fade: 0.001 + Math.random() * 0.003,
      color: colors[Math.floor(Math.random() * colors.length)],
    });

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);
    const parts: P[] = Array.from({ length: count }, () => spawn(true));

    const onMove = (e: PointerEvent) => {
      mouse.x = e.clientX / window.innerWidth;
      mouse.y = e.clientY / window.innerHeight;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    const onVis = () => {
      running = !document.hidden;
      if (running) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", onVis);

    const frame = () => {
      if (!running) return;
      ctx.clearRect(0, 0, w, h);
      const px = (mouse.x - 0.5) * 18;
      const py = (mouse.y - 0.5) * 12;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.y -= p.speed;
        p.x += p.drift + px * 0.002 * p.r;
        p.alpha -= p.fade;
        if (p.y < -6 || p.alpha <= 0) parts[i] = spawn(false);
        ctx.beginPath();
        ctx.arc(p.x + px * 0.3, p.y + py * 0.3, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color},${Math.max(0, p.alpha)})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      running = false;
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [count]);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" />;
}
