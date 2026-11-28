'use client';

import { startRegistration } from '@simplewebauthn/browser';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function AddPasskey() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    setMsg({});
    try {
      const optionsJSON = await (await fetch('/api/auth/passkey/register-options', { method: 'POST' })).json();
      const response = await startRegistration({ optionsJSON });
      const name = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone or iPad' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'This device';
      const res = await fetch('/api/auth/passkey/register-verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ response, name }) });
      if (!res.ok) throw new Error((await res.json()).error ?? 'Passkey could not be added.');
      setMsg({ ok: 'Passkey added.' });
      router.refresh();
    } catch (e) {
      setMsg({ error: e instanceof Error && e.name !== 'NotAllowedError' ? e.message : 'Adding the passkey was cancelled.' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="row-wrap">
      <button type="button" className="btn btn-primary" onClick={add} disabled={busy}>{busy ? 'Waiting for passkey…' : 'Add a passkey'}</button>
      {msg.error && <span className="form-error" role="alert">{msg.error}</span>}
      {msg.ok && <span className="form-ok" role="status">{msg.ok}</span>}
    </div>
  );
}
