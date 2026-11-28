import type { Mark } from './types.ts';

export interface SessionTimes {
  startedAt: string;
  endedAt: string;
  activeSeconds: number;
  claudeSeconds: number;
}

/**
 * Active time = sum of gaps between consecutive marks that are <= the idle
 * cutoff. Claude time = the subset of those gaps that end at an assistant
 * mark (Claude was producing output during them).
 */
export function computeSessionTimes(marks: Mark[], idleCutoffSeconds: number): SessionTimes {
  if (marks.length === 0) throw new RangeError('computeSessionTimes needs at least one mark');
  const sorted = marks.map((m) => ({ t: Date.parse(m.ts), m })).sort((a, b) => a.t - b.t);
  let active = 0;
  let claude = 0;
  for (let i = 1; i < sorted.length; i++) {
    const gap = (sorted[i]!.t - sorted[i - 1]!.t) / 1000;
    if (gap > idleCutoffSeconds) continue;
    active += gap;
    if (sorted[i]!.m.kind === 'assistant') claude += gap;
  }
  return {
    startedAt: sorted[0]!.m.ts,
    endedAt: sorted[sorted.length - 1]!.m.ts,
    activeSeconds: Math.round(active),
    claudeSeconds: Math.round(claude),
  };
}
