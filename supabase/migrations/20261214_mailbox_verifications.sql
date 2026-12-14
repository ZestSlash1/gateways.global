-- Mailbox verification cache and bulk jobs (2026-12-14).
-- Additive only. Server routes use the service role; RLS is on with no
-- policies, so browser (anon/authenticated) clients can't read or write.

create table if not exists public.email_verifications (
  email            text primary key,
  verdict          text not null check (verdict in ('deliverable', 'undeliverable', 'risky', 'unknown')),
  provider_status  text not null,
  reason           text not null default '',
  provider         text not null,
  is_catch_all     boolean not null default false,
  is_disposable    boolean not null default false,
  is_role_account  boolean not null default false,
  checked_at       timestamptz not null default now()
);

create index if not exists email_verifications_verdict_idx on public.email_verifications (verdict);
create index if not exists email_verifications_checked_at_idx on public.email_verifications (checked_at);

create table if not exists public.email_verification_jobs (
  id                uuid primary key default gen_random_uuid(),
  provider          text not null,
  provider_task_id  text not null,
  label             text,
  email_hash        text not null,
  emails            text[] not null,
  status            text not null default 'running' check (status in ('running', 'completed', 'failed')),
  total             integer not null,
  checked           integer not null default 0,
  error             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  completed_at      timestamptz
);

create index if not exists email_verification_jobs_open_idx
  on public.email_verification_jobs (email_hash, status, created_at desc);

alter table public.email_verifications enable row level security;
alter table public.email_verification_jobs enable row level security;

revoke all on public.email_verifications from anon, authenticated;
revoke all on public.email_verification_jobs from anon, authenticated;
grant select, insert, update, delete on public.email_verifications to service_role;
grant select, insert, update, delete on public.email_verification_jobs to service_role;

-- Bulk lookup with the address list in the request body (PostgREST .in()
-- would put thousands of addresses in the URL).
create or replace function public.lookup_email_verifications(p_emails text[])
returns setof public.email_verifications
language sql
stable
security invoker
set search_path = public
as $$
  select * from public.email_verifications where email = any(p_emails)
$$;

revoke all on function public.lookup_email_verifications(text[]) from public, anon, authenticated;
grant execute on function public.lookup_email_verifications(text[]) to service_role;

notify pgrst, 'reload schema';
