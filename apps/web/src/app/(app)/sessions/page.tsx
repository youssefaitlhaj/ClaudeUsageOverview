import type { Metadata } from 'next';
import Link from 'next/link';
import { SessionRow } from '@/components/sessions/SessionRow';
import { RangePicker } from '@/components/shell/RangePicker';
import { Card, EmptyState, PageHead } from '@/components/ui/Card';
import { pageContext, readParams, type SearchParams } from '@/lib/context';
import { listProjects, listSessions } from '@/lib/stats/queries';
import { parseRange } from '@/lib/stats/range';

export const metadata: Metadata = { title: 'Sessions' };
const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
const MIN_COSTS = [0, 1, 5, 10, 25];
const PAGE = 50;

export default async function SessionsPage({ searchParams }: { searchParams: SearchParams }) {
  const { db, tz } = await pageContext();
  const q = await readParams(searchParams);
  const range = parseRange(q, tz);
  const projectId = q.project && /^\d+$/.test(q.project) ? Number(q.project) : undefined;
  const model = q.model && FAMILIES.includes(q.model) ? q.model : undefined;
  const minCostUsd = MIN_COSTS.includes(Number(q.minCost)) ? Number(q.minCost) : 0;
  const [page, projects] = await Promise.all([
    listSessions(db, { range, projectId, model, minCostUsd, limit: PAGE, cursor: q.cursor }),
    listProjects(db, parseRange({ range: 'all' }, tz)),
  ]);
  const keep = { range: range.key, project: q.project, model, minCost: minCostUsd ? String(minCostUsd) : undefined };
  const more = page.nextCursor ? `?${new URLSearchParams(Object.entries({ ...keep, cursor: page.nextCursor }).filter((e): e is [string, string] => !!e[1]))}` : null;

  return (
    <>
      <PageHead title="Sessions">
        <RangePicker current={range.key} params={keep} />
      </PageHead>
      <Card>
        <form className="form form-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', marginBottom: 8 }} action="/sessions">
          <input type="hidden" name="range" value={range.key} />
          <label className="field">
            <span>Project</span>
            <select id="filter-project" name="project" defaultValue={projectId ?? ''}>
              <option value="">All projects</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Model</span>
            <select id="filter-model" name="model" defaultValue={model ?? ''}>
              <option value="">All models</option>
              {FAMILIES.map((f) => <option key={f} value={f}>{f[0]!.toUpperCase() + f.slice(1)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Minimum cost</span>
            <select id="filter-min" name="minCost" defaultValue={String(minCostUsd)}>
              {MIN_COSTS.map((v) => <option key={v} value={v}>{v ? `$${v} or more` : 'Any'}</option>)}
            </select>
          </label>
          <button className="btn" type="submit" style={{ alignSelf: 'end' }}>Apply filters</button>
        </form>
        {page.rows.length ? (
          <div className="list">{page.rows.map((s) => <SessionRow key={s.id} s={s} tz={tz} />)}</div>
        ) : (
          <EmptyState title="No sessions match">Pick a longer range or clear a filter.</EmptyState>
        )}
        {more && <div style={{ marginTop: 14 }}><Link className="btn" href={more} scroll={false}>Show older sessions</Link></div>}
      </Card>
    </>
  );
}
