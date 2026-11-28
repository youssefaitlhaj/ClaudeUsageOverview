import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { apiTokens } from '@/db/schema';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createDeviceToken(db: Db, name: string): Promise<{ token: string; id: string }> {
  const token = 'cuo_' + randomBytes(32).toString('base64url');
  const id = randomUUID();
  await db.insert(apiTokens).values({ id, name, tokenHash: hash(token) });
  return { token, id };
}

export async function verifyBearer(db: Db, header: string | null): Promise<{ tokenId: string; machineId: string | null } | null> {
  const m = header?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const [row] = await db
    .select()
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, hash(m[1]!)), isNull(apiTokens.revokedAt)));
  if (!row) return null;
  await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, row.id));
  return { tokenId: row.id, machineId: row.machineId };
}

export async function revokeDeviceToken(db: Db, id: string): Promise<void> {
  await db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.id, id));
}
