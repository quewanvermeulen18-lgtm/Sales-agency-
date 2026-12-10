import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { useQuery } from '../useQuery';
import { useClients } from '../clients';
import { ClientFilter } from '../ClientFilter';
import { clean, day } from '../format';
import { CHANNELS, EXCLUSION_LABEL, type Channel, type Registration } from '../types';

export default function Prospects() {
  const { isAdmin } = useAuth();
  const { data: clients } = useClients();
  const [clientId, setClientId] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const rows = useQuery<Registration[]>(() => {
    let q = supabase.from('registrations').select('*').order('registered_at', { ascending: false, nullsFirst: false });
    if (clientId) q = q.eq('client_id', clientId);
    return q;
  }, [clientId]);
  const list = (rows.data ?? []).filter((r) => r.name.toLowerCase().includes(search.toLowerCase()));
  const clientName = (id: string) => clients?.find((c) => c.id === id)?.name ?? '';

  return (
    <>
      <div className="toolbar">
        <h1>Prospects</h1>
        <ClientFilter clients={clients ?? []} value={clientId} onChange={setClientId} />
        <input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        <span className="spacer" />
        {isAdmin && <button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add prospect'}</button>}
      </div>
      <p className="muted small">
        A prospect is registered to us from the first logged outreach (email, LinkedIn, call or meeting).
        Registration stays protected for the tail period after an agreement ends, unless the prospect is on the client's exclusion list.
      </p>
      {adding && <AddCompany defaultClient={clientId || clients?.[0]?.id || ''} clients={clients ?? []} onDone={() => { setAdding(false); rows.reload(); }} />}
      {rows.error && <p className="error">{rows.error}</p>}
      <table>
        <thead>
          <tr><th>Prospect</th>{(clients?.length ?? 0) > 1 && <th>Client</th>}<th>Registered</th><th>Channel</th><th>Objection window ends</th><th>Exclusion check</th><th>Protected</th></tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.company_id}>
              <td><Link to={`/prospects/${r.company_id}`}>{r.name}</Link></td>
              {(clients?.length ?? 0) > 1 && <td>{clientName(r.client_id)}</td>}
              <td>{r.registered_at ? day(r.registered_at) : <span className="muted">No outreach logged</span>}</td>
              <td>{r.outreach_channel ?? '—'}</td>
              <td>{day(r.objection_window_ends)}</td>
              <td><span className={`badge ex-${r.exclusion_status}`}>{EXCLUSION_LABEL[r.exclusion_status]}</span></td>
              <td>{r.is_protected ? (r.protected_until ? `Until ${day(r.protected_until)}` : 'Yes') : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function AddCompany({ defaultClient, clients, onDone }: { defaultClient: string; clients: { id: string; name: string }[]; onDone: () => void }) {
  const [f, setF] = useState({ client_id: defaultClient, name: '', website: '', industry: '', outreach_channel: '' as Channel | '' });
  const [err, setErr] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('companies').insert(clean(f));
    if (error) setErr(error.message.includes('companies_client_name_uq') ? 'That prospect already exists for this client.' : error.message);
    else onDone();
  }
  if (clients.length === 0) return <p className="error">Add a client under Clients first.</p>;
  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Client
        <select required value={f.client_id} onChange={(e) => setF({ ...f, client_id: e.target.value })}>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Company name<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>Website<input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></label>
      <label>Industry<input value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} /></label>
      <label>Outreach channel
        <select value={f.outreach_channel} onChange={(e) => setF({ ...f, outreach_channel: e.target.value as Channel })}>
          <option value="">—</option>
          {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <div><button type="submit">Add prospect</button></div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
