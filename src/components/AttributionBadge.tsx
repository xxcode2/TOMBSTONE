export default function AttributionBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-muted ${className}`}>
      <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-alive" />
      Data by CoinGecko
    </span>
  );
}
