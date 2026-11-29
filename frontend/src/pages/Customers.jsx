import { useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get, post, errMsg } from '../services/api.js';

export default function Customers() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const { data, loading, error, reload } = useFetch(() => get('/customers', { status, page }), [status, page]);

  const resolve = async (customer, body) => {
    setBusy(customer._id);
    setMsg(null);
    try {
      const r = await post(`/customers/${customer._id}/resolve`, body);
      setMsg({ ok: true, text: `${customer.name} resolved.${r.resumedDeals ? ` ${r.resumedDeals} waiting deal(s) are syncing now.` : ''}` });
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
          <h2>Customers</h2>
          <p className="muted">HubSpot customers matched to Zoho Books contacts</p>
        </div>
      </div>

      {data?.reviewCount > 0 && <div className="alert alert-warn">{data.reviewCount} customer(s) need a human decision before their deals can sync.</div>}
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}

      <div className="toolbar">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All</option>
          <option value="review">Needs review</option>
          <option value="matched">Matched</option>
          <option value="created">Created in Zoho</option>
          <option value="resolved">Resolved manually</option>
        </select>
      </div>

      <DataTable
        loading={loading}
        error={error}
        rows={data?.items}
        page={page}
        pages={data?.pages}
        onPage={setPage}
        empty="No customers yet."
        columns={[
          {
            key: 'hs',
            label: 'HubSpot customer',
            render: (c) => (
              <>
                <strong>{c.name}</strong>
                <div className="muted small">{c.email || 'no email'} · {c.isCompany ? `company ${c.hubspotCompanyId}` : `contact ${c.hubspotContactId}`}</div>
              </>
            ),
          },
          {
            key: 'zoho',
            label: 'Zoho Books customer',
            render: (c) =>
              c.zohoContactId ? (
                <>
                  <strong>{c.zohoContactName}</strong>
                  <div className="muted small">ID {c.zohoContactId}</div>
                </>
              ) : (
                <span className="muted">not linked</span>
              ),
          },
          {
            key: 'matchStatus',
            label: 'Match',
            render: (c) => (
              <>
                <StatusBadge status={c.matchStatus} />
                {c.matchedBy && <div className="muted small">by {c.matchedBy}</div>}
              </>
            ),
          },
          {
            key: 'review',
            label: 'Review',
            render: (c) =>
              c.matchStatus === 'review' ? (
                <div className="review-box">
                  <div className="small">{c.reviewReason}</div>
                  {c.candidates?.map((cand) => (
                    <div key={cand.zohoContactId} className="candidate">
                      <span>{cand.name} <span className="muted small">{cand.email}</span></span>
                      <button className="btn btn-primary btn-sm" disabled={busy === c._id} onClick={() => resolve(c, { action: 'link', zohoContactId: cand.zohoContactId })}>
                        Link
                      </button>
                    </div>
                  ))}
                  <button className="btn btn-ghost btn-sm" disabled={busy === c._id} onClick={() => resolve(c, { action: 'create' })}>
                    None of these — create new
                  </button>
                </div>
              ) : (
                '—'
              ),
          },
        ]}
      />
    </>
  );
}
