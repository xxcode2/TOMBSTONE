import { MascotArt } from "./BrandArt";
import { IconAlert } from "./icons";

export default function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  rateLimited = false,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  rateLimited?: boolean;
}) {
  return (
    <div className="glass flex flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
      <MascotArt size={72} float={false} className="w-[72px]" />
      <span className={rateLimited ? "text-support" : "text-dead"}>
        <IconAlert size={32} />
      </span>
      <p className="font-display text-lg font-semibold">{rateLimited ? "Rate limited" : title}</p>
      {message ? <p className="max-w-md text-sm text-muted">{message}</p> : null}
      {onRetry ? (
        <button type="button" className="btn mt-1" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
