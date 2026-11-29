import { useState } from 'react';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get, post, errMsg } from '../services/api.js';

function ConnectionCard({ title, conn, rows }) {
  const state = conn.connected ? 'connected' : 'disconnected';
  return (
    <div className="card">
      <div className="card-head">
        <h3>{title}</h3>
        <StatusBadge status={state} text={conn.connected ? 'Connected' : conn.configured ? 'Error' : 'Not configured'} />
      </div>
      {conn.error && <div className="alert alert-error">{conn.error}</div>}
      <dl className="kv">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v || '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function Settings() {
  const { data, loading, error, reload } = useFetch(() => get('/sync/connections'));
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);

  const run = async (key, fn, okText) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ ok: true, text: typeof okText === 'function' ? okText(r) : okText });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <div className="muted">Checking connections…</div>;
  const { hubspot, zoho, config } = data;

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Settings</h2>
          <p className="muted">Connection status and organisation configuration. Credentials live in <code>backend/.env</code>.</p>
        </div>
        <button className="btn btn-ghost" onClick={reload} disabled={loading}>↻ Test connections</button>
      </div>

      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}

      <div className="grid grid-2">
        <ConnectionCard title="HubSpot CRM" conn={hubspot} rows={[['Closed-won stages', Array.isArray(config.wonStages) ? config.wonStages.map((s) => `${s.label} (${s.pipeline})`).join(', ') || 'none found' : config.wonStages?.error], ['Poll deals closed since', config.syncFrom || 'polling disabled'], ['Webhook protected', config.webhookSecured ? 'Yes' : 'No — set WEBHOOK_SHARED_SECRET']]} />
        <ConnectionCard title="Zoho Books" conn={zoho} rows={[['Organization', zoho.organization], ['Base currency', zoho.currency], ['API data centre', zoho.dataCentre], ['Mark docs as sent', config.markSent ? 'Yes' : 'No (left as draft)']]} />
      </div>

      <div className="card gap-top">
        <div className="card-head"><h3>Organisation configuration</h3></div>
        <dl className="kv">
          <div><dt>Default milestones</dt><dd><code>{config.defaultMilestones}</code> <span className="muted small">(name:percent:due days)</span></dd></div>
          <div><dt>Default currency</dt><dd>{config.currency}</dd></div>
          <div><dt>Max sync attempts</dt><dd>{config.maxAttempts}</dd></div>
          <div><dt>Background jobs</dt><dd>{config.jobsEnabled ? `On — retry ${config.schedules.retry} · poll ${config.schedules.poll} · payments ${config.schedules.reconcile}` : 'Off'}</dd></div>
        </dl>
      </div>

      <div className="card gap-top">
        <div className="card-head"><h3>Actions</h3></div>
        <div className="actions">
          <button className="btn btn-ghost" disabled={busy === 'props' || !hubspot.connected} onClick={() => run('props', () => post('/sync/hubspot/properties'), (r) => `HubSpot deal properties ready: ${r.properties.map((p) => `${p.name} (${p.result})`).join(', ')}`)}>
            Create HubSpot deal properties
          </button>
          <button className="btn btn-ghost" disabled={busy === 'pull' || !hubspot.connected} onClick={() => run('pull', () => post('/sync/run'), 'Pulling closed-won deals in the background — check the Deals page shortly.')}>
            Pull closed-won deals now
          </button>
          <button className="btn btn-ghost" disabled={busy === 'pay' || !zoho.connected} onClick={() => run('pay', () => post('/payments/poll'), (r) => `Checked ${r.invoicesChecked} invoice(s); ${r.newPayments} new payment(s).`)}>
            Pull payments from Zoho now
          </button>
        </div>
      </div>
    </>
  );
}
