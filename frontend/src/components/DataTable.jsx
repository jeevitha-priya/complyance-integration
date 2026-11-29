import { Fragment, useState } from 'react';

/**
 * columns: [{ key, label, render?: (row) => node, align?: 'right' }]
 * Optional: renderExpanded(row) -> node shown when a row is clicked.
 * Optional server-side paging: page, pages, onPage.
 */
export default function DataTable({ columns, rows, loading, error, empty = 'Nothing to show yet.', rowKey = '_id', page, pages, onPage, renderExpanded }) {
  const [open, setOpen] = useState(null);

  if (error) return <div className="alert alert-error">{error}</div>;

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={{ textAlign: c.align || 'left' }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && !rows?.length && (
            <tr>
              <td colSpan={columns.length} className="muted center">
                Loading…
              </td>
            </tr>
          )}
          {!loading && !rows?.length && (
            <tr>
              <td colSpan={columns.length} className="muted center">
                {empty}
              </td>
            </tr>
          )}
          {rows?.map((row) => {
            const id = row[rowKey];
            return (
              <Fragment key={id}>
                <tr className={renderExpanded ? 'clickable' : ''} onClick={() => renderExpanded && setOpen(open === id ? null : id)}>
                  {columns.map((c) => (
                    <td key={c.key} style={{ textAlign: c.align || 'left' }}>
                      {c.render ? c.render(row) : row[c.key] ?? '—'}
                    </td>
                  ))}
                </tr>
                {renderExpanded && open === id && (
                  <tr className="expanded">
                    <td colSpan={columns.length}>{renderExpanded(row)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {pages > 1 && (
        <div className="pager">
          <button className="btn btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            ← Prev
          </button>
          <span className="muted">
            Page {page} of {pages}
          </span>
          <button className="btn btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
