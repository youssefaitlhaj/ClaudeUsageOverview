import Link from 'next/link';
import type { SessionRow as Row } from '@/lib/stats/queries';
import { formatDuration, formatTokens, formatUsd, modelFamily } from '@/lib/format';

export function SessionRow({ s, tz, showProject = true }: { s: Row; tz: string; showProject?: boolean }) {
  const start = new Date(s.startedAt);
  const when = start.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz });
  const families = [...new Set(s.models.map(modelFamily))].join(', ');
  return (
    <Link className="list-row" href={`/sessions/${encodeURIComponent(s.id)}`}>
      <span className="list-title">{showProject ? `${s.projectName}, ${when}` : when}</span>
      <span className="list-meta">{formatDuration(s.activeSeconds)} active, {formatTokens(s.tokens)} tokens{families ? `, ${families}` : ''}</span>
      <span className="list-value">
        {formatUsd(s.costUsd)}
        {s.unpricedTokens > 0 && <><br /><span className="unpriced" title={`${formatTokens(s.unpricedTokens)} tokens from a model with no price`}>+ unpriced</span></>}
      </span>
    </Link>
  );
}
