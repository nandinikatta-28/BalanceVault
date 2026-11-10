import { useEffect, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, BadgeCheck, CircleUserRound, FileCheck2, Fingerprint, LogOut, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

const pageSize = 25;
const sections = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'onboardings', label: 'Onboarding', icon: FileCheck2 },
  { id: 'audit', label: 'Audit log', icon: ShieldCheck }
];

function displayDate(value) {
  return value ? new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(value)) : '—';
}

function Pagination({ page, total, onPageChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <div className="pagination"><span>{total ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} of ${total}` : 'No records'}</span><div><button className="icon-button" disabled={page === 0} onClick={() => onPageChange(page - 1)} aria-label="Previous page"><ArrowLeft size={16} /></button><strong>{page + 1} / {pages}</strong><button className="icon-button" disabled={page + 1 >= pages} onClick={() => onPageChange(page + 1)} aria-label="Next page"><ArrowRight size={16} /></button></div></div>;
}

export default function AdminDashboard({ token, user, onSignOut }) {
  const [section, setSection] = useState('overview');
  const [page, setPage] = useState(0);
  const [data, setData] = useState({ users: [], onboardings: [], auditLogs: [], userTotal: 0, onboardingTotal: 0, auditTotal: 0 });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [reviewId, setReviewId] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const options = { token, signal: controller.signal };
    setLoading(true);
    setError('');

    const requests = section === 'overview'
      ? Promise.all([
          apiRequest('/api/admin/users?limit=1&offset=0', options),
          apiRequest('/api/admin/onboardings?status=SUBMITTED&limit=1&offset=0', options)
        ]).then(([users, onboardings]) => ({ users, onboardings }))
      : section === 'users'
        ? apiRequest(`/api/admin/users?limit=${pageSize}&offset=${page * pageSize}`, options).then((users) => ({ users }))
        : section === 'onboardings'
          ? apiRequest(`/api/admin/onboardings?status=SUBMITTED&limit=${pageSize}&offset=${page * pageSize}`, options).then((onboardings) => ({ onboardings }))
          : apiRequest(`/api/admin/audit-logs?limit=${pageSize}&offset=${page * pageSize}`, options).then((auditLogs) => ({ auditLogs }));

    requests.then((result) => {
      if (controller.signal.aborted) return;
      setData((current) => ({
        ...current,
        ...(result.users ? { users: result.users.users, userTotal: result.users.pagination.total } : {}),
        ...(result.onboardings ? { onboardings: result.onboardings.onboardings, onboardingTotal: result.onboardings.pagination.total } : {}),
        ...(result.auditLogs ? { auditLogs: result.auditLogs.auditLogs, auditTotal: result.auditLogs.pagination.total } : {})
      }));
    }).catch((requestError) => {
      if (!controller.signal.aborted) setError(requestError.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [token, section, page, reload]);

  function changeSection(nextSection) {
    setSection(nextSection);
    setPage(0);
    setNotice('');
  }

  async function setUserStatus(targetUser) {
    setBusyId(targetUser.id);
    setError('');
    setNotice('');
    try {
      const { user: updated } = await apiRequest(`/api/admin/users/${targetUser.id}/status`, {
        token,
        method: 'PATCH',
        body: { isActive: !targetUser.isActive }
      });
      setData((current) => ({ ...current, users: current.users.map((item) => item.id === updated.id ? updated : item) }));
      setNotice(`${updated.displayName} is now ${updated.isActive ? 'active' : 'inactive'}.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId('');
    }
  }

  async function reviewOnboarding(id, decision) {
    if (decision === 'REJECTED' && !reviewNote.trim()) {
      setError('Add a review note before rejecting this submission.');
      return;
    }
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/admin/onboardings/${id}/review`, {
        token,
        method: 'PATCH',
        body: { decision, ...(reviewNote.trim() ? { reviewNote: reviewNote.trim() } : {}) }
      });
      setNotice(`Onboarding ${decision.toLowerCase()}.`);
      setReviewId('');
      setReviewNote('');
      setReload((count) => count + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId('');
    }
  }

  const heading = sections.find((item) => item.id === section)?.label || 'Overview';

  return (
    <div className="app-shell admin-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><span className="brand-mark"><Fingerprint size={19} /></span><span>BalanceVault</span></div>
        <div className="workspace-label">ADMINISTRATION</div>
        <nav className="side-nav" aria-label="Administration navigation">
          {sections.map(({ id, label, icon: Icon }) => <button key={id} className={section === id ? 'active' : ''} onClick={() => changeSection(id)}><Icon size={18} />{label}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-secure"><ShieldCheck size={16} /><span>Administrator access</span><i /></div>
          <button className="profile-row" onClick={onSignOut} title="Sign out"><span className="avatar avatar-admin">{user.displayName?.slice(0, 1).toUpperCase() || 'A'}</span><span className="profile-copy"><strong>{user.displayName}</strong><small>{user.email}</small></span><LogOut size={16} /></button>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar"><div><span className="eyebrow">CONTROL ROOM</span><span className="topbar-title">{heading}</span></div><div className="topbar-actions"><span className="admin-chip"><i /> ADMIN</span><button className="icon-button" onClick={() => setReload((count) => count + 1)} aria-label="Refresh" title="Refresh"><RefreshCw size={17} /></button></div></header>
        <div className="page-content admin-content">
          {error && <div className="notice notice-error" role="alert">{error}{/sign in|authentication required/i.test(error) && <button className="inline-link" onClick={onSignOut}>Sign out</button>}</div>}
          {notice && <div className="notice notice-success" role="status">{notice}</div>}

          {section === 'overview' && <>
            <section className="welcome-row"><div><span className="eyebrow">ADMINISTRATOR</span><h1>Good morning, {user.displayName?.split(' ')[0] || 'there'}.</h1><p>Review account activity and submitted onboarding.</p></div><div className="member-id"><span>ACCESS LEVEL</span><strong><i /> Administrator</strong></div></section>
            <section className="metric-grid admin-metrics"><article className="metric-panel metric-featured"><div className="metric-top"><span>REGISTERED USERS</span><span className="metric-icon"><Users size={18} /></span></div><strong className="metric-value">{loading ? '…' : data.userTotal}</strong><span className="metric-caption">Accounts in the system</span></article><article className="metric-panel"><div className="metric-top"><span>SUBMITTED ONBOARDING</span><span className="metric-icon metric-icon-lime"><FileCheck2 size={18} /></span></div><strong className="metric-value">{loading ? '…' : data.onboardingTotal}</strong><span className="metric-caption">Awaiting administrator review</span></article></section>
            <section className="progress-section admin-shortcuts"><div className="section-heading"><div><span className="eyebrow">WORK QUEUE</span><h2>Needs attention</h2></div><button className="text-action" onClick={() => changeSection('onboardings')}>Open review queue <ArrowRight size={14} /></button></div>{loading ? <div className="loading-line"><span className="loader" />Loading queue</div> : data.onboardingTotal ? <div className="queue-preview"><span className="queue-count">{data.onboardingTotal}</span><div><strong>Submissions ready to review</strong><span>Open the queue to approve or request changes.</span></div><button className="icon-button" onClick={() => changeSection('onboardings')} aria-label="Open onboarding queue"><ArrowRight size={17} /></button></div> : <div className="empty-state"><BadgeCheck size={21} /><span>All caught up. No submissions are waiting.</span></div>}</section>
          </>}

          {section === 'users' && <section className="table-section"><div className="section-heading"><div><span className="eyebrow">ACCOUNT DIRECTORY</span><h2>Users</h2></div><span className="table-total">{data.userTotal} total</span></div>{loading ? <div className="loading-line"><span className="loader" />Loading users</div> : <div className="table-wrap"><table><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>STATUS</th><th>CREATED</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{data.users.map((item) => <tr key={item.id}><td><div className="identity-cell"><span className="avatar avatar-small">{item.displayName?.slice(0, 1).toUpperCase()}</span><div><strong>{item.displayName}</strong><small>{item.email}</small></div></div></td><td><span className={`role-label ${item.role === 'ADMIN' ? 'role-admin' : ''}`}>{item.role}</span></td><td><span className={`status-label ${item.isActive ? 'status-active' : 'status-inactive'}`}><i />{item.isActive ? 'Active' : 'Inactive'}</span></td><td>{displayDate(item.createdAt)}</td><td className="table-action-cell"><button className="table-action" disabled={busyId === item.id || item.id === user.id} onClick={() => setUserStatus(item)}>{busyId === item.id ? 'Saving…' : item.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>)}</tbody></table>{!data.users.length && <div className="empty-state">No users found.</div>}</div>}<Pagination page={page} total={data.userTotal} onPageChange={setPage} /></section>}

          {section === 'onboardings' && <section className="table-section"><div className="section-heading"><div><span className="eyebrow">REVIEW QUEUE</span><h2>Submitted onboarding</h2></div><span className="table-total">{data.onboardingTotal} waiting</span></div>{loading ? <div className="loading-line"><span className="loader" />Loading submissions</div> : <div className="review-list">{data.onboardings.map((item) => <article className="review-card" key={item.id}><div className="review-card-top"><div className="identity-cell"><span className="avatar avatar-small avatar-coral">{item.firstName?.slice(0, 1).toUpperCase()}</span><div><strong>{item.firstName} {item.lastName}</strong><small>{item.user?.email} · Submitted {displayDate(item.submittedAt)}</small></div></div><span className="status-label status-pending"><i />Submitted</span></div>{reviewId === item.id ? <div className="review-controls"><label>Review note <textarea maxLength="500" rows="2" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} placeholder="Required when requesting changes" /></label><div className="button-row"><button className="button button-quiet" disabled={busyId === item.id} onClick={() => { setReviewId(''); setReviewNote(''); }}>Cancel</button><button className="button button-danger" disabled={busyId === item.id} onClick={() => reviewOnboarding(item.id, 'REJECTED')}>Request changes</button><button className="button button-primary" disabled={busyId === item.id} onClick={() => reviewOnboarding(item.id, 'APPROVED')}>{busyId === item.id ? 'Saving…' : 'Approve'}</button></div></div> : <div className="review-card-actions"><button className="button button-quiet" onClick={() => { setReviewId(item.id); setReviewNote(''); }}>Review submission</button></div>}</article>)}{!data.onboardings.length && <div className="empty-state"><BadgeCheck size={21} /><span>No submitted onboarding is waiting for review.</span></div>}</div>}<Pagination page={page} total={data.onboardingTotal} onPageChange={setPage} /></section>}

          {section === 'audit' && <section className="table-section"><div className="section-heading"><div><span className="eyebrow">IMMUTABLE EVENT VIEW</span><h2>Audit log</h2></div><span className="table-total">{data.auditTotal} events</span></div>{loading ? <div className="loading-line"><span className="loader" />Loading audit events</div> : <div className="table-wrap"><table><thead><tr><th>EVENT</th><th>ACTOR</th><th>RESOURCE</th><th>TIME</th></tr></thead><tbody>{data.auditLogs.map((event) => <tr key={event.id}><td><span className="event-name">{event.action}</span></td><td className="mono-cell">{event.actorUserId || 'System'}</td><td>{event.resourceType}{event.resourceId ? <small className="resource-id"> · {event.resourceId}</small> : ''}</td><td>{displayDate(event.createdAt)}</td></tr>)}</tbody></table>{!data.auditLogs.length && <div className="empty-state">No audit events found.</div>}</div>}<Pagination page={page} total={data.auditTotal} onPageChange={setPage} /><p className="read-only-note"><ShieldCheck size={15} />Audit events are read-only in this portal.</p></section>}

          <footer className="page-foot"><span>BalanceVault · Administration</span><span>Changes are recorded in the audit log</span></footer>
        </div>
      </main>
    </div>
  );
}