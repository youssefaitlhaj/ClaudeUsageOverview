import { describe, expect, it } from 'vitest';
import { computeSessionTimes } from '../src/time.ts';
import type { Mark, MarkKind } from '../src/types.ts';

const at = (s: number, kind: MarkKind): Mark => ({ ts: new Date(Date.UTC(2026, 10, 28, 10) + s * 1000).toISOString(), kind });

describe('computeSessionTimes', () => {
  it('sums gaps under cutoff', () => {
    const r = computeSessionTimes([at(0, 'prompt'), at(30, 'assistant'), at(40, 'tool'), at(100, 'assistant')], 300);
    expect(r.activeSeconds).toBe(100);
    expect(r.claudeSeconds).toBe(90);
  });

  it('ignores idle gaps', () => {
    const r = computeSessionTimes([at(0, 'prompt'), at(60, 'assistant'), at(3600, 'prompt'), at(3660, 'assistant')], 300);
    expect(r.activeSeconds).toBe(120);
    expect(r.claudeSeconds).toBe(120);
    expect(r.startedAt).toBe(at(0, 'prompt').ts);
    expect(r.endedAt).toBe(at(3660, 'prompt').ts);
  });

  it('sorts unsorted input', () => {
    const r = computeSessionTimes([at(100, 'assistant'), at(0, 'prompt'), at(40, 'tool'), at(30, 'assistant')], 300);
    expect(r.activeSeconds).toBe(100);
    expect(r.claudeSeconds).toBe(90);
  });

  it('single mark gives zeros', () => {
    const r = computeSessionTimes([at(5, 'prompt')], 300);
    expect(r).toEqual({ startedAt: at(5, 'prompt').ts, endedAt: at(5, 'prompt').ts, activeSeconds: 0, claudeSeconds: 0 });
  });

  it('empty marks throws RangeError', () => {
    expect(() => computeSessionTimes([], 300)).toThrow(RangeError);
  });
});
