export function formatUsd(n: number | null | undefined): string {
  if (n == null) return '—';
  if (n > 0 && n < 0.01) return '< $0.01';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatUsdShort(n: number): string {
  return n >= 10 ? '$' + Math.round(n).toLocaleString('en-US') : formatUsd(n);
}

export function formatTokens(n: number): string {
  const unit = (v: number, s: string) => (v < 100 ? v.toFixed(1) : Math.round(v).toString()).replace(/\.0$/, '') + s;
  if (n < 1e3) return String(Math.round(n));
  if (n < 1e6) return unit(n / 1e3, 'K');
  if (n < 1e9) return unit(n / 1e6, 'M');
  return unit(n / 1e9, 'B');
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${Math.floor(s / 3600)}h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}m`;
}

export function formatRelative(date: Date, now = new Date()): string {
  const s = (now.getTime() - date.getTime()) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function formatDay(day: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

/** Model id → family shown in charts and filters. */
export function modelFamily(model: string): 'Opus' | 'Sonnet' | 'Haiku' | 'Fable' | 'Other' {
  if (model.includes('opus')) return 'Opus';
  if (model.includes('sonnet')) return 'Sonnet';
  if (model.includes('haiku')) return 'Haiku';
  if (model.includes('fable')) return 'Fable';
  return 'Other';
}

/** Data older than a day gets the amber "run claude-usage sync" treatment. */
export function isStale(at: Date, now = new Date()): boolean {
  return now.getTime() - at.getTime() > 24 * 3_600_000;
}
