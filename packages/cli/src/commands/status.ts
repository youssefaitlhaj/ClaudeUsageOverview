import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { readConfig } from '../config.ts';
import { claudeProjectsDir, configDir } from '../paths.ts';
import { scanSessions } from '../scan.ts';
import { readState } from '../state.ts';

export async function runStatus(): Promise<void> {
  const config = await readConfig();
  if (!config) {
    console.log('Not logged in. Run claude-usage login --url <your app URL>.');
    return;
  }
  const state = await readState(config.url);
  const groups = await scanSessions(claudeProjectsDir());
  const pending = groups.filter((g) => state[g.sessionId] !== g.fingerprint).length;
  let last = 'never';
  try {
    last = (await stat(join(configDir(), 'state.json'))).mtime.toLocaleString();
  } catch {}
  console.log(`App:        ${config.url}`);
  console.log(`Machine:    ${config.machineName}`);
  console.log(`Last sync:  ${last}`);
  console.log(`Pending:    ${pending} of ${groups.length} sessions changed since last sync`);
}
