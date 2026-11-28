'use client';

import { startAuthentication } from '@simplewebauthn/browser';
import { useRouter } from 'next/navigation';
import { useActionState, useState } from 'react';
import { loginAction, type FormState } from '@/app/(auth)/actions';

export function LoginForm({ hasPasskey }: { hasPasskey: boolean }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(loginAction, {});
  const router = useRouter();
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signInWithPasskey() {
    setBusy(true);
    setPasskeyError(null);
    try {
      const optionsJSON = await (await fetch('/api/auth/passkey/login-options', { method: 'POST' })).json();
      const response = await startAuthentication({ optionsJSON });
      const res = await fetch('/api/auth/passkey/login-verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(response) });
      if (!res.ok) throw new Error((await res.json()).error ?? 'Passkey sign-in failed.');
      router.replace('/');
      router.refresh();
    } catch (e) {
      setPasskeyError(e instanceof Error && e.name !== 'NotAllowedError' ? e.message : 'Passkey sign-in was cancelled.');
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg">
      {hasPasskey && (
        <button type="button" className="btn btn-primary btn-lg" onClick={signInWithPasskey} disabled={busy}>
          {busy ? 'Waiting for passkey…' : 'Continue with passkey'}
        </button>
      )}
      {passkeyError && <p className="form-error" role="alert">{passkeyError}</p>}
      <form action={formAction} className="form">
        <label className="field">
          <span>Password</span>
          <input id="password" name="password" type="password" autoComplete="current-password" required minLength={12} />
        </label>
        {state.error && <p className="form-error" role="alert">{state.error}</p>}
        <button type="submit" className={hasPasskey ? 'btn' : 'btn btn-primary'} disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in with password'}
        </button>
      </form>
    </div>
  );
}
