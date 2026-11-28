import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { createSessionParser, mergeParsed, type ParsedSession } from '@cuo/core';

export interface SessionGroup {
  sessionId: string;
  mainPath: string;
  subagentPaths: string[];
  fingerprint: string;
}

async function list(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

/** Groups `<project>/<sessionId>.jsonl` with `<project>/<sessionId>/subagents/agent-*.jsonl`. */
export async function scanSessions(root: string): Promise<SessionGroup[]> {
  const groups: SessionGroup[] = [];
  for (const project of await list(root)) {
    const dir = join(root, project);
    for (const file of await list(dir)) {
      if (!file.endsWith('.jsonl')) continue;
      const sessionId = basename(file, '.jsonl');
      const subDir = join(dir, sessionId, 'subagents');
      const subagentPaths = (await list(subDir)).filter((f) => f.endsWith('.jsonl')).sort().map((f) => join(subDir, f));
      const mainPath = join(dir, file);
      let size = 0;
      let mtime = 0;
      for (const p of [mainPath, ...subagentPaths]) {
        const s = await stat(p);
        size += s.size;
        mtime = Math.max(mtime, s.mtimeMs);
      }
      groups.push({ sessionId, mainPath, subagentPaths, fingerprint: `${size}:${Math.round(mtime)}` });
    }
  }
  return groups;
}

async function* readLines(path: string): AsyncGenerator<string> {
  const rl = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) yield line;
}

async function parseFile(path: string, sidechain: boolean): Promise<ParsedSession> {
  const parser = createSessionParser({ sidechain });
  for await (const l of readLines(path)) parser.push(l);
  return parser.result();
}

export async function loadGroup(g: SessionGroup): Promise<ParsedSession> {
  const main = await parseFile(g.mainPath, false);
  const subs: ParsedSession[] = [];
  for (const p of g.subagentPaths) subs.push(await parseFile(p, true));
  return mergeParsed({ ...main, sessionId: main.sessionId || g.sessionId }, ...subs);
}
