import { useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get } from '../services/api.js';
import { money, date } from '../utils/format.js';

const STATUSES = ['draft', 'sent', 'overdue', 'partially_paid', 'paid', 'void'];

export default function Invoices() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error } = useFetch(() => get('/invoices', { status, q: query, page }), [status, query, page]);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Invoices</h2>
          <p className="muted">Milestone invoices created in Zoho Books</p>
        </div>
      </div>

      <div className="toolbar">
        <form onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q); }}>
          <input placeholder="Search invoice number or deal…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-ghost">Search</button>
        </form>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
      </div>

      <DataTable
        loading={loading}
        error={error}
        rows={data?.items}
        page={page}
        pages={data?.pages}
        onPage={setPage}
        empty="No invoices yet."
        columns={[
          { key: 'invoiceNumber', label: 'Invoice #', render: (i) => <strong>{i.invoiceNumber || '—'}</strong> },
          { key: 'dealName', label: 'Deal', render: (i) => <>{i.dealName || '—'}<div className="muted small">#{i.hubspotDealId}</div></> },
          { key: 'milestone', label: 'Milestone', render: (i) => `${i.milestone}. ${i.milestoneName || ''}${i.percent ? ` (${i.percent}%)` : ''}` },
          { key: 'amount', label: 'Amount', align: 'right', render: (i) => money(i.amount, i.currency) },
          { key: 'balance', label: 'Balance', align: 'right', render: (i) => money(i.balance, i.currency) },
          { key: 'dueDate', label: 'Due date', render: (i) => date(i.dueDate) },
          { key: 'status', label: 'Payment status', render: (i) => <StatusBadge status={i.status} /> },
        ]}
      />
    </>
  );
}
