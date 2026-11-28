import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { getIngestConfig } from '../api.ts';
import { readConfig, writeConfig, type CliConfig } from '../config.ts';
import { claudeSettingsPath } from '../paths.ts';
import { ask } from '../prompt.ts';
import { raiseRetention } from '../retention.ts';

export async function runLogin(url: string | undefined): Promise<void> {
  if (!url) throw new Error('Usage: claude-usage login --url https://your-app.vercel.app');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
    throw new Error('Use an https:// URL (plain http is only allowed for localhost).');
  }
  const token = await ask('Device token (from Settings → Devices): ', { hidden: true });
  if (!token) throw new Error('No token entered.');
  const previous = await readConfig();
  const config: CliConfig = { url: parsed.origin, token, machineId: previous?.machineId ?? randomUUID(), machineName: previous?.machineName ?? hostname() };
  await getIngestConfig(config); // proves URL + token work before saving
  await writeConfig(config);
  console.log(`Logged in to ${config.url} as "${config.machineName}".`);

  const answer = (await ask('Raise Claude Code log retention to 365 days so old sessions are kept until synced? (Y/n) ')).toLowerCase();
  if (answer === '' || answer === 'y' || answer === 'yes') {
    const r = await raiseRetention(claudeSettingsPath());
    console.log(r === 'raised' ? 'Set cleanupPeriodDays to 365 in ~/.claude/settings.json.' : 'Retention is already 365 days or more.');
  }
  console.log('Next: run claude-usage sync');
}
