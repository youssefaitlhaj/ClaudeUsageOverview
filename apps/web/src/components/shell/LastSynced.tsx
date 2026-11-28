import { formatRelative, isStale } from '@/lib/format';

export function LastSynced({ at }: { at: Date | null }) {
  if (!at) return <span className="pill stale" title="Run claude-usage sync on your Mac"><span className="dot" />Never synced</span>;
  const stale = isStale(at);
  return (
    <span className={stale ? 'pill stale' : 'pill'} title={stale ? 'Run claude-usage sync on your Mac' : at.toLocaleString()}>
      <span className="dot" />
      Synced {formatRelative(at)}
    </span>
  );
}
