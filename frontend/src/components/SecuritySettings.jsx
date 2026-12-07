import React, { useState } from 'react';
import { disableTwoFactor, enableTwoFactor, setupTwoFactor } from '../lib/platformApi.js';
import { IconShield } from './Icons.jsx';

export default function SecuritySettings({ user, onUserUpdated }) {
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [backupCodes, setBackupCodes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  async function startSetup() {
    setError('');
    setNote('');
    setBackupCodes([]);
    setBusy(true);
    try {
      const res = await setupTwoFactor();
      setSetup(res);
    } catch (err) {
      setError(err.message || 'Could not start authenticator setup.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnable(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await enableTwoFactor(code.trim());
      setBackupCodes(res.backup_codes || []);
      setSetup(null);
      setCode('');
      setNote('Google Authenticator is on. Save the backup codes somewhere private.');
      if (res.user) onUserUpdated(res.user);
    } catch (err) {
      setError(err.message || 'That code was not accepted.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDisable(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await disableTwoFactor(disableCode.trim());
      setDisableCode('');
      setBackupCodes([]);
      setNote('Authenticator sign-in is turned off.');
      if (res.user) onUserUpdated(res.user);
    } catch (err) {
      setError(err.message || 'Could not turn off authenticator.');
    } finally {
      setBusy(false);
    }
  }

  const qr = typeof setup?.qr_svg === 'string' && setup.qr_svg.trim().startsWith('<svg') ? setup.qr_svg : '';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-ink">Account security</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Google Authenticator</h1>
        <p className="mt-2 text-sm text-muted">
          Sign-in already rejects disposable and malformed email addresses. Add a 6-digit code from Google Authenticator so a stolen password is not enough.
        </p>
      </div>

      <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand-ink">
              <IconShield className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Two-step verification</h2>
              <p className="text-sm text-muted">
                {user.totp_enabled
                  ? 'Enabled for this account. The next password sign-in will ask for a code.'
                  : 'Off. Demo one-click login skips this step so you can still tour the workspace.'}
              </p>
            </div>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${user.totp_enabled ? 'bg-ok text-ok-ink' : 'bg-canvas text-muted'}`}>
            {user.totp_enabled ? 'Protected' : 'Not enabled'}
          </span>
        </div>

        {!user.totp_enabled && !setup && (
          <button
            type="button"
            onClick={startSetup}
            disabled={busy}
            className="mt-5 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-ink hover:bg-brand-dark disabled:opacity-50"
          >
            {busy ? 'Preparing QR…' : 'Set up Google Authenticator'}
          </button>
        )}

        {setup && (
          <form onSubmit={confirmEnable} className="mt-5 grid gap-5 border-t border-line pt-5 md:grid-cols-[auto_1fr]">
            <div
              className="rounded-xl border border-line bg-white p-3"
              dangerouslySetInnerHTML={{ __html: qr }}
            />
            <div className="space-y-3">
              <ol className="list-decimal space-y-1 pl-4 text-sm text-muted">
                <li>Open Google Authenticator on your phone.</li>
                <li>Scan the QR code, or enter the key manually.</li>
                <li>Type the 6-digit code to confirm the device.</li>
              </ol>
              <p className="rounded-lg bg-canvas px-3 py-2 font-mono text-sm tracking-widest text-ink">{setup.secret}</p>
              <label htmlFor="totp-code" className="block text-xs font-semibold text-muted">6-digit code</label>
              <input
                id="totp-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="w-full max-w-xs rounded-lg border border-line px-3 py-2 text-sm tracking-widest"
              />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-ink hover:bg-brand-dark disabled:opacity-50">
                  Confirm and enable
                </button>
                <button type="button" onClick={() => setSetup(null)} className="rounded-lg border border-line px-4 py-2 text-sm font-medium hover:bg-canvas">
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}

        {user.totp_enabled && (
          <form onSubmit={confirmDisable} className="mt-5 space-y-3 border-t border-line pt-5">
            <label htmlFor="disable-code" className="block text-xs font-semibold text-muted">
              Enter a current authenticator or backup code to turn this off
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="disable-code"
                required
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                className="w-full max-w-xs rounded-lg border border-line px-3 py-2 text-sm"
              />
              <button type="submit" disabled={busy} className="rounded-lg border border-bad/30 bg-bad-soft px-4 py-2 text-sm font-semibold text-bad disabled:opacity-50">
                Turn off
              </button>
            </div>
          </form>
        )}

        {backupCodes.length > 0 && (
          <div className="mt-5 rounded-xl border border-ok bg-ok-soft p-4">
            <p className="text-sm font-semibold text-ok-ink">Backup codes — shown once</p>
            <ul className="mt-2 grid gap-1 font-mono text-sm text-ink sm:grid-cols-2">
              {backupCodes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}

        {note && <p className="mt-4 text-sm font-medium text-ok-ink">{note}</p>}
        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-bad/30 bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-white p-5 shadow-card">
        <h2 className="text-base font-semibold">Valid email ID</h2>
        <p className="mt-2 text-sm text-muted">
          New accounts must use a real address such as name@company.com. Temporary inboxes (Mailinator, Guerrilla Mail, YOPmail, and similar) are rejected, and the domain has to look like a deliverable host.
        </p>
        <p className="mt-3 text-sm">
          Signed in as <strong>{user.email}</strong>
        </p>
      </section>
    </div>
  );
}
