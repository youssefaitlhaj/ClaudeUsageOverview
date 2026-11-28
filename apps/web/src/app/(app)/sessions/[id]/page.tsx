import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { familyColor } from '@/components/charts/ModelBreakdown';
import { SessionTimeline } from '@/components/sessions/SessionTimeline';
import { Card, PageHead, StatCard } from '@/components/ui/Card';
import { pageContext } from '@/lib/context';
import { formatDuration, formatTokens, formatUsd, modelFamily } from '@/lib/format';
import { getSetting } from '@/lib/settings';
import { getSession } from '@/lib/stats/queries';

export const metadata: Metadata = { title: 'Session' };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { db, tz } = await pageContext();
  const s = await getSession(db, decodeURIComponent((await params).id));
  if (!s) notFound();
  const idle = await getSetting(db, 'idle_cutoff');
  const start = new Date(s.startedAt);
  const end = new Date(s.endedAt);
  const open = (end.getTime() - start.getTime()) / 1000;
  const you = Math.max(0, s.activeSeconds - s.claudeSeconds);
  const idleSecs = Math.max(0, open - s.activeSeconds);
  const t = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
  const split = s.tokenSplit;

  return (
    <>
      <PageHead
        title={s.projectName}
        back={<Link className="back" href="/sessions">← Sessions</Link>}
        sub={`${start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: tz })}, ${t(start)} to ${t(end)}${s.gitBranch && s.gitBranch !== 'HEAD' ? ` on ${s.gitBranch}` : ''}`}
      />
      <div className="kpis">
        <StatCard label="Cost" value={formatUsd(s.costUsd)} hint={s.unpricedTokens > 0 ? `${formatTokens(s.unpricedTokens)} tokens have no price yet` : `${s.events.length} model calls`} />
        <StatCard label="Active time" value={formatDuration(s.activeSeconds)} hint={`of ${formatDuration(open)} open`} />
        <StatCard label="Claude working" value={formatDuration(s.claudeSeconds)} hint={`${s.activeSeconds ? Math.round((s.claudeSeconds / s.activeSeconds) * 100) : 0}% of active time`} />
        <StatCard label="Tokens" value={formatTokens(s.tokens)} hint={`subagents ${formatUsd(s.subagentCostUsd)}`} />
      </div>
      <Card title="Time split" action={<span className="small muted">gaps over {Math.round(idle / 60)} min count as idle</span>}>
        <div className="stack-bar" style={{ height: 14 }} role="img" aria-label="Session time split">
          <span style={{ flex: s.claudeSeconds || 0.001, background: 'var(--accent)' }} data-tip={`Claude working: ${formatDuration(s.claudeSeconds)}`} />
          <span style={{ flex: you || 0.001, background: 'var(--s-sonnet)' }} data-tip={`You (reading, typing): ${formatDuration(you)}`} />
          <span style={{ flex: idleSecs || 0.001, background: 'var(--surface-2)' }} data-tip={`Idle: ${formatDuration(idleSecs)}`} />
        </div>
        <div className="chips">
          <span className="chip"><span className="sw" style={{ background: 'var(--accent)' }} />Claude working {formatDuration(s.claudeSeconds)}</span>
          <span className="chip"><span className="sw" style={{ background: 'var(--s-sonnet)' }} />You {formatDuration(you)}</span>
          <span className="chip"><span className="sw" style={{ background: 'var(--surface-2)', outline: '1px solid var(--line)' }} />Idle {formatDuration(idleSecs)}</span>
        </div>
      </Card>
      <Card title="Model calls" action={<div className="chips">{s.models.map((m) => <span className="chip" key={m}><span className="sw" style={{ background: familyColor(modelFamily(m)) }} />{m}</span>)}</div>}>
        <SessionTimeline events={s.events} tz={tz} />
      </Card>
      <Card title="Tokens">
        <div className="tbl-wrap">
          <table>
            <tbody>
              <tr><td>Input</td><td className="r num">{formatTokens(split.input)}</td></tr>
              <tr><td>Output</td><td className="r num">{formatTokens(split.output)}</td></tr>
              <tr><td>Cache reads</td><td className="r num">{formatTokens(split.cacheRead)}</td></tr>
              <tr><td>Cache writes</td><td className="r num">{formatTokens(split.cacheWrite5m + split.cacheWrite1h)}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
