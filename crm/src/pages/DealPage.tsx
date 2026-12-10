import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { useQuery } from '../useQuery';
import { clean, day, money } from '../format';
import { STAGES, EXCLUSION_LABEL, stageLabel, type DealSummary, type StageHistory, type PaymentCommission, type Source, type Stage } from '../types';
import { SourceBadge, Stat } from './Pipeline';
import { PaymentsTable } from './Commissions';

export default function DealPage() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const deal = useQuery<DealSummary>(() => supabase.from('deal_summary').select('*').eq('id', id!).single(), [id]);
  const history = useQuery<StageHistory[]>(() => supabase.from('deal_stage_history').select('*').eq('deal_id', id!).order('changed_at'), [id]);
  const payments = useQuery<PaymentCommission[]>(() => supabase.from('payment_commissions').select('*').eq('deal_id', id!).order('service_month'), [id]);

  if (deal.error) return <p className="error">{deal.error}</p>;
  const d = deal.data;
  if (!d) return <p className="muted">Loading…</p>;
  const reloadAll = () => { deal.reload(); history.reload(); payments.reload(); };

  return (
    <>
      <p><Link to="/pipeline">← Pipeline</Link></p>
      <div className="toolbar">
        <h1>{d.name}</h1>
        <SourceBadge source={d.source} />
        <span className="pill">{stageLabel(d.stage)}</span>
      </div>
      <p>
        Prospect: <Link to={`/prospects/${d.company_id}`}>{d.company_name}</Link> · Registered {day(d.registered_at)} ·
        Exclusion check: {EXCLUSION_LABEL[d.exclusion_status]}
      </p>

      <div className="stats">
        <Stat label="Monthly fee" value={money(d.monthly_fee_gbp)} />
        <Stat label="Commission rate" value={d.commission_rate != null ? `${d.commission_rate}%` : '—'} />
        <Stat label="Commission period" value={d.first_payment_date ? `${day(d.first_payment_date)} – ${day(d.commission_period_end)}` : 'Starts at first payment'} />
        <Stat label="Collected to date" value={money(d.collected_to_date_gbp)} />
        <Stat label="Commission earned / paid" value={`${money(d.commission_earned_gbp)} / ${money(d.commission_paid_gbp)}`} />
        <Stat label="Commission outstanding" value={money(d.commission_outstanding_gbp)} />
      </div>

      {isAdmin && <EditDeal d={d} onSaved={reloadAll} />}
      {!isAdmin && d.notes && <div className="card"><h3>Notes</h3><p className="pre">{d.notes}</p></div>}

      <h2>Retainer payments</h2>
      <p className="muted small">Commission applies to management fees the client has collected, from the first payment month until the commission period ends. Ad spend and VAT are excluded.</p>
      <PaymentsTable rows={payments.data ?? []} onChange={reloadAll} showDeal={false} />
      {isAdmin && <AddPayment dealId={d.id} fee={d.monthly_fee_gbp} onDone={reloadAll} />}

      <h2>Stage history</h2>
      <table>
        <thead><tr><th>When</th><th>From</th><th>To</th></tr></thead>
        <tbody>
          {history.data?.map((h) => (
            <tr key={h.id}><td>{day(h.changed_at)}</td><td>{h.from_stage ? stageLabel(h.from_stage) : '—'}</td><td>{stageLabel(h.to_stage)}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function EditDeal({ d, onSaved }: { d: DealSummary; onSaved: () => void }) {
  const init = () => ({
    name: d.name, stage: d.stage, source: d.source, lost_reason: d.lost_reason ?? '',
    monthly_fee_gbp: d.monthly_fee_gbp?.toString() ?? '', commission_rate: d.commission_rate?.toString() ?? '',
    first_payment_date: d.first_payment_date ?? '', expected_close_date: d.expected_close_date ?? '', notes: d.notes ?? '',
  });
  const [f, setF] = useState(init);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setF(init()), [d.id, d.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('deals').update(clean(f)).eq('id', d.id);
    setMsg(error ? error.message : 'Saved');
    if (!error) onSaved();
  }
  const set = (k: keyof ReturnType<typeof init>) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Name<input value={f.name} onChange={set('name')} /></label>
      <label>Stage
        <select value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value as Stage })}>
          {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      {f.stage === 'closed_lost' && <label>Lost reason<input required value={f.lost_reason} onChange={set('lost_reason')} /></label>}
      <label>Source
        <select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as Source })}>
          <option value="agency">Sourced by us</option>
          <option value="client">Client sourced</option>
        </select>
      </label>
      <label>Monthly management fee (£)<input type="number" step="0.01" value={f.monthly_fee_gbp} onChange={set('monthly_fee_gbp')} /></label>
      <label>Commission rate (%)<input type="number" step="0.01" value={f.commission_rate} onChange={set('commission_rate')} /></label>
      <label>First payment date<input type="date" value={f.first_payment_date} onChange={set('first_payment_date')} /></label>
      <label>Expected close<input type="date" value={f.expected_close_date} onChange={set('expected_close_date')} /></label>
      <label className="wide">Notes<textarea rows={3} value={f.notes} onChange={set('notes')} /></label>
      <div><button type="submit">Save deal</button> {msg && <span className={msg === 'Saved' ? 'muted' : 'error'}>{msg}</span>}</div>
    </form>
  );
}

function AddPayment({ dealId, fee, onDone }: { dealId: string; fee: number | null; onDone: () => void }) {
  const [f, setF] = useState({ service_month: '', amount_collected_gbp: fee?.toString() ?? '', collected_on: '', invoice_ref: '' });
  const [err, setErr] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from('payments').insert(clean({ ...f, deal_id: dealId, service_month: `${f.service_month}-01` }));
    if (error) setErr(error.message);
    else { setF({ ...f, service_month: '', collected_on: '', invoice_ref: '' }); setErr(null); onDone(); }
  }
  return (
    <form className="card form-grid" onSubmit={save}>
      <label>Month the retainer covers<input type="month" required value={f.service_month} onChange={(e) => setF({ ...f, service_month: e.target.value })} /></label>
      <label>Amount collected (£, mgmt fee only)<input type="number" step="0.01" required value={f.amount_collected_gbp} onChange={(e) => setF({ ...f, amount_collected_gbp: e.target.value })} /></label>
      <label>Date client collected it<input type="date" required value={f.collected_on} onChange={(e) => setF({ ...f, collected_on: e.target.value })} /></label>
      <label>Invoice ref<input value={f.invoice_ref} onChange={(e) => setF({ ...f, invoice_ref: e.target.value })} /></label>
      <div><button type="submit">Record payment</button></div>
      {err && <p className="error">{err}</p>}
    </form>
  );
}
