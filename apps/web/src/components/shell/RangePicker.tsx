import Link from 'next/link';
import type { RangeKey } from '@/lib/stats/range';

const OPTIONS: Array<[RangeKey, string]> = [
  ['today', 'Today'],
  ['7d', '7 days'],
  ['30d', '30 days'],
  ['month', 'This month'],
  ['all', 'All time'],
];

/** Links that set ?range= while keeping the page's other query params. */
export function RangePicker({ current, params = {} }: { current: RangeKey; params?: Record<string, string | undefined> }) {
  const href = (k: RangeKey) => {
    const q = new URLSearchParams();
    for (const [key, v] of Object.entries(params)) if (v && key !== 'range' && key !== 'cursor' && key !== 'from' && key !== 'to') q.set(key, v);
    q.set('range', k);
    return `?${q}`;
  };
  return (
    <div className="seg" role="group" aria-label="Date range">
      {OPTIONS.map(([k, label]) => (
        <Link key={k} href={href(k)} aria-current={current === k ? 'true' : undefined} scroll={false}>
          {label}
        </Link>
      ))}
    </div>
  );
}
