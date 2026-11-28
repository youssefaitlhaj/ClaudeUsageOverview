'use client';

import { useActionState, useEffect, useRef } from 'react';
import { setupAction, type FormState } from '@/app/(auth)/actions';

export function SetupForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(setupAction, {});
  const tz = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (tz.current) tz.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }, []);

  return (
    <form action={formAction} className="form">
      <input type="hidden" name="timezone" defaultValue="UTC" ref={tz} />
      <label className="field">
        <span>Password</span>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} />
        <small className="muted">At least 12 characters. You can add a passkey next.</small>
      </label>
      <label className="field">
        <span>Confirm password</span>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={12} />
      </label>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn-primary btn-lg" disabled={pending}>
        {pending ? 'Setting up…' : 'Create owner account'}
      </button>
    </form>
  );
}
