-- Run after supabase_stub.sql and the migrations. Any failed assert aborts.
\set ON_ERROR_STOP on
begin;
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','admin@x.test'),
 ('00000000-0000-0000-0000-00000000000b','founder1@x.test'),
 ('00000000-0000-0000-0000-00000000000c','founder2@x.test'),
 ('00000000-0000-0000-0000-00000000000d','random@x.test');
insert into clients (id,name) values
 ('10000000-0000-0000-0000-000000000001','Agency One'),
 ('10000000-0000-0000-0000-000000000002','Agency Two');
update profiles set role='admin' where id='00000000-0000-0000-0000-00000000000a';
update profiles set role='client', client_id='10000000-0000-0000-0000-000000000001' where id='00000000-0000-0000-0000-00000000000b';
update profiles set role='client', client_id='10000000-0000-0000-0000-000000000002' where id='00000000-0000-0000-0000-00000000000c';

-- Act as admin
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into companies (id, client_id, name) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Prospect A'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Prospect B');
insert into activities (company_id, type, occurred_at, summary) values
 ('20000000-0000-0000-0000-000000000001','note','2026-11-01','research note'),
 ('20000000-0000-0000-0000-000000000001','email','2026-11-03','first email'),
 ('20000000-0000-0000-0000-000000000001','call','2026-11-10','call');
do $$ begin
  assert (select registered_at::date from companies where name='Prospect A') = '2026-11-03', 'registration = first outreach, not note';
end $$;

insert into deals (id, company_id, client_id, name, monthly_fee_gbp, first_payment_date)
values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-000000000002', -- wrong client on purpose: trigger corrects it
        'Prospect A retainer', 3000, '2026-12-15');
do $$ begin
  assert (select client_id from deals where name='Prospect A retainer') = '10000000-0000-0000-0000-000000000001', 'client forced from company';
  assert (select commission_rate from deals where name='Prospect A retainer') = 20, 'default rate 20';
end $$;

-- Rate below floor rejected
do $$ begin
  begin
    update deals set commission_rate = 10 where name='Prospect A retainer';
    raise exception 'floor not enforced';
  exception when others then
    if sqlerrm = 'floor not enforced' then raise; end if;
  end;
end $$;

update deals set stage='closed_won' where name='Prospect A retainer';
-- Payments: inside window (Dec 2026, Nov 2027), outside (Dec 2027)
insert into payments (deal_id, service_month, amount_collected_gbp, collected_on, commission_paid_gbp) values
 ('30000000-0000-0000-0000-000000000001','2026-12-01',3000,'2026-12-05',600),
 ('30000000-0000-0000-0000-000000000001','2027-11-01',3000,'2027-11-05',null),
 ('30000000-0000-0000-0000-000000000001','2027-12-01',3000,'2027-12-05',null);
do $$ begin
  assert (select array_agg(commission_due_gbp order by service_month) from payment_commissions) = array[600.00,600.00,0.00]::numeric[], 'commission only inside 12 months';
  assert (select commission_outstanding_gbp from deal_summary) = 600, 'outstanding';
  assert (select commission_period_end from deal_summary) = '2027-11-30', 'period end';
  assert (select count(*) from deal_stage_history) = 2, 'stage history';
end $$;

-- Closed lost needs a reason
do $$ begin
  begin
    insert into deals (company_id, client_id, name, stage) values
      ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','B','closed_lost');
    raise exception 'reason not enforced';
  exception when check_violation then null;
  end;
end $$;
insert into deals (company_id, client_id, name) values
  ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Prospect B retainer');

-- Founder 1: sees only own client's data, cannot write
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from deals) = 1, 'founder1 sees 1 deal';
  assert (select count(*) from companies) = 1, 'founder1 sees 1 company';
  assert (select count(*) from clients) = 1, 'founder1 sees own client';
  assert (select count(*) from payment_commissions) = 3, 'founder1 sees payments';
  assert (select count(*) from deal_summary) = 1, 'founder1 summary';
  assert (select count(*) from profiles) = 1, 'founder1 sees own profile only';
end $$;
update deals set stage='closed_lost', lost_reason='x';
do $$ begin
  assert (select stage from deals) = 'closed_won', 'founder cannot update';
end $$;
do $$ begin
  begin
    insert into payments (deal_id, service_month, amount_collected_gbp, collected_on)
      values ('30000000-0000-0000-0000-000000000001','2027-01-01',1,'2027-01-01');
    raise exception 'founder insert allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    update profiles set role='admin' where id = auth.uid();
    assert (select role from profiles where id = auth.uid()) = 'client', 'self-promote blocked';
  end;
end $$;

-- Founder 2 sees only their deal
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  assert (select count(*) from deals) = 1 and (select name from deals) = 'Prospect B retainer', 'founder2 isolation';
  assert (select count(*) from payments) = 0, 'founder2 no payments';
end $$;

-- Pending user sees nothing
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000d';
do $$ begin
  assert (select count(*) from deals) = 0 and (select count(*) from clients) = 0, 'pending sees nothing';
end $$;

-- Anonymous: no table privileges
reset request.jwt.claim.sub;
set local role anon;
do $$ begin
  begin
    perform 1 from deals;
    raise exception 'anon read allowed';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
\echo ALL RLS TESTS PASSED
