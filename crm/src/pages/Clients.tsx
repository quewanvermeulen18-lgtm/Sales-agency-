import { useState, type FormEvent } from 'react';
import { supabase } from '../supabase';
import { useClients } from '../clients';
import { clean, day } from '../format';
import type { Client } from '../types';

type Form = Record<keyof Omit<Client, 'id'>, string>;
const blank: Form = {
  name: '', founder_name: '', founder_email: '', default_commission_rate: '20', commission_floor: '15',
  commission_months: '12', tail_months: '6', objection_window_days: '5', agreement_start: '', agreement_end: '', notes: '',
};
const toForm = (c: Client): Form => Object.fromEntries(Object.entries(blank).map(([k]) => [k, String(c[k as keyof Client] ?? '')])) as Form;

export default function Clients() {
  const clients = useClients();
  const [editing, setEditing] = useState<Client | 'new' | null>(null);

  return (
    <>
      <div className="toolbar">
        <h1>Clients</h1>
        <span className="spacer" />
        <button onClick={() => setEditing(editing ? null : 'new')}>{editing ? 'Cancel' : 'Add client'}</button>
      </div>
      {editing && <ClientForm key={editing === 'new' ? 'new' : editing.id} client={editing === 'new' ? null : editing}
        onDone={() => { setEditing(null); clients.reload(); }} />}
      {clients.error && <p className="error">{clients.error}</p>}
      <table>
        <thead><tr><th>Agency</th><th>Founder</th><th className="num">Rate</th><th className="num">Floor</th><th>Commission months</th><th>Tail months</th><th>Agreement</th><th /></tr></thead>
        <tbody>
          {clients.data?.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td><td>{c.founder_name ?? '—'}</td>
              <td className="num">{c.default_commission_rate}%</td><td className="num">{c.commission_floor}%</td>
              <td>{c.commission_months}</td><td>{c.tail_months}</td>
              <td>{day(c.agreement_start)} – {c.agreement_end ? day(c.agreement_end) : 'ongoing'}</td>
              <td><button className="link" onClick={() => setEditing(c)}>Edit</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ClientForm({ client, onDone }: { client: Client | null; onDone: () => void }) {
  const [f, setF] = useState<Form>(client ? toForm(client) : blank);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function save(e: FormEvent) {
    e.preventDefault();
    const q = client ? supabase.from('clients').update(clean(f)).eq('id', client.id) : supabase.from('clients').insert(clean(f));
    const { error } = await q;
    if (error) setErr(error.message); else onDone();
  }
  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Agency name<input required value={f.name} onChange={set('name')} /></label>
      <label>Founder name<input value={f.founder_name} onChange={set('founder_name')} /></label>
      <label>Founder email<input type="email" value={f.founder_email} onChange={set('founder_email')} /></label>
      <label>Default commission rate (%)<input type="number" step="0.01" required value={f.default_commission_rate} onChange={set('default_commission_rate')} /></label>
      <label>Commission floor (%)<input type="number" step="0.01" required value={f.commission_floor} onChange={set('commission_floor')} /></label>
      <label>Commission months<input type="number" required value={f.commission_months} onChange={set('commission_months')} /></label>
      <label>Tail months after agreement ends<input type="number" required value={f.tail_months} onChange={set('tail_months')} /></label>
      <label>Exclusion objection window (days)<input type="number" required value={f.objection_window_days} onChange={set('objection_window_days')} /></label>
      <label>Agreement start<input type="date" value={f.agreement_start} onChange={set('agreement_start')} /></label>
      <label>Agreement end (if terminated)<input type="date" value={f.agreement_end} onChange={set('agreement_end')} /></label>
      <label className="wide">Notes<textarea rows={2} value={f.notes} onChange={set('notes')} /></label>
      <div><button type="submit">{client ? 'Save client' : 'Add client'}</button></div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
