import { describe, expect, it } from 'vitest';
import { computeStreaks } from '../src/streaks.ts';

const days = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-20'];

describe('computeStreaks', () => {
  it('counts the current and longest run', () => {
    expect(computeStreaks(days, '2026-11-28')).toEqual({ current: 3, longest: 3 });
  });
  it('a streak ending yesterday still counts', () => {
    expect(computeStreaks(days, '2026-11-29')).toEqual({ current: 3, longest: 3 });
  });
  it('a gap of a full day breaks it', () => {
    expect(computeStreaks(days, '2026-11-30')).toEqual({ current: 0, longest: 3 });
  });
  it('handles month boundaries and duplicates', () => {
    expect(computeStreaks(['2026-10-31', '2026-11-01', '2026-11-01'], '2026-11-01')).toEqual({ current: 2, longest: 2 });
  });
  it('is zero with no days', () => {
    expect(computeStreaks([], '2026-11-28')).toEqual({ current: 0, longest: 0 });
  });
});
