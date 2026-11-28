import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';

const cache = new Map<string, string>();

/** Git repo root of `cwd` (worktrees resolve to the main repo); falls back to `cwd`. */
export function resolveProjectRoot(cwd: string): string {
  const hit = cache.get(cwd);
  if (hit) return hit;
  let root = cwd;
  try {
    const out = execFileSync('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000,
    }).trim();
    if (out.endsWith('/.git')) root = dirname(out);
  } catch {
    // missing directory or not a repo
  }
  cache.set(cwd, root);
  return root;
}
