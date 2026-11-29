export const money = (v, currency = 'USD') =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(v) || 0);

export const date = (v) => (v ? new Date(v).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

export const dateTime = (v) =>
  v ? new Date(v).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';

export const label = (s) => (s ? String(s).replace(/_/g, ' ') : '—');

export const shorten = (s, n = 60) => (s && s.length > n ? `${s.slice(0, n)}…` : s || '');

export const prettyJson = (s) => {
  if (!s) return '';
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
};
