import { Link } from 'react-router-dom';
import StatCard from '../components/StatCard.jsx';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get } from '../services/api.js';
import { money, date } from '../utils/format.js';

export default function Dashboard() {
  const { data, loading, error, reload } = useFetch(() => get('/sync/dashboard'));

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <div className="muted">Loading…</div>;

  const { stats: s, currency, recentDeals } = data;
  const needsAttention = s.failed + s.needsReview;

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Dashboard</h2>
          <p className="muted">Live view of deals flowing from HubSpot into Zoho Books</p>
        </div>
        <button className="btn btn-ghost" onClick={reload} disabled={loading}>
          ↻ Refresh
        </button>
      </div>

      {needsAttention > 0 && (
        <div className="alert alert-warn">
          {s.failed > 0 && <span>{s.failed} deal(s) failed to sync. </span>}
          {s.needsReview > 0 && <span>{s.needsReview} deal(s) are waiting for customer review. </span>}
          <Link to="/failed">Open Failed Sync →</Link>
        </div>
      )}

      <div className="grid grid-4">
        <StatCard label="Total deals" value={s.totalDeals} />
        <StatCard label="Successfully synced" value={s.synced} tone="good" />
        <StatCard label="Pending" value={s.pending} tone="info" />
        <StatCard label="Failed" value={s.failed} hint={s.needsReview ? `+ ${s.needsReview} need review` : undefined} tone={s.failed ? 'bad' : 'default'} />
      </div>

      <div className="grid grid-3 gap-top">
        <StatCard label="Total invoiced" value={money(s.totalInvoiced, currency)} />
        <StatCard label="Total collected" value={money(s.totalCollected, currency)} tone="good" />
        <StatCard label="Outstanding" value={money(s.outstanding, currency)} tone={s.outstanding ? 'warn' : 'default'} />
      </div>

      <div className="card gap-top">
        <div className="card-head">
          <h3>Recent deals</h3>
          <Link to="/deals">View all →</Link>
        </div>
        <DataTable
          rowKey="hubspotDealId"
          rows={recentDeals}
          columns={[
            { key: 'name', label: 'Deal', render: (d) => d.name || `Deal ${d.hubspotDealId}` },
            { key: 'customerName', label: 'Customer', render: (d) => d.customerName || '—' },
            { key: 'amount', label: 'Amount', align: 'right', render: (d) => money(d.amount, d.currency) },
            { key: 'syncStatus', label: 'Status', render: (d) => <StatusBadge status={d.syncStatus} /> },
            { key: 'updatedAt', label: 'Updated', render: (d) => date(d.updatedAt) },
          ]}
          empty="No deals yet. Close a deal in HubSpot, or sync one by id from the Deals page."
        />
      </div>
    </>
  );
}
