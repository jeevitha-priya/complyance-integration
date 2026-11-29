import { NavLink } from 'react-router-dom';

const LINKS = [
  { to: '/', label: 'Dashboard', icon: '▦', end: true },
  { to: '/deals', label: 'Deals', icon: '◆' },
  { to: '/customers', label: 'Customers', icon: '☺' },
  { to: '/invoices', label: 'Invoices', icon: '▤' },
  { to: '/collections', label: 'Collections', icon: '◔' },
  { to: '/logs', label: 'Integration Logs', icon: '≡' },
  { to: '/failed', label: 'Failed Sync', icon: '⚠' },
  { to: '/settings', label: 'Settings', icon: '⚙' },
];

export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">C</div>
        <div>
          <div className="brand-name">Complyance</div>
          <div className="brand-sub">HubSpot ⇄ Zoho Books</div>
        </div>
      </div>
      <nav>
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span className="nav-icon">{l.icon}</span>
            {l.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
