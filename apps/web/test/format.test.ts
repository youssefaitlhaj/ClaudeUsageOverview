import { describe, expect, it } from 'vitest';
import { formatDuration, formatRelative, formatTokens, formatUsd } from '../src/lib/format.ts';

describe('formatUsd', () => {
  it('formats dollars', () => {
    expect(formatUsd(1234.5)).toBe('$1,234.50');
    expect(formatUsd(0)).toBe('$0.00');
    expect(formatUsd(0.004)).toBe('< $0.01');
    expect(formatUsd(null)).toBe('—');
  });
});

describe('formatTokens', () => {
  it('abbreviates', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(12_400)).toBe('12.4K');
    expect(formatTokens(3_100_000)).toBe('3.1M');
    expect(formatTokens(1_200_000_000)).toBe('1.2B');
    expect(formatTokens(250_000)).toBe('250K');
  });
});

describe('formatDuration', () => {
  it('formats seconds', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(720)).toBe('12m');
    expect(formatDuration(3 * 3600 + 5 * 60)).toBe('3h 05m');
    expect(formatDuration(0)).toBe('0s');
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  it('describes the past', () => {
    expect(formatRelative(new Date('2026-11-28T11:59:30Z'), now)).toBe('just now');
    expect(formatRelative(new Date('2026-11-28T10:00:00Z'), now)).toBe('2h ago');
    expect(formatRelative(new Date('2026-11-25T12:00:00Z'), now)).toBe('3d ago');
    expect(formatRelative(new Date('2026-11-28T11:45:00Z'), now)).toBe('15m ago');
  });
});
