import { formatTokens } from '@/lib/format';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CW = 22;
const CH = 20;
const LEFT = 36;
const TOP = 16;

export function HourWeekdayGrid({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  const width = LEFT + 24 * (CW + 2);
  const height = TOP + 7 * (CH + 3);
  return (
    <div className="tbl-wrap">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Tokens by hour of day and weekday">
        {[0, 6, 12, 18, 23].map((h) => <text key={h} className="axis" x={LEFT + h * (CW + 2) + CW / 2} y={10} textAnchor="middle">{String(h).padStart(2, '0')}</text>)}
        {grid.map((row, d) => (
          <g key={d}>
            <text className="axis" x={0} y={TOP + d * (CH + 3) + CH / 2 + 4}>{DAYS[d]}</text>
            {row.map((v, h) => (
              <rect
                key={h}
                x={LEFT + h * (CW + 2)}
                y={TOP + d * (CH + 3)}
                width={CW}
                height={CH}
                rx={3}
                fill={v ? `color-mix(in oklab, var(--accent) ${Math.round(18 + (v / max) * 82)}%, var(--surface-2))` : 'var(--surface-2)'}
                data-tip={`${DAYS[d]} ${String(h).padStart(2, '0')}:00: ${formatTokens(v)} tokens`}
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
