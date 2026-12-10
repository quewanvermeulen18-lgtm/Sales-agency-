import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { useQuery } from '../useQuery';
import { useClients } from '../clients';
import type { Profile, Role } from '../types';

export default function Users() {
  const { session } = useAuth();
  const { data: clients } = useClients();
  const users = useQuery<Profile[]>(() => supabase.from('profiles').select('*').order('email'), []);

  async function update(p: Profile, patch: Partial<Profile>) {
    const next = { ...p, ...patch };
    if (next.role === 'client' && !next.client_id) {
      next.client_id = clients?.[0]?.id ?? null;
      if (!next.client_id) { alert('Add a client first.'); return; }
    }
    if (next.role !== 'client') next.client_id = null;
    const { error } = await supabase.from('profiles').update({ role: next.role, client_id: next.client_id, full_name: next.full_name }).eq('id', p.id);
    if (error) alert(error.message);
    users.reload();
  }

  return (
    <>
      <h1>Users</h1>
      <p className="muted small">
        To give a client founder a view-only login: create their user in Supabase (Authentication → Users → Add user),
        then set their role to <strong>Client</strong> here and pick their agency. They will only see that agency's data.
      </p>
      {users.error && <p className="error">{users.error}</p>}
      <table>
        <thead><tr><th>Email</th><th>Role</th><th>Client (agency)</th></tr></thead>
        <tbody>
          {users.data?.map((p) => (
            <tr key={p.id}>
              <td>{p.email}</td>
              <td>
                <select value={p.role} disabled={p.id === session?.user.id} onChange={(e) => update(p, { role: e.target.value as Role })}>
                  <option value="pending">No access</option>
                  <option value="client">Client (view only)</option>
                  <option value="admin">Admin</option>
                </select>
              </td>
              <td>
                {p.role === 'client' ? (
                  <select value={p.client_id ?? ''} onChange={(e) => update(p, { client_id: e.target.value })}>
                    {clients?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                ) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
