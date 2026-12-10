export type Role = 'pending' | 'admin' | 'client';
export type Stage =
  | 'interested' | 'discovery_booked' | 'discovery_held' | 'proposal_sent'
  | 'negotiation' | 'closed_won' | 'closed_lost';
export type ExclusionStatus = 'cleared' | 'disputed' | 'on_exclusion_list';
export type Channel = 'email' | 'linkedin' | 'phone' | 'referral' | 'event' | 'inbound' | 'other';
export type ActivityType = 'email' | 'linkedin' | 'call' | 'meeting' | 'note';
export type Source = 'agency' | 'client';

export const STAGES: { id: Stage; label: string }[] = [
  { id: 'interested', label: 'Interested' },
  { id: 'discovery_booked', label: 'Discovery booked' },
  { id: 'discovery_held', label: 'Discovery held' },
  { id: 'proposal_sent', label: 'Proposal sent' },
  { id: 'negotiation', label: 'Negotiation' },
  { id: 'closed_won', label: 'Closed won' },
  { id: 'closed_lost', label: 'Closed lost' },
];
export const stageLabel = (s: Stage) => STAGES.find((x) => x.id === s)?.label ?? s;

export const EXCLUSION_LABEL: Record<ExclusionStatus, string> = {
  cleared: 'Cleared',
  disputed: 'Disputed',
  on_exclusion_list: "On client's exclusion list",
};
export const CHANNELS: Channel[] = ['email', 'linkedin', 'phone', 'referral', 'event', 'inbound', 'other'];
export const ACTIVITY_TYPES: ActivityType[] = ['email', 'linkedin', 'call', 'meeting', 'note'];

export interface Profile {
  id: string; email: string | null; full_name: string | null;
  role: Role; client_id: string | null;
}
export interface Client {
  id: string; name: string; founder_name: string | null; founder_email: string | null;
  default_commission_rate: number; commission_floor: number; commission_months: number;
  tail_months: number; objection_window_days: number;
  agreement_start: string | null; agreement_end: string | null; notes: string | null;
}
export interface Company {
  id: string; client_id: string; name: string; website: string | null; industry: string | null;
  outreach_channel: Channel | null; registered_at: string | null;
  exclusion_status: ExclusionStatus; exclusion_note: string | null; notes: string | null;
}
export interface Registration {
  company_id: string; client_id: string; name: string; registered_at: string | null;
  outreach_channel: Channel | null; exclusion_status: ExclusionStatus;
  objection_window_ends: string | null; protected_until: string | null; is_protected: boolean;
}
export interface Contact {
  id: string; company_id: string; full_name: string; job_title: string | null;
  email: string | null; phone: string | null; linkedin_url: string | null;
}
export interface Activity {
  id: string; company_id: string; contact_id: string | null; type: ActivityType;
  occurred_at: string; summary: string;
}
export interface Deal {
  id: string; company_id: string; client_id: string; primary_contact_id: string | null;
  name: string; stage: Stage; source: Source; lost_reason: string | null;
  monthly_fee_gbp: number | null; commission_rate: number | null;
  first_payment_date: string | null; expected_close_date: string | null;
  closed_at: string | null; notes: string | null; updated_at: string;
}
export interface DealSummary extends Deal {
  company_name: string; registered_at: string | null; exclusion_status: ExclusionStatus;
  commission_period_end: string | null; collected_to_date_gbp: number;
  commission_earned_gbp: number; commission_paid_gbp: number; commission_outstanding_gbp: number;
}
export interface PaymentCommission {
  id: string; deal_id: string; client_id: string; deal_name: string; invoice_ref: string | null;
  service_month: string; amount_collected_gbp: number; collected_on: string;
  commission_paid_on: string | null; commission_paid_gbp: number | null; notes: string | null;
  commission_rate: number; in_commission_period: boolean; commission_due_gbp: number;
  commission_due_by: string; commission_period_end: string | null;
}
export interface StageHistory {
  id: number; deal_id: string; from_stage: Stage | null; to_stage: Stage; changed_at: string;
}
