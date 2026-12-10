import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../auth';
import { useQuery } from '../useQuery';
import { useClients } from '../clients';
import { ClientFilter } from '../ClientFilter';
import { day, money, month, today } from '../format';
import type { PaymentCommission } from '../types';
import { Stat } from './Pipeline';

export default function Commissions() {
  const { data: clients } = useClients();
  const [clientId, setClientId] = useState('');
  const rows = useQuery<PaymentCommission[]>(() => {
    let q = supabase.from('payment_commissions').select('*').order('collected_on', { ascending: false });
    if (clientId) q = q.eq('client_id', clientId);
    return q;
  }, [clientId]);
  const all = rows.data ?? [];
  const earned = all.reduce((s, r) => s + Number(r.commission_due_gbp), 0);
  const paid = all.reduce((s, r) => s + Number(r.commission_paid_gbp ?? 0), 0);
  const overdue = all.filter(isOverdue).reduce((s, r) => s + owed(r), 0);

  return (
    <>
      <div className="toolbar">
        <h1>Commissions</h1>
        <ClientFilter clients={clients ?? []} value={clientId} onChange={setClientId} />
      </div>
      <div className="stats">
        <Stat label="Commission earned" value={money(earned)} />
        <Stat label="Paid" value={money(paid)} />
        <Stat label="Outstanding" value={money(earned - paid)} />
        <Stat label="Overdue (over 14 days)" value={money(overdue)} />
      </div>
      {rows.error && <p className="error">{rows.error}</p>}
      <PaymentsTable rows={all} onChange={rows.reload} showDeal />
    </>
  );
}

const owed = (r: PaymentCommission) => Number(r.commission_due_gbp) - Number(r.commission_paid_gbp ?? 0);
const isOverdue = (r: PaymentCommission) => owed(r) > 0 && r.commission_due_by < today();

export function PaymentsTable({ rows, onChange, showDeal }: { rows: PaymentCommission[]; onChange: () => void; showDeal: boolean }) {
  const { isAdmin } = useAuth();

  async function markPaid(r: PaymentCommission) {
    const amount = window.prompt('Commission amount received (£)', String(r.commission_due_gbp));
    if (amount == null) return;
    const { error } = await supabase.from('payments')
      .update({ commission_paid_gbp: Number(amount), commission_paid_on: today() }).eq('id', r.id);
    if (error) alert(error.message);
    onChange();
  }
  async function remove(r: PaymentCommission) {
    if (!window.confirm('Delete this payment record?')) return;
    const { error } = await supabase.from('payments').delete().eq('id', r.id);
    if (error) alert(error.message);
    onChange();
  }

  if (rows.length === 0) return <p className="muted">No payments recorded yet.</p>;
  return (
    <table>
      <thead>
        <tr>
          {showDeal && <th>Deal</th>}<th>Month</th><th>Invoice</th><th className="num">Collected</th><th>Collected on</th>
          <th className="num">Rate</th><th className="num">Commission</th><th>Due by</th><th>Paid</th>{isAdmin && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className={isOverdue(r) ? 'overdue' : ''}>
            {showDeal && <td><Link to={`/deals/${r.deal_id}`}>{r.deal_name}</Link></td>}
            <td>{month(r.service_month)}</td>
            <td>{r.invoice_ref ?? '—'}</td>
            <td className="num">{money(r.amount_collected_gbp)}</td>
            <td>{day(r.collected_on)}</td>
            <td className="num">{r.commission_rate}%</td>
            <td className="num">{r.in_commission_period ? money(r.commission_due_gbp) : <span className="muted" title="Outside the 12-month commission period">n/a</span>}</td>
            <td>{r.in_commission_period ? day(r.commission_due_by) : '—'}</td>
            <td>{r.commission_paid_on ? `${money(r.commission_paid_gbp)} on ${day(r.commission_paid_on)}` : isOverdue(r) ? <span className="error">Overdue</span> : '—'}</td>
            {isAdmin && (
              <td className="actions">
                {owed(r) > 0 && <button className="link" onClick={() => markPaid(r)}>Mark paid</button>}
                <button className="link danger" onClick={() => remove(r)}>Delete</button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
