import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeParsed, parseSessionLines } from '../src/parse.ts';

const lines = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8').split('\n');
const basic = () => parseSessionLines(lines('session-basic.jsonl'));

describe('parseSessionLines', () => {
  it('dedupes repeated message ids, last wins', () => {
    const a = basic().events.filter((e) => e.id === 'msg_A');
    expect(a).toHaveLength(1);
    expect(a[0]!.output).toBe(42);
  });

  it('splits cache writes by TTL', () => {
    const s = basic();
    const a = s.events.find((e) => e.id === 'msg_A')!;
    expect(a.cacheWrite1h).toBe(6277);
    expect(a.cacheWrite5m).toBe(0);
    const b = s.events.find((e) => e.id === 'msg_B')!;
    expect(b.cacheWrite5m).toBe(100);
    expect(b.cacheWrite1h).toBe(0);
  });

  it('emits one event per iteration on model fallback', () => {
    const s = parseSessionLines(lines('session-fallback.jsonl'));
    const x = s.events.filter((e) => e.id.startsWith('msg_X'));
    expect(x.map((e) => e.id)).toEqual(['msg_X:0', 'msg_X:1']);
    expect(x.map((e) => e.model)).toEqual(['claude-fable-5', 'claude-opus-4-8']);
    expect(x.map((e) => e.output)).toEqual([1338, 1773]);
    expect(x[0]!.cacheWrite1h).toBe(6277);
    const y = s.events.filter((e) => e.id.startsWith('msg_Y'));
    expect(y).toHaveLength(1);
    expect(y[0]!.id).toBe('msg_Y');
    expect(y[0]!.model).toBe('claude-opus-5-5');
    expect(y[0]!.input).toBe(7);
  });

  it('classifies marks', () => {
    const kinds = basic().marks.map((m) => m.kind);
    // prompt, (meta skipped), 3x assistant lines for msg_A interleaved with a tool result, msg_B, synthetic still an assistant line
    expect(kinds).toEqual(['prompt', 'assistant', 'assistant', 'tool', 'assistant', 'assistant', 'assistant']);
  });

  it('skips invalid lines and synthetic model', () => {
    const ids = basic().events.map((e) => e.id).sort();
    expect(ids).toEqual(['msg_A', 'msg_B']);
  });

  it('reads session metadata', () => {
    const s = basic();
    expect(s.sessionId).toBe('s-basic');
    expect(s.cwd).toBe('/tmp/proj');
    expect(s.gitBranch).toBe('main');
  });

  it('reads speed', () => {
    const s = basic();
    expect(s.events.find((e) => e.id === 'msg_A')!.speed).toBe('fast');
    expect(s.events.find((e) => e.id === 'msg_B')!.speed).toBe('standard');
  });

  it('never carries content', () => {
    expect(JSON.stringify(basic())).not.toContain('SECRET_PROMPT_TEXT');
  });
});

describe('mergeParsed', () => {
  it('marks subagent events as sidechain and keeps main marks only', () => {
    const main = basic();
    const sub = parseSessionLines(lines('subagent.jsonl'));
    const merged = mergeParsed(main, sub);
    expect(merged.events.find((e) => e.id === 'msg_C')!.isSidechain).toBe(true);
    expect(merged.events.find((e) => e.id === 'msg_A')!.isSidechain).toBe(false);
    expect(merged.marks).toEqual(main.marks);
    expect(merged.events).toHaveLength(3);
  });
});

describe('createSessionParser', () => {
  it('parses line by line to the same result as parseSessionLines', async () => {
    const { createSessionParser } = await import('../src/parse.ts');
    const p = createSessionParser();
    for (const l of lines('session-basic.jsonl')) p.push(l);
    expect(p.result()).toEqual(basic());
  });
});
