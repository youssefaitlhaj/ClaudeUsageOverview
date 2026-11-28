import Link from 'next/link';
import { ModelBreakdown } from '@/components/charts/ModelBreakdown';
import { TrendChart } from '@/components/charts/TrendChart';
import { LimitCard } from '@/components/overview/LimitCard';
import { RangePicker } from '@/components/shell/RangePicker';
import { Card, EmptyState, PageHead, StatCard } from '@/components/ui/Card';
import { pageContext, readParams, type SearchParams } from '@/lib/context';
import { formatDuration, formatTokens, formatUsd } from '@/lib/format';
import { parseRange } from '@/lib/stats/range';
import { getDailySeries, getLimitStatus, getModelBreakdown, getTotals, getUnpricedModels, listProjects } from '@/lib/stats/queries';

export default async function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const { db, tz, plan } = await pageContext();
  const params = await readParams(searchParams);
  const range = parseRange(params, tz);
  const [totals, series, models, projects, limits, unpriced] = await Promise.all([
    getTotals(db, range),
    getDailySeries(db, range, tz),
    getModelBreakdown(db, range),
    listProjects(db, range),
    getLimitStatus(db),
    getUnpricedModels(db),
  ]);
  const months = Math.max(1, series.length / 30);
  const planValue = plan.price > 0 ? totals.costUsd / (plan.price * months) : null;
  const top = projects.filter((p) => p.costUsd > 0 || p.sessions > 0).slice(0, 6);
  const empty = projects.length === 0;

  return (
    <>
      <PageHead title="Your Claude Code usage">
        <RangePicker current={range.key} params={params} />
      </PageHead>
      {unpriced.length > 0 && (
        <div className="banner">
          No price yet for {unpriced.join(', ')}. Its tokens are counted but not priced. <Link className="link" href="/settings#prices">Add a price</Link>
        </div>
      )}
      {empty ? (
        <Card>
          <EmptyState title="No usage yet">
            Create a device token in <Link className="link" href="/settings#devices">Settings</Link>, then run <code>claude-usage sync</code> on your Mac.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="kpis">
            <StatCard label="API-equivalent cost" value={formatUsd(totals.costUsd)} hint={`${totals.sessions} sessions`} />
            <StatCard label="Plan value" value={planValue == null ? '—' : `${planValue.toFixed(1)}×`} hint={`against your $${plan.price}/month ${plan.name} plan`} />
            <StatCard label="Active time" value={formatDuration(totals.activeSeconds)} hint={`Claude worked ${formatDuration(totals.claudeSeconds)}`} />
            <StatCard label="Tokens" value={formatTokens(totals.tokens.total)} hint={`${formatTokens(totals.tokens.output)} output, ${totals.tokens.total ? Math.round((totals.tokens.cacheRead / totals.tokens.total) * 100) : 0}% cache reads`} />
          </div>
          <div className="grid g-2-1">
            <section className="card">
              <TrendChart data={series} />
            </section>
            <LimitCard limits={limits} tz={tz} />
          </div>
          <div className="grid g-2-1">
            <Card title="Projects" action={<Link className="link small" href="/projects">See all</Link>}>
              <div className="tbl-wrap">
                <table>
                  <thead>
                    <tr><th>Project</th><th className="r">Cost</th><th className="r">Active</th><th className="r">Sessions</th></tr>
                  </thead>
                  <tbody>
                    {top.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link className="cell-link" href={`/projects/${p.id}`}>{p.name}</Link>
                          <span className="share" style={{ width: `${totals.costUsd ? Math.max(2, (p.costUsd / totals.costUsd) * 100) : 0}%` }} />
                        </td>
                        <td className="r num">{formatUsd(p.costUsd)}{p.unpricedTokens > 0 && <span className="unpriced" title="Some tokens are from a model with no price"> + unpriced</span>}</td>
                        <td className="r num">{formatDuration(p.activeSeconds)}</td>
                        <td className="r num">{p.sessions}</td>
                      </tr>
                    ))}
                    {top.length === 0 && <tr><td colSpan={4} className="muted">No usage in this range.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card title="Models" action={<span className="small muted">share of cost</span>}>
              <ModelBreakdown models={models} />
            </Card>
          </div>
        </>
      )}
    </>
  );
}
