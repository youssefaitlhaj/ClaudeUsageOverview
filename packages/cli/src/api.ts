import { IngestConfigSchema, type IngestConfig, type IngestResult, type IngestSession } from '@cuo/core';
import type { CliConfig } from './config.ts';

const endpoint = (c: CliConfig, path: string) => new URL(path, c.url.endsWith('/') ? c.url : c.url + '/').toString();
const headers = (c: CliConfig) => ({ authorization: `Bearer ${c.token}`, 'content-type': 'application/json' });

async function fail(res: Response, what: string): Promise<never> {
  const body = (await res.text()).slice(0, 500);
  if (res.status === 401) throw new Error(`${what} failed: the server rejected the token (401). Create a new device token in Settings and run claude-usage login again.`);
  throw new Error(`${what} failed: server returned ${res.status}${body ? `: ${body}` : ''}`);
}

export async function getIngestConfig(c: CliConfig, fetchImpl: typeof fetch = fetch): Promise<IngestConfig> {
  const res = await fetchImpl(endpoint(c, 'api/ingest/config'), { headers: headers(c) });
  if (!res.ok) await fail(res, 'Reading server config');
  return IngestConfigSchema.parse(await res.json());
}

export async function postSessions(c: CliConfig, sessions: IngestSession[], fetchImpl: typeof fetch = fetch): Promise<IngestResult> {
  const res = await fetchImpl(endpoint(c, 'api/ingest'), {
    method: 'POST',
    headers: headers(c),
    body: JSON.stringify({ machineId: c.machineId, machineName: c.machineName, sessions }),
  });
  if (!res.ok) await fail(res, 'Sync');
  return (await res.json()) as IngestResult;
}
