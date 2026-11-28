export interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
}

export interface ParsedEvent extends TokenCounts {
  id: string;
  ts: string;
  model: string;
  speed: 'standard' | 'fast';
  isSidechain: boolean;
}

export type MarkKind = 'prompt' | 'tool' | 'assistant';

export interface Mark {
  ts: string;
  kind: MarkKind;
}

export interface ParsedSession {
  sessionId: string;
  cwd: string | null;
  gitBranch: string | null;
  events: ParsedEvent[];
  marks: Mark[];
}
