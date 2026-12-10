import { useCallback, useEffect, useState } from 'react';
import './FraudWorkspace.css';

// Standalone GUVI functional workspace. Embed as a separate view in the existing FRAUD-X React app.
// HTTP Basic is used ONLY for local demo. Use HTTPS + token/session auth before public deployment.
const API = import.meta.env.VITE_FRAUD_API_URL || 'http://localhost:8081';
const formatMoney = (value) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
}).format(Number(value || 0));
const niceRisk = (risk) => String(risk || '').replaceAll('_', ' ');

async function request(credentials, path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (credentials) headers.Authorization = `Basic ${btoa(`${credentials.username}:${credentials.password}`)}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

function Status({ status }) {
  return <span className={`guvi-risk guvi-risk--${String(status || '').replaceAll(' ', '_').toLowerCase()}`}>
    {niceRisk(status || 'UNKNOWN')}
  </span>;
}

export default function FraudWorkspace() {
  const [login, setLogin] = useState({ username: '', password: '' });
  const [credentials, setCredentials] = useState(null);
  const [identity, setIdentity] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({ amount: '4500', location: 'Delhi', channel: 'MOBILE', recipient: 'Account-B' });
  const [result, setResult] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState(null);
  const [model, setModel] = useState(null);
  const [settings, setSettings] = useState(null);
  const [section, setSection] = useState('transactions');

  const refresh = useCallback(async (cred = credentials, role = identity?.role) => {
    if (!cred || !role) return;
    const isAdmin = role === 'ADMIN';
    const fetches = isAdmin
      ? ['/api/admin/transactions', '/api/admin/alerts', '/api/admin/stats', '/api/admin/model', '/api/admin/settings']
      : ['/api/transactions', '/api/alerts'];
    const data = await Promise.all(fetches.map(path => request(cred, path)));
    setTransactions(data[0]);
    setAlerts(data[1]);
    if (isAdmin) { setStats(data[2]); setModel(data[3]); setSettings(data[4]); }
  }, [credentials, identity?.role]);

  useEffect(() => { if (identity && credentials) refresh().catch(e => setError(e.message)); }, [identity, credentials, refresh]);

  async function signIn(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const who = await request(login, '/api/me');
      setCredentials({ ...login }); setIdentity(who); setSection('transactions');
      setLogin({ username: '', password: '' });
      setNotice(`Signed in as ${who.role.toLowerCase()}`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function signOut() {
    setCredentials(null); setIdentity(null); setTransactions([]); setAlerts([]);
    setResult(null); setStats(null); setModel(null); setSettings(null); setNotice('');
  }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const r = await request(credentials, '/api/transactions', {
        method: 'POST', body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      setResult(r);
      await refresh();
      setNotice(`Transaction #${r.id} analyzed and saved to the database`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function saveSettings(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const changed = await request(credentials, '/api/admin/settings', {
        method: 'PUT', body: JSON.stringify({
          highAmount: Number(settings.highAmount),
          reviewProbability: Number(settings.reviewProbability),
          highProbability: Number(settings.highProbability),
          mlEnabled: Boolean(settings.mlEnabled),
        }),
      });
      setSettings(changed); setNotice('Detection settings updated successfully');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function review(alertId, fraudulent) {
    setBusy(true); setError('');
    try {
      await request(credentials, `/api/admin/alerts/${alertId}/review`, {
        method: 'POST', body: JSON.stringify({ fraudulent }),
      });
      await refresh(); setNotice('Review saved as labeled feedback. Retrain to apply it.');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function retrain() {
    setBusy(true); setError('');
    try {
      const updated = await request(credentials, '/api/admin/model/retrain', { method: 'POST' });
      setModel(updated); setNotice('k-NN model rebuilt using stored labeled samples');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (!identity) return <section className="guvi-app">
    <div className="guvi-login">
      <div className="guvi-eyebrow">FRAUD-X / GUVI PROJECT 70</div>
      <h1>Transaction Intelligence</h1>
      <p>Sign in with a locally configured demo account to test the Admin or User workflow.</p>
      <form onSubmit={signIn} className="guvi-form">
        <label>Username<input autoComplete="username" value={login.username} onChange={e => setLogin(v => ({ ...v, username: e.target.value }))} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={login.password} onChange={e => setLogin(v => ({ ...v, password: e.target.value }))} required /></label>
        {error && <p role="alert" className="guvi-error">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'VERIFYING...' : 'ACCESS WORKSPACE'}</button>
      </form>
      <small>Demo transactions only. No actual money is transferred. Credentials remain in this browser session's React memory.</small>
    </div>
  </section>;

  const admin = identity.role === 'ADMIN';
  const sections = admin ? ['transactions', 'alerts', 'analytics', 'settings'] : ['transactions', 'alerts'];
  return <section className="guvi-app">
    <div className="guvi-shell">
      <header className="guvi-header">
        <div><span className="guvi-eyebrow">GUVI 70 / FRAUD-X</span><h1>{admin ? 'Admin Command' : 'User Workspace'}</h1></div>
        <div className="guvi-header-actions"><span>{identity.username} · {identity.role}</span>
          <button className="guvi-secondary" onClick={() => refresh().catch(e => setError(e.message))}>REFRESH</button>
          <button className="guvi-secondary" onClick={signOut}>SIGN OUT</button>
        </div>
      </header>
      <nav className="guvi-nav" aria-label="Workspace sections">
        {sections.map(key => <button key={key} className={section === key ? 'guvi-active' : ''} onClick={() => setSection(key)}>{key.toUpperCase()}</button>)}
      </nav>
      {error && <p role="alert" className="guvi-error">{error}</p>}
      {notice && <p role="status" className="guvi-notice">{notice}</p>}

      {section === 'transactions' && <div className="guvi-columns">
        <article className="guvi-card"><div className="guvi-eyebrow">TRANSACTION MONITORING</div><h2>Assess a transaction</h2>
          <form className="guvi-form" onSubmit={submit}>
            <label>Amount (INR)<input type="number" min="0.01" step="0.01" value={form.amount} onChange={e => setForm(v => ({ ...v, amount: e.target.value }))} required /></label>
            <label>Location<input value={form.location} onChange={e => setForm(v => ({ ...v, location: e.target.value }))} placeholder="Leave blank to trigger review" /></label>
            <label>Recipient account<input value={form.recipient} onChange={e => setForm(v => ({ ...v, recipient: e.target.value }))} required /></label>
            <label>Channel<select value={form.channel} onChange={e => setForm(v => ({ ...v, channel: e.target.value }))}>
              {['MOBILE', 'WEB', 'API', 'ATM'].map(c => <option key={c}>{c}</option>)}
            </select></label>
            <button type="submit" disabled={busy}>ANALYZE & SAVE</button>
          </form>
          {result && <div className="guvi-result"><Status status={result.risk}/><strong>Risk indicator: {result.riskScore}/100</strong><p>{result.reason}</p><small>Detector: {result.model}</small></div>}
        </article>
        <article className="guvi-card"><div className="guvi-eyebrow">DATABASE RECORDS</div><h2>{admin ? 'All transactions' : 'Your transactions'}</h2>
          <div className="guvi-table-scroll"><table><thead><tr><th>ID</th><th>Amount</th><th>Location</th><th>Risk</th></tr></thead>
            <tbody>{transactions.map(t => <tr key={t.ID}><td>#{t.ID}</td><td>{formatMoney(t.AMOUNT)}</td><td>{t.LOCATION || '—'}</td><td><Status status={t.RISK}/></td></tr>)}
              {!transactions.length && <tr><td colSpan="4">No transactions yet.</td></tr>}
            </tbody></table></div>
        </article>
      </div>}
      {section === 'alerts' && <article className="guvi-card"><div className="guvi-eyebrow">FRAUD MONITORING</div><h2>{admin ? 'Review detected cases' : 'Your security alerts'}</h2>
        <div className="guvi-alerts">{alerts.map(a => <div className="guvi-alert" key={a.ID}>
          <div><strong>Alert #{a.ID} · Transaction #{a.TRANSACTION_ID}</strong><p>{a.MESSAGE}</p><small>{a.STATE} {a.RESOLUTION ? `· ${a.RESOLUTION}` : ''}</small></div>
          {admin && a.STATE === 'OPEN' && <div className="guvi-action-row"><button disabled={busy} onClick={() => review(a.ID, true)}>CONFIRM FRAUD</button><button className="guvi-secondary" disabled={busy} onClick={() => review(a.ID, false)}>FALSE POSITIVE</button></div>}
        </div>)}{!alerts.length && <p>No alerts found.</p>}</div>
      </article>}
      {section === 'analytics' && admin && <div className="guvi-columns">
        <article className="guvi-card"><div className="guvi-eyebrow">DETECTION PERFORMANCE</div><h2>Monitoring overview</h2>
          <div className="guvi-stats"><div><strong>{stats?.transactions ?? '—'}</strong><span>Analyzed</span></div><div><strong>{stats?.highRisk ?? '—'}</strong><span>High risk</span></div><div><strong>{stats?.reviews ?? '—'}</strong><span>Review</span></div><div><strong>{stats?.openAlerts ?? '—'}</strong><span>Open alerts</span></div></div>
          <div className="guvi-bar-chart" aria-label="Saved transaction risk distribution">
            {[['HIGH RISK', stats?.highRisk || 0], ['REVIEW', stats?.reviews || 0],
              ['LOW RISK', Math.max(0, Number(stats?.transactions || 0) - Number(stats?.highRisk || 0) - Number(stats?.reviews || 0))]].map(([label, value]) =>
              <div key={label}><span>{label}</span><div className="guvi-bar-track"><i style={{ width: `${stats?.transactions ? Math.round(100 * value / stats.transactions) : 0}%` }} /></div><strong>{value}</strong></div>)
            }
          </div>
          <p>Counts represent saved demo transactions, not a measured production detection accuracy.</p>
        </article>
        <article className="guvi-card"><div className="guvi-eyebrow">ALGORITHM MANAGEMENT</div><h2>Model status</h2>
          <p><strong>{model?.algorithm || 'Not loaded'}</strong> · {model?.version || '—'}</p>
          <p>{model?.trainingSamples ?? 0} labeled examples ({model?.fraudSamples ?? 0} fraud examples)</p>
          <p className="guvi-note">Training initially uses synthetic demo fixtures; reviewed cases can be added as new labeled examples.</p>
          <button onClick={retrain} disabled={busy}>RETRAIN USING FEEDBACK</button>
        </article>
      </div>}
      {section === 'settings' && admin && settings && <article className="guvi-card guvi-settings"><div className="guvi-eyebrow">SYSTEM CONFIGURATION</div><h2>Detection thresholds</h2>
        <form className="guvi-form" onSubmit={saveSettings}>
          <label>High-value transaction threshold (₹)<input type="number" min="1" value={settings.highAmount} onChange={e => setSettings(v => ({ ...v, highAmount: e.target.value }))} required /></label>
          <label>Review probability (0–1)<input type="number" min="0" max="1" step="0.01" value={settings.reviewProbability} onChange={e => setSettings(v => ({ ...v, reviewProbability: e.target.value }))} required /></label>
          <label>High-risk probability (0–1)<input type="number" min="0" max="1" step="0.01" value={settings.highProbability} onChange={e => setSettings(v => ({ ...v, highProbability: e.target.value }))} required /></label>
          <label className="guvi-checkbox"><input type="checkbox" checked={settings.mlEnabled} onChange={e => setSettings(v => ({ ...v, mlEnabled: e.target.checked }))}/> Enable k-NN detection</label>
          <button type="submit" disabled={busy}>SAVE CONFIGURATION</button>
        </form>
      </article>}
      <p className="guvi-disclaimer">EDUCATIONAL PROTOTYPE · FICTIONAL TRANSACTIONS · NOT A BANKING SYSTEM</p>
    </div>
  </section>;
}
