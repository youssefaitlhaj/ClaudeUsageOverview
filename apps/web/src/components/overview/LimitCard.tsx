import type { LimitStatus } from '@/lib/stats/queries';
import { formatDuration, formatTokens, formatUsd } from '@/lib/format';
import { recordLimitHitAction } from '@/app/(app)/actions';
import { Card } from '@/components/ui/Card';

export function LimitCard({ limits, tz }: { limits: LimitStatus; tz: string }) {
  const five = limits.fiveHour;
  const week = limits.weekly;
  const elapsed = five ? Math.min(1, 1 - five.resetsInSeconds / (5 * 3600)) : 0;
  const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
  return (
    <Card title="Plan limits" action={<span className="small muted">estimated from local logs</span>}>
      <div className="stack-lg">
        <div className="stack-sm">
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <span>5-hour window</span>
            <span className="num">{five ? `${formatTokens(five.tokens)} tokens, ${formatUsd(five.costUsd)}` : 'Idle'}</span>
          </div>
          <div className="meter" aria-hidden="true">
            <span style={{ width: `${five ? (five.percent ?? elapsed * 100) : 0}%`, opacity: five?.percent == null ? 0.45 : 1 }} />
          </div>
          <span className="small muted">
            {!five
              ? 'No active window. The next one starts with your next message.'
              : five.percent != null
                ? `${Math.round(five.percent)}% of your calibrated limit. Resets in ${formatDuration(five.resetsInSeconds)}.`
                : `Resets at ${time(five.end)}, in ${formatDuration(five.resetsInSeconds)}. The bar shows time elapsed until you calibrate.`}
          </span>
        </div>
        <div className="stack-sm">
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <span>Last 7 days</span>
            <span className="num">{formatTokens(week.tokens)} tokens, {formatUsd(week.costUsd)}</span>
          </div>
          {week.percent != null && <div className="meter" aria-hidden="true"><span style={{ width: `${Math.min(100, week.percent)}%` }} /></div>}
          <span className="small muted">{week.tokens ? `Oldest usage drops off in ${formatDuration(week.resetsInSeconds)}.` : 'No usage this week.'}</span>
        </div>
        <div className="stack-sm">
          <div className="row-wrap">
            <form action={recordLimitHitAction}>
              <input type="hidden" name="window" value="5h" />
              <button className="btn" type="submit" disabled={!five}>I hit my 5-hour limit</button>
            </form>
            <form action={recordLimitHitAction}>
              <input type="hidden" name="window" value="week" />
              <button className="btn" type="submit" disabled={!week.tokens}>I hit my weekly limit</button>
            </form>
          </div>
          <span className="small muted">Press one when Claude Code says you’ve reached that limit. Sync first so the app records the full window and learns your real ceiling.</span>
        </div>
      </div>
    </Card>
  );
}
