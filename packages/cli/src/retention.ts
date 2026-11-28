import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/** Raise Claude Code's log retention so old sessions survive until they are synced. */
export async function raiseRetention(settingsPath: string, days = 365): Promise<'raised' | 'already'> {
  let settings: Record<string, unknown> = {};
  try {
    settings = JSON.parse(await readFile(settingsPath, 'utf8')) as Record<string, unknown>;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; // never clobber a file we could not parse
  }
  const current = typeof settings.cleanupPeriodDays === 'number' ? settings.cleanupPeriodDays : 0;
  if (current >= days) return 'already';
  settings.cleanupPeriodDays = days;
  await mkdir(dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, JSON.stringify(settings, null, 2) + '\n');
  return 'raised';
}
