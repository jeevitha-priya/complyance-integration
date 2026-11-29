import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="navbar">
      <div className="navbar-title">Integration control centre</div>
      <div className="navbar-user">
        <div className="avatar">{(user?.name || '?').charAt(0).toUpperCase()}</div>
        <div className="user-meta">
          <strong>{user?.name}</strong>
          <span className="muted">{user?.role}</span>
        </div>
        <button
          className="btn btn-ghost"
          onClick={() => {
            logout();
            navigate('/login');
          }}
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
