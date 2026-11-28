import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { raiseRetention } from '../src/retention.ts';

const tmp = () => join(mkdtempSync(join(tmpdir(), 'cuo-ret-')), 'settings.json');

describe('raiseRetention', () => {
  it('sets cleanupPeriodDays and keeps other keys', async () => {
    const p = tmp();
    writeFileSync(p, JSON.stringify({ theme: 'dark', cleanupPeriodDays: 30 }));
    expect(await raiseRetention(p)).toBe('raised');
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ theme: 'dark', cleanupPeriodDays: 365 });
  });
  it('leaves a value that is already high enough', async () => {
    const p = tmp();
    writeFileSync(p, JSON.stringify({ cleanupPeriodDays: 400 }));
    expect(await raiseRetention(p)).toBe('already');
    expect(JSON.parse(readFileSync(p, 'utf8')).cleanupPeriodDays).toBe(400);
  });
  it('creates the file if missing', async () => {
    const p = tmp();
    expect(await raiseRetention(p)).toBe('raised');
    expect(JSON.parse(readFileSync(p, 'utf8'))).toEqual({ cleanupPeriodDays: 365 });
  });
});
