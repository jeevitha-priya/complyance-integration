import { useState } from 'react';
import { Link } from 'react-router-dom';
import DataTable from '../components/DataTable.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import useFetch from '../hooks/useFetch.js';
import { get, post, errMsg } from '../services/api.js';
import { dateTime, label } from '../utils/format.js';

const STATUS_HELP = {
  failed: 'Will retry automatically',
  dead: 'Gave up — fix the cause, then retry',
  blocked: 'Waiting for customer review',
};

export default function FailedSync() {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const { data, loading, error, reload } = useFetch(() => get('/sync/failed', { page }), [page]);

  const retry = async (job) => {
    setBusy(job._id);
    setMsg(null);
    try {
      const r = await post(`/sync/jobs/${job._id}/retry`);
      setMsg(r.job?.status === 'success' ? { ok: true, text: `Deal ${job.hubspotDealId} synced successfully.` } : { ok: false, text: `Deal ${job.hubspotDealId} failed again: ${r.job?.lastError || 'unknown error'}` });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
      reload();
    }
  };

  const retryAll = async () => {
    setBusy('all');
    try {
      const r = await post('/sync/jobs/retry-all');
      setMsg({ ok: true, text: `${r.queued} job(s) queued for retry. Refresh in a few seconds.` });
    } catch (e) {
      setMsg({ ok: false, text: errMsg(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h2>Failed Sync</h2>
          <p className="muted">Deals that could not be synced, why, and what to do next</p>
        </div>
        <button className="btn btn-primary" onClick={retryAll} disabled={busy === 'all' || !data?.items?.some((j) => j.status !== 'blocked')}>
          Retry all failed
        </button>
      </div>

      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}

      <DataTable
        loading={loading}
        error={error}
        rows={data?.items}
        page={page}
        pages={data?.pages}
        onPage={setPage}
        empty="No failed jobs. Everything is in sync ✅"
        columns={[
          { key: 'deal', label: 'Deal', render: (j) => <>{j.dealName || '—'}<div className="muted small">#{j.hubspotDealId}</div></> },
          { key: 'failedStep', label: 'Failed at', render: (j) => label(j.failedStep) },
          { key: 'lastError', label: 'Reason', render: (j) => <span className="cell-error wrap">{j.lastError}</span> },
          { key: 'attempts', label: 'Attempts', render: (j) => `${j.attempts}/${j.maxAttempts}` },
          {
            key: 'status',
            label: 'State',
            render: (j) => (
              <>
                <StatusBadge status={j.status} />
                <div className="muted small">{STATUS_HELP[j.status]}</div>
                {j.status === 'failed' && j.nextRetryAt && <div className="muted small">next: {dateTime(j.nextRetryAt)}</div>}
              </>
            ),
          },
          {
            key: 'actions',
            label: '',
            align: 'right',
            render: (j) =>
              j.status === 'blocked' ? (
                <Link className="btn btn-ghost" to="/customers">Review customer</Link>
              ) : (
                <button className="btn btn-primary" disabled={busy === j._id} onClick={() => retry(j)}>
                  {busy === j._id ? 'Retrying…' : 'Retry'}
                </button>
              ),
          },
        ]}
      />
    </>
  );
}
