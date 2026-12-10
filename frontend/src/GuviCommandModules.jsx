import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { guviRequest, useGuviSession } from './GuviSession.jsx';

const TITLES = {
  analysis: ['TRANSACTION MONITORING', 'Analyze & save transactions', 'Assess a fictional financial transaction with the configured rules and k-NN model.'],
  overview: ['DETECTION MONITORING', 'Threat overview', 'Review persisted risk classifications and alerts, not simulated activity.'],
  monitor: ['LIVE MONITOR', 'Recent activity', 'Refresh saved transactions automatically every 15 seconds while this screen is open.'],
  transactions: ['TRANSACTION EXPLORER', 'Transaction explorer', 'Search and export the records available to your account.'],
  investigations: ['FRAUD ALERTS', 'Investigation centre', 'Inspect suspicious transactions. Administrators can review cases and provide labeled feedback.'],
  network: ['RECIPIENT INTELLIGENCE', 'Recipient relationships', 'See recipients and aggregate risk across the transactions available to your account.'],
  model: ['ALGORITHM MANAGEMENT', 'Model intelligence lab', 'Inspect the k-nearest-neighbors baseline and retrain it using stored labeled feedback.'],
  reports: ['DETECTION REPORTS', 'Reports & intelligence', 'Visualize detection counts and export saved records for review.'],
  settings: ['SYSTEM CONFIGURATION', 'Preferences & detection settings', 'Manage local display preferences and, for administrators, persistent detection thresholds.'],
};
const money = n => new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:2 }).format(Number(n || 0));
const val = (row, key) => row?.[key] ?? row?.[key.toUpperCase()] ?? row?.[key.toLowerCase()];
const riskOf = row => String(val(row, 'risk') ?? 'UNKNOWN').replaceAll('_', ' ').toUpperCase();
const date = value => value == null ? '—' : new Date(value).toLocaleString('en-IN', { dateStyle:'medium', timeStyle:'short' });
const counts = rows => ({ transactions: rows.length, highRisk: rows.filter(r => riskOf(r)==='HIGH RISK').length, reviews: rows.filter(r => riskOf(r)==='REVIEW').length });
function Badge({ risk }) { return <span className={`fxg-risk fxg-risk-${String(risk).toLowerCase().replaceAll(' ','-').replaceAll('_','-')}`}>{risk}</span>; }
function Card({ kicker, title, action, children }) { return <section className="glass-card fxg-card"><div className="fxg-card-head"><div><div className="fxg-kicker">{kicker}</div><h2>{title}</h2></div>{action}</div>{children}</section>; }
function Action({ children, secondary=false, ...props }) { return <button type="button" className={`fxg-button ${secondary?'fxg-secondary':''}`} {...props}>{children}</button>; }
function Empty({ children }) { return <div className="fxg-empty">{children}</div>; }
function exportCsv(rows, filename) {
  if (!rows.length) return;
  const columns = [...new Set(rows.flatMap(Object.keys))];
  const quote = value => { let text = String(value ?? ''); if (/^[=+\-@\t\r]/.test(text)) text = "'"+text; return `"${text.replaceAll('"','""')}"`; };
  const csv = [columns.map(quote).join(','), ...rows.map(row=>columns.map(key=>quote(row[key])).join(','))].join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a'); link.href=url; link.download=filename; document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Login() {
  const { signIn, authBusy, authError } = useGuviSession();
  // Intentionally public classroom-only USER credentials; never add an admin or database password here.
  const DEMO_USER_PASSWORD = 'rajat270369';
  const [username,setUsername]=useState(''); const [password,setPassword]=useState('');
  const showDemo = !username.trim() || username.trim().toLowerCase() === 'user';
  function changeUsername(value) {
    setUsername(value);
    if (value.trim().toLowerCase() !== 'user' && password === DEMO_USER_PASSWORD) setPassword('');
  }
  async function submit(e) { e.preventDefault(); const secret=password; setPassword(''); await signIn(username,secret); }
  return <Card kicker="AUTHENTICATED ACCESS" title="Access command centre">
    <p className="fxg-muted">Sign in to your FRAUD-X account. Your role determines which operations are available. This educational prototype only handles fictional transactions.</p>
    <form className="fxg-form" onSubmit={submit}>
      <label>Username<input value={username} onChange={e=>changeUsername(e.target.value)} autoComplete="username" required placeholder="user or admin"/></label>
      <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required placeholder={showDemo ? DEMO_USER_PASSWORD : 'Enter your account password'}/></label>
      {showDemo&&<div className="fxg-detail"><p className="fxg-muted">Public demo access · Username: <strong>user</strong> · Password: <strong>{DEMO_USER_PASSWORD}</strong></p><Action secondary disabled={authBusy} onClick={()=>{setUsername('user');setPassword(DEMO_USER_PASSWORD);}}>USE DEMO LOGIN</Action></div>}
      {authError&&<div role="alert" className="fxg-error">{authError}</div>}
      <Action type="submit" disabled={authBusy}>{authBusy?'VERIFYING…':'SIGN IN ↗'}</Action>
    </form>
    <p className="fxg-foot">Public demo transactions are fictional and shared. Admin access requires a separate private password.</p>
  </Card>;
}
function TransactionsTable({ rows, admin=false }) {
  const [selected,setSelected]=useState(null);
  const detail=rows.find(r=>String(val(r,'id'))===selected);
  return <>{!rows.length?<Empty>No matching transactions. Submit a fictional transaction to populate the database.</Empty>:<div className="fxg-table-wrap"><table className="fxg-table"><thead><tr><th>ID</th>{admin&&<th>User</th>}<th>Amount</th><th>Recipient / channel</th><th>Risk</th></tr></thead><tbody>{rows.map(r=><tr key={val(r,'id')}><td><button type="button" className="fxg-link" onClick={()=>setSelected(String(val(r,'id')))}>#{val(r,'id')}</button></td>{admin&&<td>{val(r,'username')??'—'}</td>}<td>{money(val(r,'amount'))}</td><td>{val(r,'recipient')}<small>{val(r,'channel')} · {val(r,'location')||'No location'}</small></td><td><Badge risk={riskOf(r)}/></td></tr>)}</tbody></table></div>}{detail&&<div className="fxg-detail"><div className="fxg-row"><strong>Transaction #{val(detail,'id')}</strong><Action secondary onClick={()=>setSelected(null)}>CLOSE</Action></div><p>{val(detail,'explanation')||'No explanation recorded.'}</p><p className="fxg-muted">Risk indicator: {Math.round(Number(val(detail,'probability')||0)*100)}/100 · Detector: {val(detail,'model_version')||'—'} · {date(val(detail,'created_at'))}</p></div>}</>;
}
function RiskChart({ stats }) {
  const total=Number(stats.transactions)||0; const high=Number(stats.highRisk)||0; const review=Number(stats.reviews)||0;
  const values=[['HIGH RISK',high,'high'],['REVIEW',review,'review'],['LOW RISK',Math.max(0,total-high-review),'low']];
  return <div className="fxg-chart" aria-label="Risk classification distribution">{values.map(([label,n,kind])=><div key={label} className="fxg-chart-row"><span>{label}</span><div className="fxg-track"><div className={`fxg-fill fxg-fill-${kind}`} style={{width:`${total?100*n/total:0}%`}}/></div><strong>{n}</strong></div>)}</div>;
}
function Summary({ stats, admin, recent=false }) { return <><div className="fxg-metrics">{[['ANALYZED',stats.transactions],['HIGH RISK',stats.highRisk],['REVIEW',stats.reviews],['OPEN ALERTS',stats.openAlerts]].map(([label,n])=><div key={label}><span>{label}</span><strong>{n??'—'}</strong></div>)}</div><Card kicker="RISK DISTRIBUTION" title="Detection results"><RiskChart stats={stats}/><p className="fxg-foot">{admin?'All saved transactions (database totals).':'Counts from your loaded transaction and alert records.'} {recent?'Recent table is limited by the API.':''} These are classifications, not measured model accuracy.</p></Card></>; }
function Analysis({ call, refresh, pending, identity }) {
  const [form,setForm]=useState({amount:'4500',recipient:'Account-B',location:'Delhi',channel:'MOBILE'}); const [result,setResult]=useState(null);
  const field=(key,value)=>setForm(v=>({...v,[key]:value}));
  async function submit(e){e.preventDefault();setResult(null);const amount=Number(form.amount);if(!Number.isFinite(amount)||amount<=0)return;await call(async request=>{const data=await request('/api/transactions',{method:'POST',body:JSON.stringify({...form,amount})});setResult(data);await refresh();return `Transaction #${data.id} saved to PostgreSQL.`;});}
  return <Card kicker="TRANSACTION PARAMETERS" title="New assessment"><form className="fxg-form" onSubmit={submit}><label>Amount (INR)<input type="number" min="0.01" max="999999999999.99" step="0.01" required value={form.amount} onChange={e=>field('amount',e.target.value)}/></label><div className="fxg-form-grid"><label>Sender account<input value={identity.username} readOnly title="Authenticated account"/></label><label>Recipient account<input required maxLength={80} value={form.recipient} onChange={e=>field('recipient',e.target.value)}/></label></div><div className="fxg-form-grid"><label>Location (optional)<input maxLength={100} value={form.location} onChange={e=>field('location',e.target.value)} placeholder="City or region"/></label><label>Channel<select value={form.channel} onChange={e=>field('channel',e.target.value)}>{['MOBILE','WEB','API','ATM'].map(c=><option key={c}>{c}</option>)}</select></label></div><Action type="submit" disabled={pending}>{pending?'ASSESSING…':'ANALYSE & SAVE ↗'}</Action></form>{result&&<div className="fxg-detail" role="status"><div className="fxg-row"><Badge risk={result.risk}/><strong>#{result.id} · SAVED</strong></div><h3>{result.riskScore}/100 risk indicator</h3><p>{result.reason}</p><p className="fxg-foot">Detector: {result.model}. A risk indicator is not a calibrated probability of fraud.</p></div>}<p className="fxg-foot">Fictional transactions only. No money is transferred or actually blocked by this prototype.</p></Card>;
}
function Explorer({ rows,admin, initialFilter }) {
  const [search,setSearch]=useState('');const [filter,setFilter]=useState(['HIGH RISK','REVIEW','LOW RISK'].includes(initialFilter)?initialFilter:'ALL');
  const filtered=rows.filter(r=>(filter==='ALL'||riskOf(r)===filter)&&Object.values(r).some(v=>String(v??'').toLowerCase().includes(search.toLowerCase())));
  return <Card kicker="PERSISTENT RECORDS" title="Search transactions" action={<Action secondary disabled={!filtered.length} onClick={()=>exportCsv(filtered,'fraudx-transactions.csv')}>EXPORT CSV</Action>}><div className="fxg-form-grid fxg-filter"><input aria-label="Search transactions" placeholder="Search ID, recipient, location…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Filter by risk" value={filter} onChange={e=>setFilter(e.target.value)}>{['ALL','HIGH RISK','REVIEW','LOW RISK'].map(r=><option key={r}>{r}</option>)}</select></div><TransactionsTable rows={filtered} admin={admin}/><p className="fxg-foot">Showing {filtered.length} of {rows.length} loaded records. Latest {admin?200:100} maximum.</p></Card>;
}
function Alerts({ alerts,admin,call,refresh,pending }) {
  const [filter,setFilter]=useState('ALL'); const filtered=alerts.filter(a=>filter==='ALL'||val(a,'state')===filter);
  const review=(id,fraudulent)=>call(async request=>{await request(`/api/admin/alerts/${id}/review`,{method:'POST',body:JSON.stringify({fraudulent})});await refresh();return 'Case reviewed. Labeled feedback saved; retrain from Model Intelligence Lab to apply it.';});
  return <Card kicker="FRAUD CASES" title={admin?'Review detected cases':'Your transaction alerts'} action={<select className="fxg-select" aria-label="Filter alerts" value={filter} onChange={e=>setFilter(e.target.value)}>{['ALL','OPEN','REVIEWED'].map(s=><option key={s}>{s}</option>)}</select>}>
    {!filtered.length?<Empty>No matching alerts.</Empty>:<div className="fxg-alerts">{filtered.map(a=><article key={val(a,'id')}><div className="fxg-row"><strong>Alert #{val(a,'id')} · TX #{val(a,'transaction_id')}</strong><Badge risk={riskOf(a)}/></div><p>{val(a,'message')}</p><p className="fxg-muted">{money(val(a,'amount'))} · {val(a,'state')}{val(a,'resolution')?` · ${String(val(a,'resolution')).replaceAll('_',' ')}`:''}{admin&&val(a,'username')?` · ${val(a,'username')}`:''}</p>{admin&&val(a,'state')==='OPEN'&&<div className="fxg-actions"><Action disabled={pending} onClick={()=>review(val(a,'id'),true)}>CONFIRM FRAUD</Action><Action secondary disabled={pending} onClick={()=>review(val(a,'id'),false)}>FALSE POSITIVE</Action></div>}</article>)}</div>}
  </Card>;
}
function Network({ rows }) {
  const groups=useMemo(()=>{const map=new Map();rows.forEach(r=>{const key=String(val(r,'recipient')||'Unknown');const entry=map.get(key)||{recipient:key,count:0,amount:0,flagged:0};entry.count++;entry.amount+=Number(val(r,'amount')||0);entry.flagged+=riskOf(r)==='LOW RISK'?0:1;map.set(key,entry);});return [...map.values()].sort((a,b)=>b.flagged-a.flagged||b.amount-a.amount);},[rows]);
  return <Card kicker="DATABASE-DERIVED RELATIONSHIPS" title="Recipient activity" action={<Action secondary disabled={!groups.length} onClick={()=>exportCsv(groups,'fraudx-recipients.csv')}>EXPORT CSV</Action>}>{!groups.length?<Empty>No recipients recorded yet.</Empty>:<div className="fxg-network">{groups.map(g=><div key={g.recipient}><span className="fxg-node">↗</span><div><strong>{g.recipient}</strong><small>{g.count} transactions · {money(g.amount)}</small></div><span>{g.flagged} flagged</span></div>)}</div>}<p className="fxg-foot">Recipient groups use loaded transaction records. Device/IP tracking and full graph anomaly detection are not implemented.</p></Card>;
}
function Model({ model,call,refresh,pending }) {return <Card kicker="K-NN BASELINE" title="Model management">{!model?<Empty>Model status not loaded.</Empty>:<><div className="fxg-metrics"><div><span>VERSION</span><strong className="fxg-model-value">{model.version}</strong></div><div><span>LABELED SAMPLES</span><strong>{model.trainingSamples}</strong></div><div><span>FRAUD SAMPLES</span><strong>{model.fraudSamples}</strong></div><div><span>STATUS</span><strong className="fxg-model-value">{model.trained?'TRAINED':'RULES ONLY'}</strong></div></div><p>{model.algorithm} · amount, location and channel features.</p><Action disabled={pending} onClick={()=>call(async request=>{const updated=await request('/api/admin/model/retrain',{method:'POST'});await refresh();return `Model ${updated.version} rebuilt from ${updated.trainingSamples} labeled samples.`;})}>{pending?'WORKING…':'RETRAIN FROM STORED FEEDBACK ↗'}</Action><p className="fxg-foot">Training starts with synthetic classroom fixtures. Reviewed cases supply additional labels. No real-world fraud accuracy or production readiness is claimed.</p></>}</Card>;}
function Settings({ settings,admin,call,refresh,pending,preferences,setPreferences }) {
  const [draft,setDraft]=useState(null); useEffect(()=>{setDraft(settings?{...settings}:null);},[settings]);
  const [validation,setValidation]=useState('');const field=(k,v)=>setDraft(old=>({...old,[k]:v}));
  function save(e){e.preventDefault();setValidation('');const next={highAmount:Number(draft.highAmount),reviewProbability:Number(draft.reviewProbability),highProbability:Number(draft.highProbability),mlEnabled:Boolean(draft.mlEnabled)};if(!Number.isFinite(next.highAmount)||next.highAmount<1||!(next.reviewProbability>=0&&next.reviewProbability<next.highProbability&&next.highProbability<=1)){setValidation('Enter a positive amount and thresholds satisfying 0 ≤ review < high ≤ 1.');return;}call(async request=>{await request('/api/admin/settings',{method:'PUT',body:JSON.stringify(next)});await refresh();return 'Detection configuration saved to PostgreSQL.';});}
  return <>{admin&&<Card kicker="PERSISTENT CONFIGURATION" title="Detection settings">{draft?<form className="fxg-form" onSubmit={save}><label>High-value threshold (INR)<input required type="number" min="1" step="0.01" value={draft.highAmount} onChange={e=>field('highAmount',e.target.value)}/></label><div className="fxg-form-grid"><label>Review threshold (0–1)<input required type="number" min="0" max="1" step="0.01" value={draft.reviewProbability} onChange={e=>field('reviewProbability',e.target.value)}/></label><label>High-risk threshold (0–1)<input required type="number" min="0" max="1" step="0.01" value={draft.highProbability} onChange={e=>field('highProbability',e.target.value)}/></label></div><label className="fxg-check"><input type="checkbox" checked={Boolean(draft.mlEnabled)} onChange={e=>field('mlEnabled',e.target.checked)}/>Enable k-NN detector</label>{validation&&<div className="fxg-error" role="alert">{validation}</div>}<Action type="submit" disabled={pending}>SAVE CONFIGURATION ↗</Action></form>:<Empty>Settings not loaded.</Empty>}</Card>}
  <Card kicker="LOCAL INTERFACE" title="Display preferences">{[['reducedMotion','Reduced motion'],['compactTables','Compact tables']].map(([key,label])=><label className="fxg-preference" key={key}><span>{label}</span><input type="checkbox" checked={Boolean(preferences?.[key])} onChange={e=>setPreferences?.(v=>({...v,[key]:e.target.checked}))}/></label>)}{!admin&&<p className="fxg-foot">Detection configuration requires an Admin account.</p>}</Card></>;
}

function ConnectedModule({ module, initialFilter, preferences, setPreferences, onNavigate, session }) {
  const { signOut }=useGuviSession();const admin=session.identity.role==='ADMIN';const credentials=session.credentials;
  const [data,setData]=useState({rows:[],alerts:[],stats:null,model:null,settings:null});const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [notice,setNotice]=useState('');const [pending,setPending]=useState(false);
  const active=useRef(true);const refreshVersion=useRef(0);const busy=useRef(false);
  useEffect(()=>{active.current=true;return()=>{active.current=false;refreshVersion.current++;};},[]);
  const request=useCallback((path,options)=>guviRequest(credentials,path,options),[credentials]);
  const refresh=useCallback(async()=>{
    const version=++refreshVersion.current;
    const paths=admin?['/api/admin/transactions','/api/admin/alerts','/api/admin/stats','/api/admin/model','/api/admin/settings']:['/api/transactions','/api/alerts'];
    try{const result=await Promise.all(paths.map(path=>request(path)));if(active.current&&version===refreshVersion.current){setData({rows:result[0],alerts:result[1],stats:result[2]??null,model:result[3]??null,settings:result[4]??null});setError('');}}
    catch(e){if(active.current&&version===refreshVersion.current)setError(e.message);}
    finally{if(active.current&&version===refreshVersion.current)setLoading(false);}
  },[admin,request]);
  useEffect(()=>{refresh();},[refresh]);
  useEffect(()=>{if(module.id!=='monitor')return;const timer=setInterval(()=>{if(!busy.current&&document.visibilityState!=='hidden')refresh();},15000);return()=>clearInterval(timer);},[module.id,refresh]);
  async function call(work){if(busy.current)return;busy.current=true;setPending(true);setError('');setNotice('');try{const message=await work(request);if(active.current)setNotice(message||'Operation completed.');}catch(e){if(active.current)setError(e.message);}finally{busy.current=false;if(active.current)setPending(false);}}
  const stats=data.stats??{...counts(data.rows),openAlerts:data.alerts.filter(a=>val(a,'state')==='OPEN').length};
  const shared={admin,call,refresh,pending};
  let view;
  switch(module.id){
    case 'analysis':view=<><Analysis {...shared} identity={session.identity}/><Card kicker="RECENT DATABASE RECORDS" title="Recent assessments" action={<Action secondary onClick={()=>onNavigate?.('transactions')}>VIEW ALL</Action>}><TransactionsTable rows={data.rows.slice(0,5)} admin={admin}/></Card></>;break;
    case 'overview':view=<><Summary stats={stats} admin={admin}/><Card kicker="RECENT ACTIVITY" title="Latest transactions" action={<Action secondary onClick={()=>onNavigate?.('investigations')}>VIEW ALERTS</Action>}><TransactionsTable rows={data.rows.slice(0,5)} admin={admin}/></Card></>;break;
    case 'monitor':view=<><Summary stats={stats} admin={admin} recent/><Card kicker="POLLING EVERY 15 SECONDS" title="Latest saved transactions"><TransactionsTable rows={data.rows.slice(0,30)} admin={admin}/></Card></>;break;
    case 'transactions':view=<Explorer rows={data.rows} admin={admin} initialFilter={initialFilter}/>;break;
    case 'investigations':view=<Alerts {...shared} alerts={data.alerts}/>;break;
    case 'network':view=<Network rows={data.rows}/>;break;
    case 'model':view=admin?<Model {...shared} model={data.model}/>:<Card kicker="ADMIN ONLY" title="Restricted operation"><p>Sign in as an administrator to inspect and retrain the detection model.</p><Action onClick={signOut}>SWITCH ACCOUNT</Action></Card>;break;
    case 'reports':view=<><Summary stats={stats} admin={admin}/><Card kicker="EXPORT SAVED DATA" title="Download reports"><div className="fxg-actions"><Action disabled={!data.rows.length} onClick={()=>exportCsv(data.rows,'fraudx-detection-report.csv')}>TRANSACTIONS CSV</Action><Action secondary disabled={!data.alerts.length} onClick={()=>exportCsv(data.alerts,'fraudx-alert-report.csv')}>ALERTS CSV</Action></div><p className="fxg-foot">CSV exports include the loaded records permitted for your role.</p></Card></>;break;
    case 'settings':view=<Settings {...shared} settings={data.settings} preferences={preferences} setPreferences={setPreferences}/>;break;
    default:view=<Empty>Unknown module.</Empty>;
  }
  return <><div className="fxg-session"><span><i/> {session.identity.username} · {session.identity.role}</span><div className="fxg-actions"><Action secondary onClick={signOut}>SIGN OUT</Action></div></div>{error&&<div role="alert" className="fxg-error">{error}</div>}{notice&&<div role="status" className="fxg-notice">{notice}</div>}{loading?<Empty>Connecting to FRAUD-X API…</Empty>:view}</>;
}
export default function GuviCommandModules(props) {
  const {session}=useGuviSession(); const [kicker,title,description]=TITLES[props.module.id]??['FRAUD-X',props.module.title,props.module.description];
  return <div className="module-page fxg"><header className="fxg-heading"><div><div className="fxg-kicker">FRAUD-X / {kicker}</div><h1>{title}</h1><p>{description}</p></div><span className="fxg-tag">GUVI 70</span></header>{session?<ConnectedModule {...props} session={session}/>:<Login/>}<p className="fxg-foot fxg-bottom">FRAUD-X · EDUCATIONAL PROTOTYPE · JAVA / POSTGRESQL</p></div>;
}
