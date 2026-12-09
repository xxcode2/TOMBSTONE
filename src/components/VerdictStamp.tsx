import type { Verdict } from "@/lib/survival/definitions";

const COLOR: Record<Verdict, string> = {
  ALIVE: "#B6FF3C",
  "ON LIFE SUPPORT": "#FFB020",
  DEAD: "#FF4D5E",
};

export default function VerdictStamp({ verdict, size = "md" }: { verdict: Verdict; size?: "sm" | "md" | "lg" }) {
  const color = COLOR[verdict];
  const cls = size === "sm" ? "px-2 py-1 text-xs" : size === "lg" ? "px-5 py-2.5 text-2xl" : "px-4 py-2 text-lg";
  return (
    <span
      className={`stamp-in inline-block rounded-lg border-4 font-display font-bold uppercase tracking-wider ${cls}`}
      style={{ borderColor: color, color }}
      role="status"
      aria-label={`Verdict: ${verdict}`}
    >
      {verdict}
    </span>
  );
}
