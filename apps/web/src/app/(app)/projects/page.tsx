import type { Metadata } from 'next';
import Link from 'next/link';
import { hideAction } from './actions';
import { RangePicker } from '@/components/shell/RangePicker';
import { Card, EmptyState, PageHead } from '@/components/ui/Card';
import { projects as projectsTable } from '@/db/schema';
import { pageContext, readParams, type SearchParams } from '@/lib/context';
import { formatDay, formatDuration, formatTokens, formatUsd } from '@/lib/format';
import { listProjects, type ProjectRow } from '@/lib/stats/queries';
import { parseRange } from '@/lib/stats/range';
import { localDay } from '@/lib/stats/tz';
import { and, eq, isNull } from 'drizzle-orm';

export const metadata: Metadata = { title: 'Projects' };

const COLUMNS: Array<[keyof ProjectRow, string, boolean]> = [
  ['name', 'Project', false],
  ['costUsd', 'Cost', true],
  ['tokens', 'Tokens', true],
  ['activeSeconds', 'Active', true],
  ['sessions', 'Sessions', true],
  ['lastActive', 'Last active', true],
];

export default async function ProjectsPage({ searchParams }: { searchParams: SearchParams }) {
  const { db, tz } = await pageContext();
  const params = await readParams(searchParams);
  const range = parseRange(params, tz);
  const sort = (COLUMNS.find((c) => c[0] === params.sort)?.[0] ?? 'costUsd') as keyof ProjectRow;
  const dir = params.dir === 'asc' ? 1 : -1;
  const rows = (await listProjects(db, range)).sort((a, b) => {
    const x = a[sort] ?? '';
    const y = b[sort] ?? '';
    return (typeof x === 'string' ? x.localeCompare(String(y)) : Number(x) - Number(y)) * dir;
  });
  const hidden = await db.select().from(projectsTable).where(and(eq(projectsTable.hidden, true), isNull(projectsTable.mergedIntoId)));
  const total = rows.reduce((s, r) => s + r.costUsd, 0) || 1;
  const sortHref = (k: string) => `?${new URLSearchParams({ range: range.key, sort: k, dir: sort === k && dir === -1 ? 'asc' : 'desc' })}`;

  return (
    <>
      <PageHead title={`${rows.length} project${rows.length === 1 ? '' : 's'}`} sub="Folders in the same git repository count as one project. Rename, merge or hide a project from its page.">
        <RangePicker current={range.key} params={params} />
      </PageHead>
      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No projects yet">Run <code>claude-usage sync</code> on your Mac.</EmptyState>
        ) : (
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  {COLUMNS.map(([k, label, right]) => (
                    <th key={k} className={right ? 'r' : undefined}>
                      <Link href={sortHref(k)} aria-sort={sort === k ? (dir < 0 ? 'descending' : 'ascending') : undefined} scroll={false}>
                        {label}{sort === k ? (dir < 0 ? ' ↓' : ' ↑') : ''}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link className="cell-link" href={`/projects/${p.id}`}>{p.name}</Link>
                      <span className="share" style={{ width: `${Math.max(1, (p.costUsd / total) * 100)}%` }} />
                    </td>
                    <td className="r num">{formatUsd(p.costUsd)}{p.unpricedTokens > 0 && <span className="unpriced" title="Some tokens are from a model with no price"> + unpriced</span>}</td>
                    <td className="r num">{formatTokens(p.tokens)}</td>
                    <td className="r num">{formatDuration(p.activeSeconds)}</td>
                    <td className="r num">{p.sessions}</td>
                    <td className="r num muted">{p.lastActive ? formatDay(localDay(new Date(p.lastActive), tz)) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {hidden.length > 0 && (
        <Card title="Hidden projects" action={<span className="small muted">left out of every total</span>}>
          <div className="list">
            {hidden.map((p) => (
              <form key={p.id} action={hideAction} className="list-row">
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="hidden" value="false" />
                <span className="list-title">{p.displayName}</span>
                <span className="list-meta">{p.rootPath}</span>
                <span className="list-value"><button className="link" type="submit">Show again</button></span>
              </form>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
