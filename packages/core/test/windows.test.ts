import { describe, expect, it } from 'vitest';
import { currentFiveHourWindow, weeklyWindow, type WindowEvent } from '../src/windows.ts';

const t = (hhmm: string, day = 28) => new Date(`2026-11-${day}T${hhmm}:00.000Z`);
const ev = (hhmm: string, tokens = 10, costUsd = 1, day = 28): WindowEvent => ({ ts: t(hhmm, day), tokens, costUsd });
const events = [ev('09:20'), ev('10:00'), ev('14:10', 50, 5)];

describe('currentFiveHourWindow', () => {
  it('starts a new block floored to the hour after the previous block ends', () => {
    const w = currentFiveHourWindow(events, t('14:30'), [])!;
    expect(w.start).toEqual(t('14:00'));
    expect(w.end).toEqual(t('19:00'));
    expect(w.tokens).toBe(50);
    expect(w.costUsd).toBe(5);
    expect(w.resetsInSeconds).toBe(4.5 * 3600);
  });
  it('returns the block containing now', () => {
    const w = currentFiveHourWindow(events, t('13:00'), [])!;
    expect(w.start).toEqual(t('09:00'));
    expect(w.tokens).toBe(20);
    expect(w.resetsInSeconds).toBe(3600);
  });
  it('returns null when no block is active', () => {
    expect(currentFiveHourWindow(events, t('20:00'), [])).toBeNull();
    expect(currentFiveHourWindow([], t('20:00'), [])).toBeNull();
  });
  it('uses the median calibration as ceiling', () => {
    const w = currentFiveHourWindow(events, t('14:30'), [100, 300, 200])!;
    expect(w.ceilingTokens).toBe(200);
    expect(w.percent).toBe(25);
  });
  it('has no percent without calibrations', () => {
    const w = currentFiveHourWindow(events, t('14:30'), [])!;
    expect(w.ceilingTokens).toBeNull();
    expect(w.percent).toBeNull();
  });
});

describe('weeklyWindow', () => {
  it('sums the last 7 days and reports when the oldest event drops out', () => {
    const w = weeklyWindow([ev('12:00', 7, 0.5, 20), ev('12:00', 3, 1, 22), ev('12:00', 4, 2, 28)], t('12:00', 28), []);
    expect(w.tokens).toBe(7);
    expect(w.costUsd).toBe(3);
    expect(w.resetsInSeconds).toBe(24 * 3600); // event on the 22nd leaves at noon on the 29th
  });
  it('is empty without events', () => {
    const w = weeklyWindow([], t('12:00'), []);
    expect(w.tokens).toBe(0);
    expect(w.resetsInSeconds).toBe(0);
  });
});
