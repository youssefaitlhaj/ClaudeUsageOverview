import { SignJWT } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { loginAttempts, passkeys } from '../src/db/schema.ts';
import { openChallenge, sealChallenge, verifyAuthentication } from '../src/lib/passkeys.ts';
import { changePassword } from '../src/lib/preferences.ts';
import { getSetting } from '../src/lib/settings.ts';
import { checkPassword, completeSetup, isSetUp, setPassword } from '../src/lib/password.ts';
import { pickClientIp } from '../src/lib/client-ip.ts';
import { createSessionToken, verifySessionToken } from '../src/lib/session.ts';
import { makeTestDb } from './db.ts';

beforeAll(() => {
  process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-42';
  process.env.WEBAUTHN_RP_ID = 'localhost';
  process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
});

describe('session token', () => {
  it('round-trips', async () => {
    expect(await verifySessionToken(await createSessionToken())).toBe(true);
  });
  it('rejects tampered, missing, foreign and expired tokens', async () => {
    const t = await createSessionToken();
    expect(await verifySessionToken(t.slice(0, -2) + (t.endsWith('A') ? 'BB' : 'AA'))).toBe(false);
    expect(await verifySessionToken(undefined)).toBe(false);
    const foreign = await new SignJWT({ sub: 'owner' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(new TextEncoder().encode('another-secret-another-secret-123'));
    expect(await verifySessionToken(foreign)).toBe(false);
    const expired = await new SignJWT({ sub: 'owner' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(Math.floor(Date.now() / 1000) - 10).sign(new TextEncoder().encode(process.env.SESSION_SECRET));
    expect(await verifySessionToken(expired)).toBe(false);
  });
});

describe('pickClientIp', () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it('prefers the IP Vercel sets and ignores a spoofed x-forwarded-for', () => {
    expect(pickClientIp(h({ 'x-vercel-forwarded-for': '9.9.9.9', 'x-forwarded-for': '1.1.1.1, 9.9.9.9' }))).toBe('9.9.9.9');
  });
  it('falls back to x-real-ip, then the right-most forwarded entry', () => {
    expect(pickClientIp(h({ 'x-real-ip': '8.8.8.8', 'x-forwarded-for': '1.1.1.1' }))).toBe('8.8.8.8');
    expect(pickClientIp(h({ 'x-forwarded-for': '1.1.1.1, 7.7.7.7' }))).toBe('7.7.7.7');
    expect(pickClientIp(h({}))).toBe('local');
  });
});

describe('session epoch', () => {
  it('rejects tokens from an older epoch when an epoch is expected', async () => {
    const t = await createSessionToken(1);
    expect(await verifySessionToken(t, 1)).toBe(true);
    expect(await verifySessionToken(t, 2)).toBe(false);
    expect(await verifySessionToken(t)).toBe(true); // optimistic proxy check
  });

  it('changing the password starts a new epoch', async () => {
    const db = await makeTestDb();
    await setPassword(db, 'correct horse battery');
    const before = await getSetting(db, 'session_epoch');
    await changePassword(db, 'correct horse battery', 'a brand new password');
    expect(await getSetting(db, 'session_epoch')).toBe(before + 1);
  });
});

describe('password', () => {
  let db: Db;
  beforeEach(async () => {
    db = await makeTestDb();
  });

  it('rejects passwords shorter than 12 characters', async () => {
    await expect(setPassword(db, 'short-pw')).rejects.toThrow(/12/);
  });

  it('checks the password', async () => {
    await setPassword(db, 'correct horse battery');
    expect(await checkPassword(db, '1.1.1.1', 'correct horse battery')).toBe('ok');
    expect(await checkPassword(db, '1.1.1.1', 'wrong password!!')).toBe('bad');
  });

  it('locks an ip after 5 failures in 15 minutes', async () => {
    await setPassword(db, 'correct horse battery');
    for (let i = 0; i < 5; i++) expect(await checkPassword(db, '2.2.2.2', 'nope nope nope')).toBe('bad');
    expect(await checkPassword(db, '2.2.2.2', 'correct horse battery')).toBe('locked');
    expect(await checkPassword(db, '3.3.3.3', 'correct horse battery')).toBe('ok');
  });

  it('parallel wrong guesses cannot get past the per-ip limit', async () => {
    await setPassword(db, 'correct horse battery');
    const results = await Promise.all(Array.from({ length: 20 }, () => checkPassword(db, '4.4.4.4', 'wrong guess here')));
    expect(results.filter((r) => r === 'bad').length).toBeLessThanOrEqual(5);
  });

  it('locks the account after 20 failures from many ips', async () => {
    await setPassword(db, 'correct horse battery');
    for (let i = 0; i < 20; i++) expect(await checkPassword(db, `10.0.0.${i}`, 'wrong guess here')).toBe('bad');
    expect(await checkPassword(db, '10.0.1.1', 'correct horse battery')).toBe('locked');
  });

  it('attempts rejected while locked do not extend the lockout', async () => {
    await setPassword(db, 'correct horse battery');
    for (let i = 0; i < 20; i++) await checkPassword(db, `10.0.0.${i}`, 'wrong guess here');
    for (let i = 0; i < 10; i++) expect(await checkPassword(db, '10.0.2.1', 'wrong guess here')).toBe('locked');
    expect(await db.select().from(loginAttempts)).toHaveLength(20);
  });

  it('only one of two simultaneous setups wins', async () => {
    const results = await Promise.allSettled([
      completeSetup(db, 'first owner password', 'UTC'),
      completeSetup(db, 'second owner password', 'UTC'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('setup works once', async () => {
    expect(await isSetUp(db)).toBe(false);
    await completeSetup(db, 'correct horse battery', 'Africa/Casablanca');
    expect(await isSetUp(db)).toBe(true);
    await expect(completeSetup(db, 'another long password', 'UTC')).rejects.toThrow(/already/);
  });
});

describe('passkey challenge cookie', () => {
  it('only accepts challenges the server sealed', async () => {
    expect(await openChallenge(await sealChallenge('abc'))).toBe('abc');
    expect(await openChallenge('abc')).toBeNull();
    expect(await openChallenge(undefined)).toBeNull();
  });
});

describe('passkeys', () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const response = (challenge: string, credId = 'cred-1') => ({
    id: credId, rawId: credId, type: 'public-key' as const, clientExtensionResults: {},
    response: { clientDataJSON: b64({ type: 'webauthn.get', challenge, origin: 'http://localhost:3000' }), authenticatorData: 'AAAA', signature: 'AAAA' },
  });

  it('rejects a mismatched challenge and unknown credentials', async () => {
    const db = await makeTestDb();
    await db.insert(passkeys).values({ credentialId: 'cred-1', publicKey: 'AAAA', counter: 0, name: 'Test' });
    expect(await verifyAuthentication(db, response('abc'), 'xyz')).toBe(false);
    expect(await verifyAuthentication(db, response('xyz', 'unknown'), 'xyz')).toBe(false);
  });
});
