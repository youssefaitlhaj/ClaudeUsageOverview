'use client';

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatTokens, formatUsd, formatUsdShort, modelFamily } from '@/lib/format';

interface Call {
  ts: string;
  model: string;
  costUsd: number | null;
  tokens: number;
  isSidechain: boolean;
}

/** One bar per model call, coloured by model family. */
export function SessionTimeline({ events, tz }: { events: Call[]; tz: string }) {
  const data = events.map((e, i) => ({ ...e, i: i + 1, cost: e.costUsd ?? 0 }));
  const time = (ts: string) => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
  return (
    <div className="chart" style={{ height: 200 }} role="img" aria-label="Cost of each model call in this session">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="i" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--line)' }} tickLine={false} minTickGap={20} />
          <YAxis tickFormatter={(v: number) => (v === 0 ? '0' : formatUsdShort(v))} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} tickCount={4} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={({ active, payload }) => {
              const p = active && (payload?.[0]?.payload as (typeof data)[number] | undefined);
              if (!p) return null;
              return (
                <div className="tip" style={{ position: 'static' }}>
                  Call {p.i} at {time(p.ts)}{p.isSidechain ? ' (subagent)' : ''}
                  <br />
                  {p.model}
                  <br />
                  <b>{formatUsd(p.costUsd)}</b>, {formatTokens(p.tokens)} tokens
                </div>
              );
            }}
          />
          <Bar dataKey="cost" radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false}>
            {data.map((d) => <Cell key={d.i} fill={`var(--s-${modelFamily(d.model).toLowerCase()})`} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
