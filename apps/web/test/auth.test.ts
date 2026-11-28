import { SignJWT } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.ts';
import { passkeys } from '../src/db/schema.ts';
import { openChallenge, sealChallenge, verifyAuthentication } from '../src/lib/passkeys.ts';
import { changePassword } from '../src/lib/preferences.ts';
import { getSetting } from '../src/lib/settings.ts';
import { checkPassword, completeSetup, isSetUp, setPassword } from '../src/lib/password.ts';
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
