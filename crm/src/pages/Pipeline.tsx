import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { useQuery } from '../useQuery';
import { useClients } from '../clients';
import { ClientFilter } from '../ClientFilter';
import { money, clean } from '../format';
import { STAGES, type DealSummary, type Company, type Stage, type Source } from '../types';

export default function Pipeline() {
  const { isAdmin } = useAuth();
  const { data: clients } = useClients();
  const [clientId, setClientId] = useState('');
  const [showLost, setShowLost] = useState(false);
  const [adding, setAdding] = useState(false);
  const deals = useQuery<DealSummary[]>(() => {
    let q = supabase.from('deal_summary').select('*').order('updated_at', { ascending: false });
    if (clientId) q = q.eq('client_id', clientId);
    return q;
  }, [clientId]);

  async function move(d: DealSummary, stage: Stage) {
    let lost_reason = d.lost_reason;
    if (stage === 'closed_lost') {
      lost_reason = window.prompt('Why was this deal lost?', d.lost_reason ?? '') ?? '';
      if (!lost_reason.trim()) return;
    }
    const { error } = await supabase.from('deals').update({ stage, lost_reason }).eq('id', d.id);
    if (error) alert(error.message);
    deals.reload();
  }

  const all = deals.data ?? [];
  const open = all.filter((d) => d.stage !== 'closed_won' && d.stage !== 'closed_lost');
  const won = all.filter((d) => d.stage === 'closed_won');
  const columns = STAGES.filter((s) => showLost || s.id !== 'closed_lost');

  return (
    <>
      <div className="toolbar">
        <h1>Pipeline</h1>
        <ClientFilter clients={clients ?? []} value={clientId} onChange={setClientId} />
        <label className="inline"><input type="checkbox" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} /> Show closed lost</label>
        <span className="spacer" />
        {isAdmin && <button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'New deal'}</button>}
      </div>

      <div className="stats">
        <Stat label="Open deals" value={String(open.length)} />
        <Stat label="Open monthly fees" value={money(open.reduce((s, d) => s + Number(d.monthly_fee_gbp ?? 0), 0))} />
        <Stat label="Won deals (sourced by us)" value={`${won.length} (${won.filter((d) => d.source === 'agency').length})`} />
        <Stat label="Won monthly fees" value={money(won.reduce((s, d) => s + Number(d.monthly_fee_gbp ?? 0), 0))} />
      </div>

      {adding && <NewDeal clientId={clientId} onDone={() => { setAdding(false); deals.reload(); }} />}
      {deals.error && <p className="error">{deals.error}</p>}

      <div className="board">
        {columns.map((col) => {
          const items = all.filter((d) => d.stage === col.id);
          return (
            <section key={col.id} className="column">
              <h3>{col.label} <span className="muted">{items.length}</span></h3>
              {items.map((d) => (
                <div key={d.id} className="deal">
                  <Link to={`/deals/${d.id}`}><strong>{d.name}</strong></Link>
                  <div className="muted small">{d.company_name}</div>
                  <div className="row small">
                    <span>{money(d.monthly_fee_gbp)}/mo</span>
                    <SourceBadge source={d.source} />
                  </div>
                  {d.stage === 'closed_lost' && d.lost_reason && <div className="small muted">Lost: {d.lost_reason}</div>}
                  {isAdmin && (
                    <select value={d.stage} onChange={(e) => move(d, e.target.value as Stage)}>
                      {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return <div className="stat"><div className="muted small">{label}</div><div className="big">{value}</div></div>;
}

export function SourceBadge({ source }: { source: Source }) {
  return source === 'agency'
    ? <span className="badge ours">Sourced by us</span>
    : <span className="badge theirs">Client sourced</span>;
}

function NewDeal({ clientId, onDone }: { clientId: string; onDone: () => void }) {
  const companies = useQuery<Company[]>(() => {
    let q = supabase.from('companies').select('*').order('name');
    if (clientId) q = q.eq('client_id', clientId);
    return q;
  }, [clientId]);
  const [f, setF] = useState({ company_id: '', name: '', monthly_fee_gbp: '', source: 'agency' as Source, expected_close_date: '' });
  const [err, setErr] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const company = companies.data?.find((c) => c.id === f.company_id);
    if (!company) return;
    const { error } = await supabase.from('deals').insert(clean({ ...f, client_id: company.client_id, name: f.name || `${company.name} retainer` }));
    if (error) setErr(error.message); else onDone();
  }

  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Prospect
        <select required value={f.company_id} onChange={(e) => setF({ ...f, company_id: e.target.value })}>
          <option value="">Choose…</option>
          {companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Deal name<input value={f.name} placeholder="Defaults to '<prospect> retainer'" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label>Monthly management fee (£, excl. ad spend)<input type="number" step="0.01" value={f.monthly_fee_gbp} onChange={(e) => setF({ ...f, monthly_fee_gbp: e.target.value })} /></label>
      <label>Source
        <select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Source })}>
          <option value="agency">Sourced by us</option>
          <option value="client">Client sourced</option>
        </select>
      </label>
      <label>Expected close<input type="date" value={f.expected_close_date} onChange={(e) => setF({ ...f, expected_close_date: e.target.value })} /></label>
      <div><button type="submit">Create deal</button></div>
      {companies.data?.length === 0 && <p className="muted">Add the prospect under Prospects first.</p>}
      {err && <p className="error">{err}</p>}
    </form>
  );
}
