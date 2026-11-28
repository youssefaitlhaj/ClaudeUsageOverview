import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { hideAction, mergeAction, renameAction, unmergeAction } from '../actions';
import { ModelBreakdown } from '@/components/charts/ModelBreakdown';
import { TrendChart } from '@/components/charts/TrendChart';
import { SessionRow } from '@/components/sessions/SessionRow';
import { RangePicker } from '@/components/shell/RangePicker';
import { Card, PageHead, StatCard } from '@/components/ui/Card';
import { pageContext, readParams, type SearchParams } from '@/lib/context';
import { formatDuration, formatTokens, formatUsd } from '@/lib/format';
import { getDailySeries, getModelBreakdown, getProject, getTotals, listProjects, listSessions } from '@/lib/stats/queries';
import { parseRange } from '@/lib/stats/range';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { projects as projectsTable } from '@/db/schema';

export async function generateMetadata({ params }: PageProps<'/projects/[id]'>): Promise<Metadata> {
  const p = await getProject(await getDb(), Number((await params).id));
  return { title: p?.name ?? 'Project' };
}

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { db, tz } = await pageContext();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const project = await getProject(db, id);
  if (!project) notFound();
  if (project.mergedIntoId != null) redirect(`/projects/${project.mergedIntoId}`);
  const q = await readParams(searchParams);
  const range = parseRange(q, tz);
  const [totals, series, models, sessions, all, members] = await Promise.all([
    getTotals(db, range, id),
    getDailySeries(db, range, tz, id),
    getModelBreakdown(db, range, id),
    listSessions(db, { range, projectId: id, limit: 8 }),
    listProjects(db, parseRange({ range: 'all' }, tz)),
    db.select().from(projectsTable).where(eq(projectsTable.mergedIntoId, id)),
  ]);
  const others = all.filter((p) => p.id !== id);

  return (
    <>
      <PageHead title={project.name} back={<Link className="back" href="/projects">← Projects</Link>} sub={project.rootPaths.join(', ')}>
        <RangePicker current={range.key} params={q} />
      </PageHead>
      {project.hidden && <div className="banner">This project is hidden and left out of every total.</div>}
      <div className="kpis">
        <StatCard label="Cost" value={formatUsd(totals.costUsd)} hint={`${totals.sessions} sessions`} />
        <StatCard label="Active time" value={formatDuration(totals.activeSeconds)} hint={`Claude worked ${formatDuration(totals.claudeSeconds)}`} />
        <StatCard label="Tokens" value={formatTokens(totals.tokens.total)} hint={`${formatTokens(totals.tokens.input)} in, ${formatTokens(totals.tokens.output)} out`} />
        <StatCard label="Subagent share" value={`${Math.round(totals.subagentCostShare * 100)}%`} hint="of this project’s cost" />
      </div>
      <div className="grid g-2-1">
        <section className="card"><TrendChart data={series} height={210} /></section>
        <Card title="Models"><ModelBreakdown models={models} /></Card>
      </div>
      <Card title="Recent sessions" action={<Link className="link small" href={`/sessions?project=${id}&range=${range.key}`}>All sessions</Link>}>
        {sessions.rows.length ? <div className="list">{sessions.rows.map((s) => <SessionRow key={s.id} s={s} tz={tz} showProject={false} />)}</div> : <p className="muted">No sessions in this range.</p>}
      </Card>
      <Card title="Manage project">
        <div className="stack-lg">
          <form action={renameAction} className="row-wrap">
            <input type="hidden" name="id" value={id} />
            <label className="field" style={{ flex: '1 1 220px' }}>
              <span>Name</span>
              <input id="project-name" name="name" defaultValue={project.name} required maxLength={120} />
            </label>
            <button className="btn" type="submit" style={{ alignSelf: 'end' }}>Rename</button>
          </form>
          {others.length > 0 && (
            <form action={mergeAction} className="row-wrap">
              <input type="hidden" name="id" value={id} />
              <label className="field" style={{ flex: '1 1 220px' }}>
                <span>Merge into another project</span>
                <select id="merge-target" name="target" required defaultValue="">
                  <option value="" disabled>Choose a project</option>
                  {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <button className="btn" type="submit" style={{ alignSelf: 'end' }}>Merge</button>
            </form>
          )}
          {members.length > 0 && (
            <div className="stack-sm">
              <span className="label">Projects merged into this one</span>
              <div className="list">
                {members.map((m) => (
                  <form key={m.id} action={unmergeAction} className="list-row">
                    <input type="hidden" name="id" value={m.id} />
                    <span className="list-title">{m.displayName}</span>
                    <span className="list-meta">{m.rootPath}</span>
                    <span className="list-value"><button className="link" type="submit">Unmerge</button></span>
                  </form>
                ))}
              </div>
            </div>
          )}
          <form action={hideAction} className="row-wrap">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="hidden" value={project.hidden ? 'false' : 'true'} />
            <button className="btn btn-ghost" type="submit">{project.hidden ? 'Show this project again' : 'Hide this project'}</button>
            <span className="small muted">Hidden projects are left out of totals and charts. Plan limits still count them.</span>
          </form>
        </div>
      </Card>
    </>
  );
}

