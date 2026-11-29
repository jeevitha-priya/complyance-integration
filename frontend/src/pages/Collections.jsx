import { useState } from 'react';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get, post, errMsg } from '../services/api.js';
import { money, date } from '../utils/format.js';

const TONES = { current: 'good', '1-30': 'info', '31-60': 'warn', '61-90': 'warn', '90+': 'bad' };

export default function Collections() {
  const { data, loading, error, reload } = useFetch(() => get('/payments/collections'));
  const payments = useFetch(() => get('/payments', { limit: 8 }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const poll = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await post('/payments/poll');
      setMsg({ ok: true, text: `Checked ${r.invoicesChecked} open invoice(s): ${r.newPayments} new payment(s), ${r.dealsUpdated} deal(s) updated in HubSpot${r.errors ? `, ${r.errors} error(s)` : ''}.` });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(false);
      reload();
      payments.reload();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Collections</h2>
          <p className="muted">Outstanding receivables, aged by days past due</p>
        </div>
        <button className="btn btn-primary" onClick={poll} disabled={busy}>
          {busy ? 'Checking Zoho…' : '↻ Pull payments from Zoho'}
        </button>
      </div>

      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}

      {data && (
        <div className="grid grid-5">
          {data.buckets.map((b) => (
            <StatCard key={b.key} label={b.label} value={money(b.amount)} hint={`${b.count} invoice${b.count === 1 ? '' : 's'}`} tone={b.amount ? TONES[b.key] : 'default'} />
          ))}
        </div>
      )}

      <div className="card gap-top">
        <div className="card-head">
          <h3>Outstanding invoices</h3>
          {data && <strong>{money(data.totalOutstanding)} total</strong>}
        </div>
        <DataTable
          loading={loading}
          error={error}
          rows={data?.invoices}
          empty="Nothing outstanding 🎉"
          columns={[
            { key: 'invoiceNumber', label: 'Invoice #', render: (i) => <strong>{i.invoiceNumber || '—'}</strong> },
            { key: 'customerName', label: 'Customer', render: (i) => i.customerName || '—' },
            { key: 'dueDate', label: 'Due', render: (i) => date(i.dueDate) },
            { key: 'daysOverdue', label: 'Days overdue', align: 'right', render: (i) => i.daysOverdue || '—' },
            { key: 'bucket', label: 'Aging', render: (i) => <StatusBadge status={i.bucket === 'current' ? 'current' : i.bucket === '90+' ? 'overdue' : 'partial'} text={i.bucket} /> },
            { key: 'balance', label: 'Balance', align: 'right', render: (i) => money(i.balance, i.currency) },
          ]}
        />
      </div>

      <div className="card gap-top">
        <div className="card-head"><h3>Recent payments</h3></div>
        <DataTable
          loading={payments.loading}
          error={payments.error}
          rows={payments.data?.items}
          empty="No payments recorded yet."
          columns={[
            { key: 'paymentDate', label: 'Date', render: (p) => date(p.paymentDate) },
            { key: 'invoiceNumber', label: 'Invoice', render: (p) => p.invoiceNumber || '—' },
            { key: 'hubspotDealId', label: 'Deal', render: (p) => <code>{p.hubspotDealId}</code> },
            { key: 'mode', label: 'Mode', render: (p) => p.mode || '—' },
            { key: 'amount', label: 'Amount', align: 'right', render: (p) => money(p.amount) },
          ]}
        />
      </div>
    </>
  );
}
