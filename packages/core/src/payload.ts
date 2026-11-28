import { z } from 'zod';

const count = z.number().int().nonnegative();
const isoTs = z.iso.datetime({ offset: true });

export const IngestEventSchema = z
  .object({
    id: z.string().min(1).max(200),
    ts: isoTs,
    model: z.string().min(1).max(100),
    speed: z.enum(['standard', 'fast']),
    isSidechain: z.boolean(),
    input: count,
    output: count,
    cacheRead: count,
    cacheWrite5m: count,
    cacheWrite1h: count,
  })
  .strict();

export const IngestSessionSchema = z
  .object({
    id: z.string().min(1).max(100),
    projectRoot: z.string().min(1).max(1000),
    gitBranch: z.string().max(300).nullable(),
    startedAt: isoTs,
    endedAt: isoTs,
    activeSeconds: count,
    claudeSeconds: count,
    events: z.array(IngestEventSchema),
  })
  .strict();

export const IngestPayloadSchema = z
  .object({
    machineId: z.uuid(),
    machineName: z.string().min(1).max(200),
    sessions: z.array(IngestSessionSchema).min(1).max(500),
  })
  .strict();

export const IngestConfigSchema = z.object({ idleCutoffSeconds: z.number().int().min(60).max(3600) });

export type IngestEvent = z.infer<typeof IngestEventSchema>;
export type IngestSession = z.infer<typeof IngestSessionSchema>;
export type IngestPayload = z.infer<typeof IngestPayloadSchema>;
export type IngestConfig = z.infer<typeof IngestConfigSchema>;
export interface IngestResult {
  sessions: number;
  events: number;
}
