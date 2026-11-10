import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowRight, BadgeCheck, CircleUserRound, FileCheck2, Fingerprint, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import OnboardingForm from './OnboardingForm.jsx';

const steps = ['Personal details', 'Submit for review', 'Administrator decision'];

export default function MemberDashboard({ token, user, onSignOut }) {
  const [onboarding, setOnboarding] = useState(null);
  const [activePanel, setActivePanel] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest('/api/onboarding/me', { token })
      .then(({ onboarding: current }) => { if (active) setOnboarding(current); })
      .catch((requestError) => {
        if (!active) return;
        if (requestError.status === 404) setOnboarding(null);
        else setError(requestError.message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, reload]);

  function handleSaved(current) {
    setOnboarding(current);
    setNotice('Your details have been saved.');
    setActivePanel('overview');
  }

  async function submitOnboarding() {
    setNotice('');
    setError('');
    try {
      const { onboarding: current } = await apiRequest('/api/onboarding/me/submit', { token, method: 'POST' });
      setOnboarding(current);
      setNotice('Your onboarding has been submitted.');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const status = onboarding?.status || 'NOT STARTED';
  const canEdit = !onboarding || ['DRAFT', 'REJECTED'].includes(onboarding.status);
  const currentStep = onboarding?.status === 'APPROVED' ? 3 : onboarding?.status === 'SUBMITTED' ? 2 : 1;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><span className="brand-mark"><Fingerprint size={19} /></span><span>BalanceVault</span></div>
        <div className="workspace-label">ACCOUNT PORTAL</div>
        <nav className="side-nav" aria-label="Account navigation">
          <button className={activePanel === 'overview' ? 'active' : ''} onClick={() => setActivePanel('overview')}><CircleUserRound size={18} /> Overview</button>
          <button className={activePanel === 'onboarding' ? 'active' : ''} onClick={() => setActivePanel('onboarding')}><FileCheck2 size={18} /> Onboarding</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-secure"><ShieldCheck size={16} /><span>Secure session</span><i /></div>
          <button className="profile-row" onClick={onSignOut} title="Sign out"><span className="avatar">{user.displayName?.slice(0, 1).toUpperCase() || 'U'}</span><span className="profile-copy"><strong>{user.displayName}</strong><small>{user.email}</small></span><LogOut size={16} /></button>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar"><div><span className="eyebrow">PERSONAL ACCOUNT</span><span className="topbar-title">Overview</span></div><div className="topbar-actions"><span className="connection-state"><i /> Connected</span><button className="icon-button" onClick={() => setReload((count) => count + 1)} aria-label="Refresh" title="Refresh"><RefreshCw size={17} /></button></div></header>

        {error && <div className="notice notice-error" role="alert">{error}</div>}
        {notice && <div className="notice notice-success" role="status">{notice}</div>}

        {activePanel === 'onboarding' ? (
          <OnboardingForm token={token} onboarding={onboarding} loading={loading} canEdit={canEdit} onSaved={handleSaved} onError={setError} onBack={() => setActivePanel('overview')} />
        ) : (
          <div className="page-content">
            <section className="welcome-row"><div><span className="eyebrow">ACCOUNT HOLDER</span><h1>Good morning, {user.displayName?.split(' ')[0] || 'there'}.</h1><p>Your account overview and onboarding progress.</p></div><div className="member-id"><span>ACCOUNT STATUS</span><strong><i /> Active</strong></div></section>

            <section className="metric-grid" aria-label="Account summary">
              <article className="metric-panel metric-featured"><div className="metric-top"><span>ONBOARDING</span><span className="metric-icon"><FileCheck2 size={18} /></span></div><strong className="metric-value metric-status">{loading ? '…' : status}</strong><span className="metric-caption">{onboarding?.status === 'REJECTED' ? 'Changes requested by administrator' : onboarding?.status === 'APPROVED' ? 'Review completed' : onboarding?.status === 'SUBMITTED' ? 'Waiting for administrator review' : onboarding ? 'Draft saved, ready when you are' : 'Not started'}</span></article>
              <article className="metric-panel"><div className="metric-top"><span>PROFILE</span><span className="metric-icon metric-icon-lime"><CircleUserRound size={18} /></span></div><strong className="metric-value">{user.displayName}</strong><span className="metric-caption">{user.email}</span></article>
            </section>

            <section className="progress-section">
              <div className="section-heading"><div><span className="eyebrow">ONBOARDING</span><h2>Your progress</h2></div><span className="step-count">STEP {currentStep} OF 3</span></div>
              <div className="steps-track">
                {steps.map((step, index) => {
                  const done = index + 1 < currentStep || onboarding?.status === 'APPROVED';
                  const active = index + 1 === currentStep && onboarding?.status !== 'APPROVED';
                  return <div className={`step-item ${done ? 'done' : ''} ${active ? 'current' : ''}`} key={step}><span className="step-dot">{done ? <BadgeCheck size={16} /> : `0${index + 1}`}</span><span>{step}</span></div>;
                })}
              </div>
              {onboarding?.status === 'REJECTED' && <div className="review-note"><span className="eyebrow">REVIEW NOTE</span><p>{onboarding.reviewNote || 'Please update your details and submit again.'}</p></div>}
              <div className="progress-actions">
                <div className="progress-copy"><strong>{onboarding?.status === 'APPROVED' ? 'You’re all set.' : onboarding?.status === 'SUBMITTED' ? 'Your details are with our team.' : 'A few details are still needed.'}</strong><span>{onboarding?.status === 'APPROVED' ? 'Your onboarding has been approved.' : onboarding?.status === 'SUBMITTED' ? 'You can check back here for the decision.' : 'Complete your onboarding to move forward.'}</span></div>
                {canEdit ? <button className="button button-primary" onClick={() => setActivePanel('onboarding')}>{onboarding ? 'Continue onboarding' : 'Start onboarding'}<ArrowRight size={16} /></button> : onboarding?.status === 'DRAFT' ? <button className="button button-primary" onClick={submitOnboarding}>Submit for review<ArrowDownRight size={16} /></button> : null}
              </div>
              {onboarding?.status === 'DRAFT' && <button className="text-action" onClick={submitOnboarding}>Submit saved details for review <ArrowRight size={14} /></button>}
            </section>

            <footer className="page-foot"><span>BalanceVault · Personal account</span><span>Need help? Contact your administrator.</span></footer>
          </div>
        )}
      </main>
    </div>
  );
}