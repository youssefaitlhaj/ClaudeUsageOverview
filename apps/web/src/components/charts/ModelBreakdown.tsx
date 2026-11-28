import { formatTokens, formatUsd, modelFamily } from '@/lib/format';

const ORDER = ['Opus', 'Sonnet', 'Haiku', 'Fable', 'Other'] as const;
export const familyColor = (f: string) => `var(--s-${f.toLowerCase()})`;

/** Cost share by model family: one stacked bar plus a direct-labelled legend. */
export function ModelBreakdown({ models }: { models: Array<{ model: string; costUsd: number | null; tokens: number }> }) {
  const fam = new Map<string, { cost: number; tokens: number; unpriced: boolean }>();
  for (const m of models) {
    const f = modelFamily(m.model);
    const x = fam.get(f) ?? { cost: 0, tokens: 0, unpriced: false };
    x.cost += m.costUsd ?? 0;
    x.tokens += m.tokens;
    x.unpriced ||= m.costUsd == null;
    fam.set(f, x);
  }
  const rows = ORDER.filter((f) => fam.has(f)).map((f) => ({ f, ...fam.get(f)! }));
  const total = rows.reduce((s, r) => s + r.cost, 0);
  if (!rows.length) return <p className="muted">No usage in this range.</p>;
  return (
    <>
      <div className="stack-bar" role="img" aria-label="Cost share by model family">
        {rows.map((r) => (
          <span key={r.f} style={{ flex: r.cost || 0.0001, background: familyColor(r.f) }} data-tip={`${r.f}: ${formatUsd(r.cost)}`} />
        ))}
      </div>
      <div className="legend">
        {rows.map((r) => (
          <div className="legend-row" key={r.f}>
            <span className="sw" style={{ background: familyColor(r.f) }} />
            <span>{r.f}</span>
            <span className="muted small num">{formatTokens(r.tokens)}</span>
            <span className="num" style={{ minWidth: 92, textAlign: 'right' }}>
              {r.unpriced && r.cost === 0 ? <span className="unpriced">unpriced</span> : <>{formatUsd(r.cost)} <span className="muted small">{total ? Math.round((r.cost / total) * 100) : 0}%</span></>}
              {r.unpriced && r.cost > 0 && <span className="unpriced"> + unpriced</span>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
