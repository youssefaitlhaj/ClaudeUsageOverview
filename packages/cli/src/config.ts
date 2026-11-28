import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { configDir } from './paths.ts';

export interface CliConfig {
  url: string;
  token: string;
  machineId: string;
  machineName: string;
}

const configPath = () => join(configDir(), 'config.json');

export async function readConfig(): Promise<CliConfig | null> {
  try {
    return JSON.parse(await readFile(configPath(), 'utf8')) as CliConfig;
  } catch {
    return null;
  }
}

export async function writeConfig(c: CliConfig): Promise<void> {
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  await writeFile(configPath(), JSON.stringify(c, null, 2), { mode: 0o600 });
  await chmod(configPath(), 0o600);
}
