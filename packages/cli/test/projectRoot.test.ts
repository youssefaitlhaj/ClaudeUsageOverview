import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveProjectRoot } from '../src/projectRoot.ts';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'ignore' });
function repo() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cuo-repo-')));
  git(dir, 'init', '-q');
  git(dir, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
  mkdirSync(join(dir, 'sub', 'deeper'), { recursive: true });
  return dir;
}

describe('resolveProjectRoot', () => {
  it('maps a subdirectory to the repo root', () => {
    const dir = repo();
    expect(resolveProjectRoot(join(dir, 'sub', 'deeper'))).toBe(dir);
  });
  it('maps a worktree to the main repo root', () => {
    const dir = repo();
    const wt = join(realpathSync(tmpdir()), 'cuo-wt-' + Date.now());
    git(dir, 'worktree', 'add', '-q', wt);
    expect(resolveProjectRoot(wt)).toBe(dir);
  });
  it('falls back to the path when it does not exist', () => {
    const p = join(tmpdir(), 'cuo-missing-' + Date.now());
    expect(resolveProjectRoot(p)).toBe(p);
  });
  it('falls back to the dir when it is not a git repo', () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cuo-plain-')));
    expect(resolveProjectRoot(dir)).toBe(dir);
  });
});
