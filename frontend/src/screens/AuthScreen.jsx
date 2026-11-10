import { useState } from 'react';
import { ArrowRight, Fingerprint, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [audience, setAudience] = useState('member');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const registering = mode === 'register';
    const path = registering
      ? '/api/auth/register'
      : audience === 'admin' ? '/api/admin/login' : '/api/auth/login';

    try {
      const payload = await apiRequest(path, {
        method: 'POST',
        body: registering ? { email, password, displayName } : { email, password }
      });
      onAuthenticated(payload.accessToken);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-story" aria-label="BalanceVault">
        <div className="brand-lockup"><span className="brand-mark"><Fingerprint size={21} /></span><span>BalanceVault</span></div>
        <div className="story-copy">
          <span className="eyebrow eyebrow-light">ACCOUNT ACCESS</span>
          <h1>Good money starts with a clear picture.</h1>
          <p>One secure place for your account details and onboarding progress.</p>
        </div>
        <div className="story-foot"><ShieldCheck size={17} /><span>Encrypted access · Private by design</span></div>
        <div className="story-index" aria-hidden="true"><span>BV</span><i /></div>
      </section>

      <section className="auth-main">
        <div className="auth-topline"><span>WELCOME BACK</span><span>01 <i /> 03</span></div>
        <div className="auth-card">
          <div className="mobile-brand brand-lockup"><span className="brand-mark"><Fingerprint size={20} /></span><span>BalanceVault</span></div>
          <span className="eyebrow">{mode === 'login' ? 'SECURE SIGN IN' : 'NEW ACCOUNT'}</span>
          <h2>{mode === 'login' ? 'Your account, in view.' : 'Make room for clarity.'}</h2>
          <p className="auth-lede">{mode === 'login' ? 'Sign in to continue to BalanceVault.' : 'Create an account to begin your onboarding.'}</p>

          {mode === 'login' && (
            <div className="segmented" role="group" aria-label="Sign-in type">
              <button type="button" className={audience === 'member' ? 'selected' : ''} onClick={() => setAudience('member')}>Account holder</button>
              <button type="button" className={audience === 'admin' ? 'selected' : ''} onClick={() => setAudience('admin')}>Administrator</button>
            </div>
          )}

          <form onSubmit={submit} className="auth-form">
            {mode === 'register' && (
              <label>Full name<input autoComplete="name" maxLength="120" value={displayName} onChange={(event) => setDisplayName(event.target.value)} required /></label>
            )}
            <label>Email address<input type="email" autoComplete="email" maxLength="320" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label>Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 12 : 1} maxLength="128" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button button-primary auth-submit" type="submit" disabled={busy}>
              <span>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in securely' : 'Create account'}</span>
              {!busy && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="auth-switch">
            {mode === 'login' ? <>New to BalanceVault? <button onClick={() => { setMode('register'); setAudience('member'); setError(''); }}>Create an account</button></> : <>Already registered? <button onClick={() => { setMode('login'); setError(''); }}>Sign in</button></>}
          </div>
          <div className="auth-assurance"><ShieldCheck size={15} /><span>Your password is never stored in this browser.</span></div>
        </div>
        <footer className="auth-footer"><span>BalanceVault account portal</span><span>© 2026 BalanceVault</span></footer>
      </section>
    </main>
  );
}