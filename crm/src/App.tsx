import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { configured, supabase } from './supabase';
import Login from './pages/Login';
import Pipeline from './pages/Pipeline';
import DealPage from './pages/DealPage';
import Prospects from './pages/Prospects';
import CompanyPage from './pages/CompanyPage';
import Commissions from './pages/Commissions';
import Clients from './pages/Clients';
import Users from './pages/Users';

export default function App() {
  const { session, profile, loading, isAdmin } = useAuth();

  if (!configured) {
    return (
      <div className="center card">
        <h1>Setup needed</h1>
        <p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see README).</p>
      </div>
    );
  }
  if (loading) return <div className="center muted">Loading…</div>;
  if (!session) return <Login />;
  if (!profile || profile.role === 'pending') {
    return (
      <div className="center card">
        <h1>Waiting for access</h1>
        <p>You're signed in as {session.user.email}, but an admin hasn't given you access yet.</p>
        <button onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <strong className="brand">Sales CRM</strong>
        <nav>
          <NavLink to="/pipeline">Pipeline</NavLink>
          <NavLink to="/prospects">Prospects</NavLink>
          <NavLink to="/commissions">Commissions</NavLink>
          {isAdmin && <NavLink to="/clients">Clients</NavLink>}
          {isAdmin && <NavLink to="/users">Users</NavLink>}
        </nav>
        <span className="spacer" />
        {!isAdmin && <span className="pill">View only</span>}
        <span className="muted small">{session.user.email}</span>
        <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/pipeline" replace />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/deals/:id" element={<DealPage />} />
          <Route path="/prospects" element={<Prospects />} />
          <Route path="/prospects/:id" element={<CompanyPage />} />
          <Route path="/commissions" element={<Commissions />} />
          {isAdmin && <Route path="/clients" element={<Clients />} />}
          {isAdmin && <Route path="/users" element={<Users />} />}
          <Route path="*" element={<Navigate to="/pipeline" replace />} />
        </Routes>
      </main>
    </div>
  );
}
