'use client';

import { useActionState } from 'react';

export interface ActionResult {
  error?: string;
  ok?: string;
  token?: string;
}

/** A form bound to a server action that reports success or a readable error. */
export function ActionForm({
  action,
  children,
  className = 'form',
  submit,
  submitClass = 'btn',
}: {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  children?: React.ReactNode;
  className?: string;
  submit: string;
  submitClass?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {children}
      <div className="row-wrap">
        <button className={submitClass} type="submit" disabled={pending}>{pending ? 'Saving…' : submit}</button>
        {state.error && <span className="form-error" role="alert">{state.error}</span>}
        {state.ok && <span className="form-ok" role="status">{state.ok}</span>}
      </div>
      {state.token && <TokenReveal token={state.token} />}
    </form>
  );
}

function TokenReveal({ token }: { token: string }) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return (
    <div className="stack" style={{ gridColumn: '1 / -1' }}>
      <p className="muted">Copy this token now. It won’t be shown again.</p>
      <div className="secret" id="device-token">{token}</div>
      <button
        type="button"
        className="btn"
        onClick={() => navigator.clipboard?.writeText(token).catch(() => {
          const r = document.createRange();
          r.selectNodeContents(document.getElementById('device-token')!);
          getSelection()?.removeAllRanges();
          getSelection()?.addRange(r);
        })}
      >
        Copy token
      </button>
      <p className="muted">Then run this on the Mac and paste the token when asked:</p>
      <div className="secret">claude-usage login --url {origin}</div>
    </div>
  );
}
