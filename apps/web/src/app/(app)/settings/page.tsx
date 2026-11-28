import { desc } from 'drizzle-orm';
import type { Metadata } from 'next';
import { logoutAction } from '@/app/(auth)/actions';
import {
  changePasswordAction,
  createDeviceAction,
  deleteCalibrationAction,
  deletePasskeyAction,
  deletePriceAction,
  revokeDeviceAction,
  savePlanAction,
  savePreferencesAction,
  savePriceAction,
} from './actions';
import { AddPasskey } from '@/components/settings/AddPasskey';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { ActionForm } from '@/components/ui/ActionForm';
import { Card, PageHead } from '@/components/ui/Card';
import { apiTokens, passkeys, prices } from '@/db/schema';
import { pageContext, readParams, type SearchParams } from '@/lib/context';
import { formatRelative, formatTokens, formatUsd } from '@/lib/format';
import { getSetting } from '@/lib/settings';
import { getCalibrations, getUnpricedModels } from '@/lib/stats/queries';

export const metadata: Metadata = { title: 'Settings' };

const PLANS: Array<[string, number]> = [['Pro', 20], ['Max 5x', 100], ['Max 20x', 200], ['Team', 30], ['Custom', 0]];
const CUTOFFS = [120, 300, 600, 900, 1800];
const PRICE_FIELDS: Array<[string, string]> = [['input', 'Input'], ['output', 'Output'], ['cacheRead', 'Cache read'], ['cacheWrite5m', '5-min write'], ['cacheWrite1h', '1-hour write']];

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  const { db, tz, plan } = await pageContext();
  const q = await readParams(searchParams);
  const [idle, priceRows, unpriced, tokens, keys, calibrations] = await Promise.all([
    getSetting(db, 'idle_cutoff'),
    db.select().from(prices).orderBy(prices.modelPattern),
    getUnpricedModels(db),
    db.select().from(apiTokens).orderBy(desc(apiTokens.createdAt)),
    db.select().from(passkeys).orderBy(desc(passkeys.createdAt)),
    getCalibrations(db),
  ]);
  const zones = Intl.supportedValuesOf('timeZone');

  return (
    <>
      <PageHead title="Settings" />
      {q.welcome && (
        <div className="banner">You’re set up. Add a passkey for quick sign-in, then create a device token so your Mac can sync.</div>
      )}

      <Card title="Plan" action={<span className="small muted">used for plan value</span>}>
        <ActionForm action={savePlanAction} submit="Save plan" className="form form-2">
          <label className="field">
            <span>Plan</span>
            <select id="plan-name" name="name" defaultValue={PLANS.some(([n]) => n === plan.name) ? plan.name : 'Custom'}>
              {PLANS.map(([n, p]) => <option key={n} value={n}>{p ? `${n}, $${p}/month` : n}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Monthly price (USD)</span>
            <input id="plan-price" name="price" type="number" min={0} step={1} defaultValue={plan.price} required />
          </label>
        </ActionForm>
      </Card>

      <Card title="Preferences">
        <div className="stack-lg">
          <ActionForm action={savePreferencesAction} submit="Save preferences" className="form form-2">
            <label className="field">
              <span>Idle cutoff</span>
              <select id="idle" name="idle" defaultValue={idle}>
                {CUTOFFS.map((c) => <option key={c} value={c}>{c / 60} minutes</option>)}
              </select>
              <small className="muted">Gaps longer than this don’t count as active time.</small>
            </label>
            <label className="field">
              <span>Time zone</span>
              <select id="timezone" name="timezone" defaultValue={tz}>
                {!zones.includes(tz) && <option value={tz}>{tz}</option>}
                {zones.map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
              <small className="muted">Days, streaks and the heatmap follow this zone.</small>
            </label>
          </ActionForm>
          <div className="field"><span>Theme</span><ThemeToggle /></div>
        </div>
      </Card>

      <section className="card" id="prices">
        <div className="card-head"><h3>Model prices</h3><span className="small muted">USD per million tokens. Fast mode costs {priceRows[0]?.fastMultiplier ?? 2}× these rates.</span></div>
        {unpriced.length > 0 && <div className="banner" style={{ marginBottom: 14 }}>No price for {unpriced.join(', ')}. Add one below to include it in costs.</div>}
        <div className="stack">
          {[...unpriced.map((m) => ({ modelPattern: m, input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, isNew: true })), ...priceRows.map((p) => ({ ...p, isNew: false }))].map((p) => (
            <div key={p.modelPattern} className="stack-sm" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
              <ActionForm action={savePriceAction} submit={p.isNew ? 'Add price' : 'Save'} className="form" >
                <input type="hidden" name="pattern" value={p.modelPattern} />
                <code style={{ justifySelf: 'start' }}>{p.modelPattern}</code>
                <div className="row-wrap">
                  {PRICE_FIELDS.map(([k, label]) => (
                    <label key={k} className="field" style={{ width: 110 }}>
                      <span className="small">{label}</span>
                      <input id={`price-${p.modelPattern}-${k}`} name={k} type="number" min={0} step="0.001" defaultValue={p[k as keyof typeof p] as number} required className="num" />
                    </label>
                  ))}
                </div>
              </ActionForm>
              {!p.isNew && (
                <ActionForm action={deletePriceAction} submit="Remove" submitClass="link" className="row-wrap">
                  <input type="hidden" name="pattern" value={p.modelPattern} />
                </ActionForm>
              )}
            </div>
          ))}
          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <ActionForm action={savePriceAction} submit="Add model price" className="form">
              <label className="field" style={{ maxWidth: 320 }}>
                <span>Model name or prefix</span>
                <input id="price-new-pattern" name="pattern" placeholder="claude-opus-6" required />
              </label>
              <div className="row-wrap">
                {PRICE_FIELDS.map(([k, label]) => (
                  <label key={k} className="field" style={{ width: 110 }}>
                    <span className="small">{label}</span>
                    <input id={`price-new-${k}`} name={k} type="number" min={0} step="0.001" required className="num" />
                  </label>
                ))}
              </div>
            </ActionForm>
          </div>
        </div>
      </section>

      <section className="card" id="devices">
        <div className="card-head"><h3>Devices</h3><span className="small muted">Each Mac syncs with its own token.</span></div>
        <div className="stack-lg">
          <div className="list">
            {tokens.length === 0 && <p className="muted">No devices yet.</p>}
            {tokens.map((t) => (
              <div key={t.id} className="list-row">
                <span className="list-title">{t.name}</span>
                <span className="list-meta">
                  {t.revokedAt ? 'Revoked' : t.lastUsedAt ? `Last synced ${formatRelative(t.lastUsedAt)}` : 'Never used'}, created {formatRelative(t.createdAt)}
                </span>
                <span className="list-value">
                  {!t.revokedAt && (
                    <ActionForm action={revokeDeviceAction} submit="Revoke" submitClass="link" className="row-wrap">
                      <input type="hidden" name="id" value={t.id} />
                    </ActionForm>
                  )}
                </span>
              </div>
            ))}
          </div>
          <ActionForm action={createDeviceAction} submit="Create device token" submitClass="btn btn-primary" className="form">
            <label className="field" style={{ maxWidth: 320 }}>
              <span>Device name</span>
              <input id="device-name" name="name" placeholder="MacBook Pro" maxLength={60} />
            </label>
          </ActionForm>
        </div>
      </section>

      <Card title="Sign-in">
        <div className="stack-lg">
          <div className="list">
            {keys.map((k) => (
              <div key={k.credentialId} className="list-row">
                <span className="list-title">Passkey on {k.name}</span>
                <span className="list-meta">Added {formatRelative(k.createdAt)}</span>
                <span className="list-value">
                  <ActionForm action={deletePasskeyAction} submit="Remove" submitClass="link" className="row-wrap">
                    <input type="hidden" name="id" value={k.credentialId} />
                  </ActionForm>
                </span>
              </div>
            ))}
          </div>
          <AddPasskey />
          <ActionForm action={changePasswordAction} submit="Change password" className="form form-2">
            <label className="field"><span>Current password</span><input id="pw-current" name="current" type="password" autoComplete="current-password" required /></label>
            <span />
            <label className="field"><span>New password</span><input id="pw-next" name="next" type="password" autoComplete="new-password" minLength={12} required /></label>
            <label className="field"><span>Confirm new password</span><input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></label>
          </ActionForm>
          <form action={logoutAction}><button className="btn btn-ghost" type="submit">Sign out</button></form>
        </div>
      </Card>

      {calibrations.length > 0 && (
        <Card title="Limit calibrations" action={<span className="small muted">the median sets your ceiling</span>}>
          <div className="list">
            {calibrations.map((c) => (
              <div key={c.id} className="list-row">
                <span className="list-title">{c.window === '5h' ? '5-hour window' : 'Weekly'}: {formatTokens(c.tokensInWindow)} tokens, {formatUsd(c.costInWindow)}</span>
                <span className="list-meta">{formatRelative(c.hitAt)}</span>
                <span className="list-value">
                  <ActionForm action={deleteCalibrationAction} submit="Remove" submitClass="link" className="row-wrap">
                    <input type="hidden" name="id" value={c.id} />
                  </ActionForm>
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
