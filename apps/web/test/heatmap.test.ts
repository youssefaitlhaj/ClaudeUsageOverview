import { describe, expect, it } from 'vitest';
import { bucketLevels } from '../src/lib/heatmap.ts';

describe('bucketLevels', () => {
  it('maps zeros to 0 and non-zero values to quartile levels 1-4', () => {
    expect(bucketLevels([0, 1, 2, 3, 4, 0])).toEqual([0, 1, 2, 3, 4, 0]);
  });
  it('gives equal values the same level', () => {
    expect(bucketLevels([5, 5, 5, 0])).toEqual([1, 1, 1, 0]);
  });
  it('handles all zeros and empty input', () => {
    expect(bucketLevels([0, 0])).toEqual([0, 0]);
    expect(bucketLevels([])).toEqual([]);
  });
  it('scales outliers into the top level only', () => {
    const levels = bucketLevels([1, 1, 1, 1, 1, 1, 1, 100]);
    expect(levels.at(-1)).toBe(4);
    expect(new Set(levels.slice(0, -1))).toEqual(new Set([1]));
  });
});
