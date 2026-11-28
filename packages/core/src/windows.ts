export interface WindowEvent {
  ts: Date;
  tokens: number;
  costUsd: number;
}

export interface WindowStatus {
  start: Date;
  end: Date;
  tokens: number;
  costUsd: number;
  resetsInSeconds: number;
  ceilingTokens: number | null;
  percent: number | null;
}

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function withCeiling(w: Omit<WindowStatus, 'ceilingTokens' | 'percent'>, calibrated: number[]): WindowStatus {
  const ceilingTokens = median(calibrated);
  return { ...w, ceilingTokens, percent: ceilingTokens ? (w.tokens / ceilingTokens) * 100 : null };
}

/** Claude's 5-hour usage blocks: a block opens at the first event after the previous block closed (floored to the hour) and lasts 5 hours. */
export function currentFiveHourWindow(events: WindowEvent[], now: Date, calibratedTokens: number[]): WindowStatus | null {
  const sorted = [...events].sort((a, b) => +a.ts - +b.ts);
  let start = 0;
  let end = -Infinity;
  let tokens = 0;
  let costUsd = 0;
  for (const e of sorted) {
    if (+e.ts > +now) break;
    if (+e.ts >= end) {
      start = Math.floor(+e.ts / HOUR) * HOUR;
      end = start + 5 * HOUR;
      tokens = 0;
      costUsd = 0;
    }
    tokens += e.tokens;
    costUsd += e.costUsd;
  }
  if (!(+now >= start && +now < end)) return null;
  return withCeiling({ start: new Date(start), end: new Date(end), tokens, costUsd, resetsInSeconds: (end - +now) / 1000 }, calibratedTokens);
}

/** Rolling 7-day window; "reset" is when the oldest event in it drops out. */
export function weeklyWindow(events: WindowEvent[], now: Date, calibratedTokens: number[]): WindowStatus {
  const from = +now - WEEK;
  const inside = events.filter((e) => +e.ts > from && +e.ts <= +now);
  const oldest = inside.reduce((m, e) => Math.min(m, +e.ts), Infinity);
  return withCeiling(
    {
      start: new Date(from),
      end: now,
      tokens: inside.reduce((s, e) => s + e.tokens, 0),
      costUsd: inside.reduce((s, e) => s + e.costUsd, 0),
      resetsInSeconds: inside.length ? (oldest + WEEK - +now) / 1000 : 0,
    },
    calibratedTokens,
  );
}
