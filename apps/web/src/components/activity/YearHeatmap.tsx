import type { DayPoint } from '@/lib/stats/queries';
import { formatDay, formatTokens, formatUsd } from '@/lib/format';
import { bucketLevels } from '@/lib/heatmap';

const FILL = [
  'var(--surface-2)',
  'color-mix(in oklab, var(--accent) 30%, var(--surface-2))',
  'color-mix(in oklab, var(--accent) 55%, var(--surface-2))',
  'color-mix(in oklab, var(--accent) 78%, var(--surface-2))',
  'var(--accent)',
];
const CELL = 13;
const GAP = 3;
const LEFT = 30;
const TOP = 18;

/** 53 Monday-first weeks ending today; scrolls sideways on phones with today in view. */
export function YearHeatmap({ days }: { days: DayPoint[] }) {
  // A day with only unpriced usage still shows as active (lowest shade), never as "no usage".
  const levels = bucketLevels(days.map((d) => d.costUsd)).map((l, i) => (l === 0 && days[i]!.tokens > 0 ? 1 : l));
  const firstDow = (new Date(`${days[0]!.day}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cols = Math.ceil((days.length + firstDow) / 7);
  const width = LEFT + cols * (CELL + GAP);
  const height = TOP + 7 * (CELL + GAP);
  const monthLabels = new Map<number, string>(); // column -> label, first Monday of each month
  days.forEach((d, i) => {
    const pos = i + firstDow;
    const col = Math.floor(pos / 7);
    if (pos % 7 === 0 && col < cols - 1 && ![...monthLabels.values()].includes(d.day.slice(0, 7))) monthLabels.set(col, d.day.slice(0, 7));
  });
  return (
    <>
      <div className="tbl-wrap heat" style={{ direction: 'rtl' }}>
        <svg style={{ direction: 'ltr', width: '100%', minWidth: width, height: 'auto' }} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily cost over the last 12 months">
          {['Mon', '', 'Wed', '', 'Fri', '', ''].map((l, i) => l && <text key={l} className="axis" x={0} y={TOP + i * (CELL + GAP) + 10}>{l}</text>)}
          {days.map((d, i) => {
            const pos = i + firstDow;
            const col = Math.floor(pos / 7);
            const row = pos % 7;
            const label = row === 0 && monthLabels.get(col) === d.day.slice(0, 7) ? formatDay(d.day, { month: 'short' }) : null;
            return (
              <g key={d.day}>
                {label && <text className="axis" x={LEFT + col * (CELL + GAP)} y={11}>{label}</text>}
                <rect
                  x={LEFT + col * (CELL + GAP)}
                  y={TOP + row * (CELL + GAP)}
                  width={CELL}
                  height={CELL}
                  rx={3}
                  fill={FILL[levels[i]!]}
                  data-tip={`${formatDay(d.day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}: ${d.tokens ? `${formatUsd(d.costUsd)}, ${formatTokens(d.tokens)} tokens` : 'no usage'}`}
                />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="row-wrap small muted" style={{ marginTop: 10 }}>
        Less {FILL.map((f) => <span key={f} className="sw" style={{ background: f, width: 12, height: 12 }} />)} More
        <span>Shades are quartiles of your active days.</span>
      </div>
    </>
  );
}
