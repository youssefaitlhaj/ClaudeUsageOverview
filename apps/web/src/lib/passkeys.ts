import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { eq } from 'drizzle-orm';
import { SignJWT, jwtVerify } from 'jose';
import type { Db } from '@/db/client';
import { passkeys } from '@/db/schema';
import { secret } from '@/lib/session';

const rp = () => ({ id: process.env.WEBAUTHN_RP_ID ?? 'localhost', origin: process.env.WEBAUTHN_ORIGIN ?? 'http://localhost:3000' });
const toB64 = (u: Uint8Array) => Buffer.from(u).toString('base64url');
const fromB64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

export async function registrationOptions(db: Db) {
  const existing = await db.select().from(passkeys);
  return generateRegistrationOptions({
    rpName: 'Usage Overview',
    rpID: rp().id,
    userName: 'owner',
    userDisplayName: 'Owner',
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports ?? undefined })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  });
}

export async function verifyRegistration(db: Db, body: RegistrationResponseJSON, expectedChallenge: string, name: string): Promise<boolean> {
  try {
    const r = await verifyRegistrationResponse({ response: body, expectedChallenge, expectedOrigin: rp().origin, expectedRPID: rp().id });
    if (!r.verified) return false;
    const c = r.registrationInfo.credential;
    await db.insert(passkeys).values({ credentialId: c.id, publicKey: toB64(c.publicKey), counter: c.counter, transports: c.transports ?? null, name: name.slice(0, 80) || 'Passkey' });
    return true;
  } catch {
    return false;
  }
}

export async function authenticationOptions(db: Db) {
  const existing = await db.select().from(passkeys);
  return generateAuthenticationOptions({
    rpID: rp().id,
    userVerification: 'preferred',
    allowCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports ?? undefined })),
  });
}

export async function verifyAuthentication(db: Db, body: AuthenticationResponseJSON, expectedChallenge: string): Promise<boolean> {
  const [cred] = await db.select().from(passkeys).where(eq(passkeys.credentialId, body.id));
  if (!cred) return false;
  try {
    const r = await verifyAuthenticationResponse({
      response: body,
      expectedChallenge,
      expectedOrigin: rp().origin,
      expectedRPID: rp().id,
      credential: { id: cred.credentialId, publicKey: fromB64(cred.publicKey), counter: cred.counter, transports: (cred.transports ?? undefined) as never },
    });
    if (!r.verified) return false;
    await db.update(passkeys).set({ counter: r.authenticationInfo.newCounter }).where(eq(passkeys.credentialId, cred.credentialId));
    return true;
  } catch {
    return false;
  }
}

/** The challenge travels in a cookie, so it is signed: a client can't swap in a challenge from a captured assertion. */
export async function sealChallenge(challenge: string): Promise<string> {
  return new SignJWT({ chal: challenge, aud: 'webauthn' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('5m').sign(secret());
}

export async function openChallenge(value: string | undefined): Promise<string | null> {
  if (!value) return null;
  try {
    const { payload } = await jwtVerify(value, secret(), { algorithms: ['HS256'], audience: 'webauthn' });
    return typeof payload.chal === 'string' ? payload.chal : null;
  } catch {
    return null;
  }
}
