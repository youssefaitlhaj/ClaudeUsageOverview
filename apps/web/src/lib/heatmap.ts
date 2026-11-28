/** Heatmap intensity: 0 for no usage, 1–4 by the share of active days with a smaller value (quartiles). */
export function bucketLevels(values: number[]): number[] {
  const nonZero = values.filter((v) => v > 0).sort((a, b) => a - b);
  const n = nonZero.length;
  const below = (v: number) => {
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (nonZero[mid]! < v) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return values.map((v) => (v > 0 ? Math.min(4, 1 + Math.floor((4 * below(v)) / n)) : 0));
}
