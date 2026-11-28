import { boolean, doublePrecision, index, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();

export const machines = pgTable('machines', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: createdAt(),
});

export const apiTokens = pgTable('api_tokens', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  machineId: text('machine_id').references(() => machines.id),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: createdAt(),
  lastUsedAt: ts('last_used_at'),
  revokedAt: ts('revoked_at'),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  rootPath: text('root_path').notNull().unique(),
  displayName: text('display_name').notNull(),
  mergedIntoId: integer('merged_into_id'),
  hidden: boolean('hidden').notNull().default(false),
});

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    projectId: integer('project_id').notNull().references(() => projects.id),
    machineId: text('machine_id').notNull().references(() => machines.id),
    startedAt: ts('started_at').notNull(),
    endedAt: ts('ended_at').notNull(),
    activeSeconds: integer('active_seconds').notNull(),
    claudeSeconds: integer('claude_seconds').notNull(),
    gitBranch: text('git_branch'),
  },
  (t) => [index('sessions_project_started_idx').on(t.projectId, t.startedAt)],
);

export const usageEvents = pgTable(
  'usage_events',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').notNull().references(() => projects.id),
    ts: ts('ts').notNull(),
    model: text('model').notNull(),
    speed: text('speed').notNull().default('standard'),
    isSidechain: boolean('is_sidechain').notNull().default(false),
    input: integer('input').notNull(),
    output: integer('output').notNull(),
    cacheRead: integer('cache_read').notNull(),
    cacheWrite5m: integer('cache_write_5m').notNull(),
    cacheWrite1h: integer('cache_write_1h').notNull(),
  },
  (t) => [index('usage_events_ts_idx').on(t.ts), index('usage_events_session_idx').on(t.sessionId), index('usage_events_project_ts_idx').on(t.projectId, t.ts)],
);

/** USD per million tokens; matched to models by longest prefix. */
export const prices = pgTable('prices', {
  modelPattern: text('model_pattern').primaryKey(),
  input: doublePrecision('input').notNull(),
  output: doublePrecision('output').notNull(),
  cacheRead: doublePrecision('cache_read').notNull(),
  cacheWrite5m: doublePrecision('cache_write_5m').notNull(),
  cacheWrite1h: doublePrecision('cache_write_1h').notNull(),
  fastMultiplier: doublePrecision('fast_multiplier').notNull().default(2),
});

export const limitCalibrations = pgTable('limit_calibrations', {
  id: serial('id').primaryKey(),
  window: text('window').notNull(), // '5h' | 'week'
  hitAt: ts('hit_at').notNull().defaultNow(),
  tokensInWindow: doublePrecision('tokens_in_window').notNull(),
  costInWindow: doublePrecision('cost_in_window').notNull(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
});

export const syncRuns = pgTable('sync_runs', {
  id: serial('id').primaryKey(),
  machineId: text('machine_id').notNull(),
  at: ts('at').notNull().defaultNow(),
  eventsAdded: integer('events_added').notNull(),
  sessionsTouched: integer('sessions_touched').notNull(),
});

export const passkeys = pgTable('passkeys', {
  credentialId: text('credential_id').primaryKey(),
  publicKey: text('public_key').notNull(), // base64url
  counter: integer('counter').notNull().default(0),
  transports: jsonb('transports').$type<string[]>(),
  name: text('name').notNull(),
  createdAt: createdAt(),
});

export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: serial('id').primaryKey(),
    ip: text('ip').notNull(),
    at: ts('at').notNull().defaultNow(),
  },
  (t) => [index('login_attempts_ip_at_idx').on(t.ip, t.at)],
);
