import type { Db } from '@/db/client';
import { limitCalibrations } from '@/db/schema';
import { getLimitStatus } from '@/lib/stats/queries';

/** "I hit my limit": remember the usage in the current window so later windows show a percentage. */
export async function recordLimitHit(db: Db, window: '5h' | 'week', now = new Date()): Promise<boolean> {
  const status = await getLimitStatus(db, now);
  const w = window === '5h' ? status.fiveHour : status.weekly;
  if (!w || w.tokens <= 0) return false;
  await db.insert(limitCalibrations).values({ window, tokensInWindow: w.tokens, costInWindow: w.costUsd, hitAt: now });
  return true;
}
