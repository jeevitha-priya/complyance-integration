import { useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get } from '../services/api.js';
import { dateTime, prettyJson, shorten } from '../utils/format.js';

export default function SyncLogs() {
  const [service, setService] = useState('');
  const [result, setResult] = useState('');
  const [dealId, setDealId] = useState('');
  const [deal, setDeal] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useFetch(() => get('/sync/logs', { service, result, dealId: deal, page }), [service, result, deal, page]);

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Integration Logs</h2>
          <p className="muted">Every API call made to HubSpot and Zoho Books (kept for 30 days). Click a row for the payload.</p>
        </div>
        <button className="btn btn-ghost" onClick={reload}>↻ Refresh</button>
      </div>

      <div className="toolbar">
        <select value={service} onChange={(e) => { setService(e.target.value); setPage(1); }}>
          <option value="">All services</option>
          <option value="hubspot">HubSpot</option>
          <option value="zoho">Zoho Books</option>
        </select>
        <select value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }}>
          <option value="">All results</option>
          <option value="ok">Success</option>
          <option value="error">Errors</option>
        </select>
        <form onSubmit={(e) => { e.preventDefault(); setPage(1); setDeal(dealId.trim()); }}>
          <input placeholder="Filter by deal ID" value={dealId} onChange={(e) => setDealId(e.target.value)} />
          <button className="btn btn-ghost">Filter</button>
        </form>
      </div>

      <DataTable
        loading={loading}
        error={error}
        rows={data?.items}
        page={page}
        pages={data?.pages}
        onPage={setPage}
        empty="No API calls logged yet."
        renderExpanded={(l) => (
          <div className="payloads">
            {l.error && <div className="alert alert-error">{l.error}</div>}
            <div>
              <div className="muted small">Request</div>
              <pre>{prettyJson(l.request) || '—'}</pre>
            </div>
            <div>
              <div className="muted small">Response</div>
              <pre>{prettyJson(l.response) || '—'}</pre>
            </div>
          </div>
        )}
        columns={[
          { key: 'createdAt', label: 'Time', render: (l) => dateTime(l.createdAt) },
          { key: 'service', label: 'Service', render: (l) => (l.service === 'zoho' ? 'Zoho Books' : 'HubSpot') },
          { key: 'method', label: 'Call', render: (l) => <><strong>{l.method}</strong> <span className="mono small" title={l.url}>{shorten(l.url.replace(/^https?:\/\/[^/]+/, ''), 55)}</span></> },
          { key: 'hubspotDealId', label: 'Deal', render: (l) => (l.hubspotDealId ? <code>{l.hubspotDealId}</code> : '—') },
          { key: 'status', label: 'Response', render: (l) => <StatusBadge status={l.success ? 'ok' : 'error'} text={`${l.status || 'ERR'}`} /> },
          { key: 'durationMs', label: 'Time', align: 'right', render: (l) => `${l.durationMs ?? '—'} ms` },
        ]}
      />
    </>
  );
}
