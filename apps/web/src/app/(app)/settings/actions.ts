'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import type { ActionResult } from '@/components/ui/ActionForm';
import { limitCalibrations, passkeys } from '@/db/schema';
import { startSession } from '@/lib/auth';
import { pageContext } from '@/lib/context';
import { changePassword, deletePrice, savePlan, savePreferences, upsertPrice } from '@/lib/preferences';
import { createDeviceToken, revokeDeviceToken } from '@/lib/tokens';

async function run(fn: () => Promise<string | ActionResult>): Promise<ActionResult> {
  try {
    const r = await fn();
    revalidatePath('/', 'layout');
    return typeof r === 'string' ? { ok: r } : r;
  } catch (e) {
    unstable_rethrow(e); // let Next's redirect to /login through when the session has expired
    return { error: e instanceof Error ? e.message : 'Something went wrong.' };
  }
}
const str = (f: FormData, k: string) => String(f.get(k) ?? '');
const n = (f: FormData, k: string) => Number(str(f, k));

export async function savePlanAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await savePlan(db, str(f, 'name'), n(f, 'price'));
    return 'Plan saved.';
  });
}

export async function savePreferencesAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await savePreferences(db, { idleCutoffSeconds: n(f, 'idle'), timezone: str(f, 'timezone') });
    return 'Saved. Run claude-usage sync --full to apply a new idle cutoff to past sessions.';
  });
}

export async function savePriceAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await upsertPrice(db, { modelPattern: str(f, 'pattern'), input: n(f, 'input'), output: n(f, 'output'), cacheRead: n(f, 'cacheRead'), cacheWrite5m: n(f, 'cacheWrite5m'), cacheWrite1h: n(f, 'cacheWrite1h') });
    return 'Saved. Costs recalculated.';
  });
}

export async function deletePriceAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await deletePrice(db, str(f, 'pattern'));
    return 'Price removed.';
  });
}

export async function createDeviceAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    const { token } = await createDeviceToken(db, str(f, 'name').trim().slice(0, 60) || 'My Mac');
    return { token };
  });
}

export async function revokeDeviceAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await revokeDeviceToken(db, str(f, 'id'));
    return 'Token revoked.';
  });
}

export async function changePasswordAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    if (str(f, 'next') !== str(f, 'confirm')) throw new Error('The new passwords don’t match.');
    await changePassword(db, str(f, 'current'), str(f, 'next'));
    await startSession(); // new epoch: keep this device signed in, every other one is signed out
    return 'Password changed. Other devices are signed out.';
  });
}

export async function deletePasskeyAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await db.delete(passkeys).where(eq(passkeys.credentialId, str(f, 'id')));
    return 'Passkey removed.';
  });
}

export async function deleteCalibrationAction(_: ActionResult, f: FormData) {
  return run(async () => {
    const { db } = await pageContext();
    await db.delete(limitCalibrations).where(eq(limitCalibrations.id, n(f, 'id')));
    return 'Removed.';
  });
}
