import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Save } from 'lucide-react';
import { apiRequest } from '../lib/api.js';

const fields = [
  ['firstName', 'First name', 'text', 80],
  ['lastName', 'Last name', 'text', 80],
  ['phone', 'Phone number', 'tel', 32],
  ['dateOfBirth', 'Date of birth', 'date', 10],
  ['addressLine1', 'Address line 1', 'text', 160],
  ['addressLine2', 'Address line 2', 'text', 160],
  ['city', 'City', 'text', 100],
  ['region', 'State / region', 'text', 100],
  ['postalCode', 'Postal code', 'text', 20],
  ['countryCode', 'Country code', 'text', 2]
];

function dateValue(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  return new Date(value).toISOString().slice(0, 10);
}

export default function OnboardingForm({ token, onboarding, loading, canEdit, onSaved, onError, onBack }) {
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!onboarding) return;
    setValues({ ...onboarding, dateOfBirth: dateValue(onboarding.dateOfBirth) });
  }, [onboarding]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    onError('');
    const body = Object.fromEntries(fields.map(([name]) => [name, values[name] || '']));
    if (!body.addressLine2) delete body.addressLine2;
    body.countryCode = body.countryCode.toUpperCase();

    try {
      const { onboarding: saved } = await apiRequest('/api/onboarding/me', { token, method: 'PUT', body });
      onSaved(saved);
    } catch (error) {
      onError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-content form-page">
      <button className="back-link" onClick={onBack}><ArrowLeft size={15} /> Back</button>
      <div className="form-title"><span className="eyebrow">ACCOUNT ONBOARDING</span><h1>{canEdit ? 'Your details' : 'Onboarding submitted'}</h1><p>{canEdit ? 'Enter the account-holder information requested below.' : 'This record is read-only while it is under review or complete.'}</p></div>
      {loading ? <div className="loading-line"><span className="loader" />Loading onboarding</div> : (
        <form className="data-form" onSubmit={save}>
          <div className="form-section-title"><span>01</span><div><strong>Personal information</strong><small>Use the details associated with this account holder.</small></div></div>
          <div className="form-grid">
            {fields.map(([name, label, type, maxLength]) => (
              <label className={name.startsWith('address') ? 'field-wide' : ''} key={name}>{label}{name === 'addressLine2' && <span className="optional">OPTIONAL</span>}
                <input
                  type={type}
                  maxLength={maxLength}
                  value={name === 'dateOfBirth' ? dateValue(values[name]) : values[name] || ''}
                  onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
                  required={name !== 'addressLine2'}
                  disabled={!canEdit || busy}
                  autoComplete={name === 'firstName' ? 'given-name' : name === 'lastName' ? 'family-name' : name === 'phone' ? 'tel' : undefined}
                />
              </label>
            ))}
          </div>
          {canEdit && <div className="form-actions"><span>Changes are private to your account.</span><button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}{!busy && <Save size={16} />}</button></div>}
          {!canEdit && <div className="readonly-state">Status: <strong>{onboarding?.status}</strong>{onboarding?.reviewNote && <p>{onboarding.reviewNote}</p>}</div>}
        </form>
      )}
      <footer className="page-foot"><span>BalanceVault · Personal account</span><span>Information is submitted securely</span></footer>
    </div>
  );
}