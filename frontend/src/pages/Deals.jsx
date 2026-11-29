import { useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get, post, errMsg } from '../services/api.js';
import { money } from '../utils/format.js';

const STATUSES = ['pending', 'processing', 'synced', 'failed', 'needs_review', 'skipped'];

export default function Deals() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const [dealId, setDealId] = useState('');
  const [msg, setMsg] = useState(null);

  const { data, loading, error, reload } = useFetch(() => get('/deals', { status, q: query, page }), [status, query, page]);

  const sync = async (id) => {
    setBusy(id);
    setMsg(null);
    try {
      const { job } = await post(`/deals/${id}/sync`);
      setMsg(job?.status === 'success' ? { ok: true, text: `Deal ${id} synced to Zoho Books.` } : { ok: false, text: `Deal ${id}: ${job?.lastError || 'sync did not complete'}` });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
      reload();
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Deals</h2>
          <p className="muted">Closed-won deals and their Zoho Books sync status</p>
        </div>
      </div>

      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}

      <div className="toolbar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQuery(q);
          }}
        >
          <input placeholder="Search deal, customer, sales order…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-ghost">Search</button>
        </form>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (dealId.trim()) sync(dealId.trim());
          }}
        >
          <input placeholder="HubSpot deal ID" value={dealId} onChange={(e) => setDealId(e.target.value)} inputMode="numeric" />
          <button className="btn btn-primary" disabled={!dealId.trim() || busy === dealId.trim()}>Sync by ID</button>
        </form>
      </div>

      <DataTable
        rowKey="hubspotDealId"
        loading={loading}
        error={error}
        rows={data?.items}
        page={page}
        pages={data?.pages}
        onPage={setPage}
        empty="No deals match."
        columns={[
          { key: 'hubspotDealId', label: 'Deal ID', render: (d) => <code>{d.hubspotDealId}</code> },
          { key: 'name', label: 'Deal', render: (d) => d.name || '—' },
          { key: 'customerName', label: 'Customer', render: (d) => d.customerName || '—' },
          { key: 'amount', label: 'Amount', align: 'right', render: (d) => money(d.amount, d.currency) },
          { key: 'stage', label: 'Stage', render: (d) => d.stage || '—' },
          {
            key: 'syncStatus',
            label: 'Sync status',
            render: (d) => (
              <>
                <StatusBadge status={d.syncStatus} />
                {d.lastError && d.syncStatus !== 'synced' && <div className="cell-error" title={d.lastError}>{d.failedStep ? `${d.failedStep}: ` : ''}{d.lastError}</div>}
              </>
            ),
          },
          { key: 'zohoSalesOrderNumber', label: 'Sales order', render: (d) => d.zohoSalesOrderNumber || '—' },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (d) => (
              <button className="btn btn-ghost" disabled={busy === d.hubspotDealId || d.syncStatus === 'processing'} onClick={() => sync(d.hubspotDealId)}>
                {busy === d.hubspotDealId ? 'Syncing…' : d.syncStatus === 'synced' ? 'Re-sync' : 'Sync'}
              </button>
            ),
          },
        ]}
      />
    </>
  );
}
