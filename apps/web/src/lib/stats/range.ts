import { addDays, localDay, startOfDay } from './tz';

export type RangeKey = 'today' | '7d' | '30d' | 'month' | 'all' | 'custom';
export interface DateRange {
  key: RangeKey;
  from: Date | null; // null = all time
  to: Date; // exclusive
}

const KEYS: RangeKey[] = ['today', '7d', '30d', 'month', 'all', 'custom'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseRange(params: { range?: string; from?: string; to?: string }, tz: string, now = new Date()): DateRange {
  const key = (KEYS.includes(params.range as RangeKey) ? params.range : '30d') as RangeKey;
  const today = localDay(now, tz);
  const to = startOfDay(addDays(today, 1), tz);
  switch (key) {
    case 'today':
      return { key, from: startOfDay(today, tz), to };
    case '7d':
      return { key, from: startOfDay(addDays(today, -6), tz), to };
    case '30d':
      return { key, from: startOfDay(addDays(today, -29), tz), to };
    case 'month':
      return { key, from: startOfDay(today.slice(0, 8) + '01', tz), to };
    case 'all':
      return { key, from: null, to };
    case 'custom': {
      if (!params.from || !params.to || !DAY.test(params.from) || !DAY.test(params.to) || params.from > params.to) return parseRange({ range: '30d' }, tz, now);
      return { key, from: startOfDay(params.from, tz), to: startOfDay(addDays(params.to, 1), tz) };
    }
  }
}
