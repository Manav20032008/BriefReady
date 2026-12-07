import React, { useEffect, useState } from 'react';
import { demoLogin, fetchDemoUsers, loginUser, registerUser, verifyTwoFactorLogin } from '../lib/platformApi.js';
import { LANG_NAME, LANGUAGE_OPTIONS, validateEmailFormat } from '../lib/platformHelpers.js';
import { IconGlobe, IconSparkles } from './Icons.jsx';

export default function AuthGate({ onAuthenticated, onOpenQuickPaste }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('freelancer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [company, setCompany] = useState('');
  const [preferredLang, setPreferredLang] = useState('en');
  const [demoUsers, setDemoUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [otpCode, setOtpCode] = useState('');

  useEffect(() => {
    fetchDemoUsers()
      .then((res) => setDemoUsers(res.users || []))
      .catch(() => setDemoUsers([]));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const emailCheck = validateEmailFormat(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error);
      return;
    }
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await registerUser({ name, email: emailCheck.email, password, role, preferred_lang: preferredLang, company });
        onAuthenticated(res.token, res.user);
        return;
      }
      const res = await loginUser(emailCheck.email, password);
      if (res.requires_2fa) {
        setChallengeToken(res.challenge_token);
        setMode('2fa');
        setOtpCode('');
        return;
      }
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleOtp(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await verifyTwoFactorLogin(challengeToken, otpCode.trim());
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err.message || 'That authenticator code was not accepted.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemo(userEmail) {
    setError('');
    setLoading(true);
    try {
      const res = await demoLogin(userEmail);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err.message || 'Could not sign in to demo account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-base font-bold text-ink shadow-sm">
              B
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-tight">BriefReady</h1>
              <p className="text-xs text-muted">From Unclear Requirements to Successful Deliverables</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenQuickPaste}
            className="inline-flex items-center gap-2 rounded-md border border-line bg-white px-3.5 py-2 text-sm font-medium hover:bg-canvas"
          >
            <IconSparkles className="h-4 w-4 text-brand-ink" />
            Quick Paste Analyzer (No Sign-Up)
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        <section className="space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink">
              <IconSparkles className="h-3.5 w-3.5" />
              AI-Powered Freelancer–Client Collaboration
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              Understand, Collaborate, and Deliver — without scope creep.
            </h2>
            <p className="mt-3 max-w-2xl text-base text-muted">
              BriefReady turns vague client paragraphs into verified 8-section project briefs, structured milestones,
              task-calculated progress, live responsive previews, and seamless multilingual messaging.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-white p-4 shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-ink">1. Understand</p>
              <p className="mt-1 text-sm font-semibold">AI Requirement Analyzer</p>
              <p className="mt-1 text-xs text-muted">Classifies Confirmed, Unclear & Missing items with verbatim quotes and auto-generates briefs.</p>
            </div>
            <div className="rounded-xl border border-line bg-white p-4 shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-ok-ink">2. Collaborate</p>
              <p className="mt-1 text-sm font-semibold">Multilingual & Milestones</p>
              <p className="mt-1 text-xs text-muted">English ↔ Hindi/Spanish/French chat preserving originals, plus task-weighted progress tracking.</p>
            </div>
            <div className="rounded-xl border border-line bg-white p-4 shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-ink">3. Deliver</p>
              <p className="mt-1 text-sm font-semibold">Live Preview & Scope Guard</p>
              <p className="mt-1 text-xs text-muted">Desktop/Mobile previews with section feedback, change-impact detector, and brief versioning.</p>
            </div>
          </div>

          <div className="rounded-xl border border-brand bg-white p-5 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Instant Interactive Demo Accounts</h3>
                <p className="text-xs text-muted">Jump straight in as a Freelancer or Client to test the complete workflow.</p>
              </div>
              <span className="rounded-full bg-ok px-2.5 py-0.5 text-xs font-semibold text-ok-ink">1-Click Switch</span>
            </div>

            {demoUsers.length === 0 ? (
              <p className="mt-3 text-xs text-muted">
                Start the FastAPI backend on port 8000 to load live workspace accounts, or use Quick Paste Analyzer above.
              </p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {demoUsers.slice(0, 2).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemo(u.email)}
                    className="flex items-start justify-between gap-3 rounded-lg border border-line bg-canvas p-3.5 text-left transition hover:border-brand hover:bg-brand-soft/60 disabled:opacity-50"
                  >
                    <div>
                      <span className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${u.role === 'freelancer' ? 'bg-brand text-ink' : 'bg-ok text-ok-ink'}`}>
                        {u.role}
                      </span>
                      <p className="mt-1.5 text-sm font-semibold">{u.name}</p>
                      <p className="text-xs text-muted">{u.company || u.email}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-xs text-brand-ink">
                        <IconGlobe className="h-3 w-3" />
                        Prefers {LANG_NAME[u.preferred_lang] || u.preferred_lang}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-brand-ink">Enter →</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-line bg-white p-6 shadow-card">
          {mode === '2fa' ? (
            <form onSubmit={handleOtp} className="space-y-4">
              <h2 className="text-lg font-semibold">Google Authenticator</h2>
              <p className="text-sm text-muted">
                Enter the 6-digit code from your authenticator app, or one of your backup codes.
              </p>
              <input
                required
                autoFocus
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-md border border-line px-3 py-2 text-sm tracking-widest"
              />
              {error && (
                <div role="alert" className="rounded-md border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{error}</div>
              )}
              <button type="submit" disabled={loading} className="w-full rounded-md bg-brand px-4 py-2.5 text-sm font-semibold text-ink hover:bg-brand-dark disabled:opacity-50">
                {loading ? 'Checking…' : 'Verify and sign in'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setChallengeToken(''); setError(''); }}
                className="w-full text-sm font-medium text-brand-ink hover:underline"
              >
                Back to password
              </button>
            </form>
          ) : (
          <>
          <div className="flex rounded-lg border border-line bg-canvas p-1">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 rounded-md py-2 text-sm font-medium ${mode === 'login' ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`flex-1 rounded-md py-2 text-sm font-medium ${mode === 'register' ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-muted">I am signing up as a</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {[
                      { id: 'freelancer', label: 'Freelancer', hint: 'Manage briefs & builds' },
                      { id: 'client', label: 'Client', hint: 'Submit & approve work' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRole(opt.id)}
                        className={`rounded-lg border p-2.5 text-left ${role === opt.id ? 'border-brand bg-brand-soft/60' : 'border-line bg-white hover:bg-canvas'}`}
                      >
                        <p className="text-sm font-semibold">{opt.label}</p>
                        <p className="text-[11px] text-muted">{opt.hint}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-medium text-muted">Full name</label>
                    <input
                      id="reg-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Verma"
                      className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-lang" className="block text-xs font-medium text-muted">Preferred language</label>
                    <select
                      id="reg-lang"
                      value={preferredLang}
                      onChange={(e) => setPreferredLang(e.target.value)}
                      className="mt-1 w-full rounded-md border border-line bg-white px-3 py-2 text-sm"
                    >
                      {LANGUAGE_OPTIONS.map((l) => (
                        <option key={l.code} value={l.code}>{l.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-company" className="block text-xs font-medium text-muted">Studio / Company (optional)</label>
                  <input
                    id="reg-company"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Acme Studio"
                    className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-muted">Valid email ID</label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
              />
              {mode === 'register' && (
                <p className="mt-1 text-[11px] text-muted">Temporary inboxes are blocked. Use an address you can actually receive mail at.</p>
              )}
            </div>

            <div>
              <label htmlFor="auth-pw" className="block text-xs font-medium text-muted">Password</label>
              <input
                id="auth-pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1 w-full rounded-md border border-line px-3 py-2 text-sm"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-md border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-md bg-brand px-4 py-2.5 text-sm font-semibold text-ink hover:bg-brand-dark disabled:opacity-50"
            >
              {loading ? 'Please wait...' : mode === 'register' ? 'Create Account' : 'Sign In'}
            </button>
            </form>
          </>
          )}
        </section>
      </main>
    </div>
  );
}
