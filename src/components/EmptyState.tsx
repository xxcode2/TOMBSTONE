import { IconAlert, IconSkull } from "./icons";

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass flex flex-col items-center gap-3 px-6 py-12 text-center" role="status">
      <span className="text-muted">
        <IconSkull size={32} />
      </span>
      <p className="font-display text-lg font-semibold">{title}</p>
      {body ? <p className="max-w-md text-sm text-muted">{body}</p> : null}
      {action}
    </div>
  );
}
