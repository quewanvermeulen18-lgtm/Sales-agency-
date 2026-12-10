# Sales CRM

A small CRM for a commission-only sales agency selling for UK paid media agencies.
Built on **Supabase** (Postgres, logins, row-level security) with a **Vite + React** front end
hosted as a static site on **Vercel**.

## What it does

| Area | What you get |
| --- | --- |
| Pipeline | One board with 7 stages: Interested, Discovery booked, Discovery held, Proposal sent, Negotiation, Closed won, Closed lost (a reason is required). Every stage change is logged. |
| Attribution | Each deal is marked **Sourced by us** or **Client sourced**, and shows the prospect's registration date and exclusion check. |
| Registration | A prospect is registered to us from its first logged outreach (email, LinkedIn, call or meeting; notes don't count). The Prospects page shows the objection window, the exclusion status (Cleared / Disputed / On client's exclusion list) and how long protection lasts (agreement end + tail months, default 6). |
| Commissions | Record each retainer payment the client actually collected (management fee only, no ad spend or VAT). Commission = rate × amount, only for service months inside the commission period (12 months from the first payment month). Due 14 days after the client collects; overdue rows turn red. |
| Client founder login | A founder gets a view-only login that shows only their own agency's pipeline, prospects, outreach log and commissions. This is enforced in the database, not just hidden in the UI. |

Rates are per client: default 20%, floor 15%. The database refuses a deal rate below the client's floor.

## One-time setup (about 20 minutes, free)

### 1. Supabase (database + logins)
1. Create a free account at supabase.com and a new project. Pick the **London (eu-west-2)** region, since you'll store UK contacts' personal data.
2. Open **SQL Editor**, paste the whole of `supabase/migrations/0001_init.sql`, and run it.
3. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". You'll add users yourself.
4. **Authentication → Users → Add user**: create your own user with a password.
5. In **SQL Editor**, make yourself admin (use your email):
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
6. **Project Settings → API**: copy the Project URL and the anon / publishable key.

Note: free Supabase projects pause after about a week with no activity. Open the dashboard and press Restore if that happens; data is kept.

### 2. Vercel (website)
1. Sign in at vercel.com with GitHub and **Add New → Project**, choosing this repository.
2. Set **Root Directory** to `crm`. Framework preset: Vite.
3. Add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with the values from step 1.6.
4. Deploy. In Supabase **Authentication → URL Configuration**, set the Site URL to your Vercel address (needed for password reset emails).

Vercel's free Hobby plan is meant for non-commercial use. If that becomes a problem, the same `crm` folder deploys unchanged to Cloudflare Pages or Netlify (build command `npm run build`, output `dist`; `public/_redirects` is already there for Netlify/Cloudflare).

### 3. Give a client founder a view-only login
1. In the app, **Clients → Add client** with their terms (rate, floor, commission months, tail months).
2. In Supabase, **Authentication → Users → Add user** with the founder's email and a temporary password; send it to them.
3. In the app, **Users**: set their role to **Client (view only)** and pick their agency.

## Day to day
- **Prospects → Add prospect**, then log every outreach on the prospect's page. The first one sets the registration date, which is your attribution evidence.
- When a client objects within the objection window, set the exclusion check to Disputed or On client's exclusion list on the prospect page.
- **Pipeline → New deal** once a prospect is interested; move it through stages from the card.
- When the deal is won, set the first payment date on the deal page and record each collected retainer payment. Mark commission paid when the client pays you.

## Local development
```bash
cd crm
cp .env.example .env   # fill in your Supabase URL and key
npm install
npm run dev
```

## Tests
`supabase/tests/` checks the database rules on plain Postgres 16, with a stub of Supabase's `auth` schema:
```bash
createdb crmtest
cat supabase/tests/supabase_stub.sql supabase/migrations/0001_init.sql supabase/tests/rls_test.sql | psql -v ON_ERROR_STOP=1 crmtest
```
It covers: registration from first outreach, rate floor, 12-month commission window, closed-lost reason, founders only seeing their own agency, founders unable to write, pending users seeing nothing, anonymous access blocked.

`e2e_smoke.cjs` and `mock_auth_proxy.mjs` are the browser smoke test used during development (PostgREST + a mock login server in front of the same database).
