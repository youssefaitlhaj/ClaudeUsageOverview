import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'cuo_session';
export const SESSION_DAYS = 30;

export function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set to at least 32 characters');
  return new TextEncoder().encode(s);
}

/** `epoch` changes when the password changes, which ends every older session. */
export async function createSessionToken(epoch = 0): Promise<string> {
  return new SignJWT({ sub: 'owner', ep: epoch }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${SESSION_DAYS}d`).sign(secret());
}

/** Without `expectedEpoch` (the proxy's optimistic check) only signature and expiry are checked. */
export async function verifySessionToken(value: string | undefined, expectedEpoch?: number): Promise<boolean> {
  if (!value) return false;
  try {
    const { payload } = await jwtVerify(value, secret(), { algorithms: ['HS256'] });
    if (payload.sub !== 'owner') return false;
    return expectedEpoch === undefined || (payload.ep ?? 0) === expectedEpoch;
  } catch {
    return false;
  }
}
