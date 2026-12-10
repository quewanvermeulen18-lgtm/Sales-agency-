import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { useQuery } from '../useQuery';
import { clean, day, money } from '../format';
import {
  ACTIVITY_TYPES, CHANNELS, EXCLUSION_LABEL, stageLabel,
  type Activity, type ActivityType, type Channel, type Company, type Contact, type Deal, type ExclusionStatus,
} from '../types';

export default function CompanyPage() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const company = useQuery<Company>(() => supabase.from('companies').select('*').eq('id', id!).single(), [id]);
  const contacts = useQuery<Contact[]>(() => supabase.from('contacts').select('*').eq('company_id', id!).order('full_name'), [id]);
  const activities = useQuery<Activity[]>(() => supabase.from('activities').select('*').eq('company_id', id!).order('occurred_at', { ascending: false }), [id]);
  const deals = useQuery<Deal[]>(() => supabase.from('deals').select('*').eq('company_id', id!).order('created_at'), [id]);

  if (company.error) return <p className="error">{company.error}</p>;
  const c = company.data;
  if (!c) return <p className="muted">Loading…</p>;
  const contactName = (cid: string | null) => contacts.data?.find((x) => x.id === cid)?.full_name;

  return (
    <>
      <p><Link to="/prospects">← Prospects</Link></p>
      <div className="toolbar">
        <h1>{c.name}</h1>
        <span className={`badge ex-${c.exclusion_status}`}>{EXCLUSION_LABEL[c.exclusion_status]}</span>
      </div>
      <p>
        Registered to us: <strong>{c.registered_at ? day(c.registered_at) : 'not yet (no outreach logged)'}</strong>
        {c.website && <> · <a href={c.website.startsWith('http') ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer">{c.website}</a></>}
        {c.industry && <> · {c.industry}</>}
      </p>
      {c.exclusion_note && <p className="muted">Exclusion note: {c.exclusion_note}</p>}

      {isAdmin && <EditCompany c={c} onSaved={company.reload} />}

      <h2>Deals</h2>
      {deals.data?.length ? (
        <ul>{deals.data.map((d) => <li key={d.id}><Link to={`/deals/${d.id}`}>{d.name}</Link> · {stageLabel(d.stage)} · {money(d.monthly_fee_gbp)}/mo</li>)}</ul>
      ) : <p className="muted">No deals yet.</p>}

      <h2>Contacts</h2>
      <table>
        <thead><tr><th>Name</th><th>Title</th><th>Email</th><th>Phone</th><th>LinkedIn</th></tr></thead>
        <tbody>
          {contacts.data?.map((p) => (
            <tr key={p.id}>
              <td>{p.full_name}</td><td>{p.job_title ?? '—'}</td><td>{p.email ?? '—'}</td><td>{p.phone ?? '—'}</td>
              <td>{p.linkedin_url ? <a href={p.linkedin_url} target="_blank" rel="noreferrer">Profile</a> : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {isAdmin && <AddContact companyId={c.id} onDone={contacts.reload} />}

      <h2>Outreach log</h2>
      {isAdmin && <AddActivity companyId={c.id} contacts={contacts.data ?? []} onDone={() => { activities.reload(); company.reload(); }} />}
      <table>
        <thead><tr><th>When</th><th>Type</th><th>Contact</th><th>Summary</th></tr></thead>
        <tbody>
          {activities.data?.map((a) => (
            <tr key={a.id}><td>{day(a.occurred_at)}</td><td>{a.type}</td><td>{contactName(a.contact_id) ?? '—'}</td><td className="pre">{a.summary}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function EditCompany({ c, onSaved }: { c: Company; onSaved: () => void }) {
  const init = () => ({
    name: c.name, website: c.website ?? '', industry: c.industry ?? '', outreach_channel: (c.outreach_channel ?? '') as Channel | '',
    exclusion_status: c.exclusion_status, exclusion_note: c.exclusion_note ?? '', notes: c.notes ?? '',
  });
  const [f, setF] = useState(init);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setF(init()), [c]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('companies').update(clean(f)).eq('id', c.id);
    setMsg(error ? error.message : 'Saved');
    if (!error) onSaved();
  }
  return (
    <details className="card">
      <summary>Edit prospect</summary>
      <form className="form-grid" onSubmit={save}>
        <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Website<input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></label>
        <label>Industry<input value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} /></label>
        <label>Outreach channel
          <select value={f.outreach_channel} onChange={(e) => setF({ ...f, outreach_channel: e.target.value as Channel })}>
            <option value="">—</option>
            {CHANNELS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>Exclusion check
          <select value={f.exclusion_status} onChange={(e) => setF({ ...f, exclusion_status: e.target.value as ExclusionStatus })}>
            {Object.entries(EXCLUSION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Exclusion note<input value={f.exclusion_note} onChange={(e) => setF({ ...f, exclusion_note: e.target.value })} /></label>
        <label className="wide">Notes<textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        <div><button type="submit">Save</button> {msg && <span className={msg === 'Saved' ? 'muted' : 'error'}>{msg}</span>}</div>
      </form>
    </details>
  );
}

function AddContact({ companyId, onDone }: { companyId: string; onDone: () => void }) {
  const empty = { full_name: '', job_title: '', email: '', phone: '', linkedin_url: '' };
  const [f, setF] = useState(empty);
  const [err, setErr] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('contacts').insert(clean({ ...f, company_id: companyId }));
    if (error) setErr(error.message); else { setF(empty); setErr(null); onDone(); }
  }
  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Name<input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></label>
      <label>Job title<input value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })} /></label>
      <label>Email<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
      <label>Phone<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
      <label>LinkedIn URL<input value={f.linkedin_url} onChange={(e) => setF({ ...f, linkedin_url: e.target.value })} /></label>
      <div><button type="submit">Add contact</button></div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}

function AddActivity({ companyId, contacts, onDone }: { companyId: string; contacts: Contact[]; onDone: () => void }) {
  const now = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [f, setF] = useState({ type: 'email' as ActivityType, contact_id: '', occurred_at: now(), summary: '' });
  const [err, setErr] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('activities').insert(clean({
      ...f, company_id: companyId, occurred_at: new Date(f.occurred_at).toISOString(),
    }));
    if (error) setErr(error.message); else { setF({ ...f, summary: '', occurred_at: now() }); setErr(null); onDone(); }
  }
  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Type
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ActivityType })}>
          {ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label>Contact
        <select value={f.contact_id} onChange={(e) => setF({ ...f, contact_id: e.target.value })}>
          <option value="">—</option>
          {contacts.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
        </select>
      </label>
      <label>When<input type="datetime-local" required value={f.occurred_at} onChange={(e) => setF({ ...f, occurred_at: e.target.value })} /></label>
      <label className="wide">Summary<textarea required rows={2} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></label>
      <div><button type="submit">Log activity</button> <span className="muted small">Notes don't count as outreach for registration.</span></div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
