'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDay, formatTokens, formatUsd, formatUsdShort } from '@/lib/format';

export interface TrendPoint {
  day: string;
  costUsd: number;
  tokens: number;
}

export function TrendChart({ data, height = 230, title = 'Daily usage' }: { data: TrendPoint[]; height?: number; title?: string }) {
  const [metric, setMetric] = useState<'costUsd' | 'tokens'>('costUsd');
  const fmt = metric === 'costUsd' ? formatUsdShort : formatTokens;
  return (
    <>
      <div className="card-head">
        <h3>{title}</h3>
        <div className="seg" role="group" aria-label="Metric">
          <button type="button" aria-pressed={metric === 'costUsd'} onClick={() => setMetric('costUsd')}>Cost</button>
          <button type="button" aria-pressed={metric === 'tokens'} onClick={() => setMetric('tokens')}>Tokens</button>
        </div>
      </div>
      <div className="chart" style={{ height }} role="img" aria-label={`${title}, ${metric === 'costUsd' ? 'cost' : 'tokens'} per day`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="day" tickFormatter={(d: string) => formatDay(d)} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--line)' }} tickLine={false} minTickGap={24} />
            <YAxis tickFormatter={(v: number) => (v === 0 ? '0' : fmt(v))} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={52} tickCount={4} />
            <Tooltip
              cursor={{ fill: 'var(--surface-2)' }}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as TrendPoint | undefined;
                if (!p) return null;
                return (
                  <div className="tip" style={{ position: 'static' }}>
                    {formatDay(p.day, { weekday: 'short', month: 'short', day: 'numeric' })}
                    <br />
                    <b>{formatUsd(p.costUsd)}</b> · {formatTokens(p.tokens)} tokens
                  </div>
                );
              }}
            />
            <Bar dataKey={metric} fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
