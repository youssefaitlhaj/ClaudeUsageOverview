import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { configDir } from './paths.ts';

/** sessionId -> fingerprint of the files last accepted by one server. */
export type SyncState = Record<string, string>;
type StateFile = Record<string, SyncState>; // keyed by server URL

const statePath = () => join(configDir(), 'state.json');

async function readAll(): Promise<StateFile> {
  try {
    const raw = JSON.parse(await readFile(statePath(), 'utf8')) as Record<string, unknown>;
    // Only per-URL maps are valid; anything else (an older flat format) starts fresh.
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && typeof v === 'object')) as StateFile;
  } catch {
    return {};
  }
}

export async function readState(url: string): Promise<SyncState> {
  return (await readAll())[url] ?? {};
}

export async function writeState(url: string, s: SyncState): Promise<void> {
  const all = await readAll();
  all[url] = s;
  await mkdir(configDir(), { recursive: true });
  const tmp = statePath() + '.tmp';
  await writeFile(tmp, JSON.stringify(all));
  await rename(tmp, statePath());
}
