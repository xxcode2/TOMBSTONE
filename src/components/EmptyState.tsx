import { MascotArt } from "./BrandArt";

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
      <MascotArt size={88} float={false} className="w-[88px]" />
      <p className="font-display text-lg font-semibold">{title}</p>
      {body ? <p className="max-w-md text-sm text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export default EmptyState;
