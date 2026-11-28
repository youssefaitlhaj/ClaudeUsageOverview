import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { cookies } from 'next/headers';
import { getDb } from '@/db/client';
import { isOwner, startSession } from '@/lib/auth';
import { authenticationOptions, openChallenge, registrationOptions, sealChallenge, verifyAuthentication, verifyRegistration } from '@/lib/passkeys';

const CHALLENGE_COOKIE = 'cuo_chal';

async function keepChallenge(challenge: string) {
  (await cookies()).set(CHALLENGE_COOKIE, await sealChallenge(challenge), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/auth', maxAge: 300 });
}

async function takeChallenge(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(CHALLENGE_COOKIE)?.value;
  jar.delete(CHALLENGE_COOKIE);
  return openChallenge(value);
}

export async function POST(req: Request, ctx: RouteContext<'/api/auth/passkey/[step]'>) {
  const { step } = await ctx.params;
  const db = await getDb();

  if (step === 'register-options' || step === 'register-verify') {
    if (!(await isOwner())) return Response.json({ error: 'Sign in first' }, { status: 401 });
    if (step === 'register-options') {
      const options = await registrationOptions(db);
      await keepChallenge(options.challenge);
      return Response.json(options);
    }
    const { response, name } = (await req.json()) as { response: RegistrationResponseJSON; name?: string };
    const challenge = await takeChallenge();
    const ok = challenge !== null && (await verifyRegistration(db, response, challenge, name ?? 'Passkey'));
    return ok ? Response.json({ ok }) : Response.json({ error: 'Passkey could not be verified. Try again.' }, { status: 400 });
  }

  if (step === 'login-options') {
    const options = await authenticationOptions(db);
    await keepChallenge(options.challenge);
    return Response.json(options);
  }
  if (step === 'login-verify') {
    const challenge = await takeChallenge();
    const body = (await req.json()) as AuthenticationResponseJSON;
    if (challenge === null || !(await verifyAuthentication(db, body, challenge))) {
      return Response.json({ error: 'Passkey sign-in failed. Use your password instead.' }, { status: 401 });
    }
    await startSession();
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Not found' }, { status: 404 });
}
