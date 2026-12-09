-- Shared storage for the Road to January 6 Gantt chart.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.

create table if not exists public.plans (
  id         text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.plans enable row level security;

-- The page talks to Supabase with the public anon/publishable key, so these
-- policies let anyone who has the page read and edit the plan. The password
-- screen in the page is only a soft gate; don't store anything sensitive.
-- For real access control, switch to Supabase Auth (e.g. magic-link sign-in
-- for team emails) and scope these policies to `authenticated` instead.
drop policy if exists "plans read"   on public.plans;
drop policy if exists "plans insert" on public.plans;
drop policy if exists "plans update" on public.plans;
-- Scoped to the single plan row the page uses (PLAN_ID in index.html); no deletes.
create policy "plans read"   on public.plans for select to anon using (id = 'jan6');
create policy "plans insert" on public.plans for insert to anon with check (id = 'jan6');
create policy "plans update" on public.plans for update to anon using (id = 'jan6') with check (id = 'jan6');

grant select, insert, update on public.plans to anon;
revoke delete, truncate on public.plans from anon;
