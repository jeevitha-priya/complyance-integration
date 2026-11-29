const TONES = {
  green: ['synced', 'paid', 'matched', 'created', 'resolved', 'success', 'ok', 'connected'],
  blue: ['pending', 'processing', 'queued', 'running', 'sent', 'draft', 'current'],
  amber: ['partially_paid', 'partial', 'failed', 'unpaid'],
  orange: ['needs_review', 'review', 'blocked'],
  red: ['dead', 'overdue', 'error', 'disconnected'],
  gray: ['skipped', 'void', 'n/a'],
};

const toneOf = (status) => Object.keys(TONES).find((t) => TONES[t].includes(String(status))) || 'gray';

export default function StatusBadge({ status, text }) {
  return <span className={`badge badge-${toneOf(status)}`}>{text || String(status || '—').replace(/_/g, ' ')}</span>;
}
