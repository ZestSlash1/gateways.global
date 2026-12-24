alter table public.email_verification_jobs
  drop constraint if exists email_verification_jobs_status_check,
  add constraint email_verification_jobs_status_check check (status in ('submitting','running','paused','cancelled','completed','failed')),
  add column if not exists telemetry jsonb;

create unique index if not exists verification_active_list_idx on public.email_verification_jobs(email_hash)
  where status in ('submitting','running','paused');
create index if not exists reply_by_address on public.email_replies(lower(trim(from_email)));
create index if not exists lead_by_address on public.leads(lower(trim(email)));
create index if not exists suppressed_by_address on public.suppression_list(lower(trim(email)));

-- Canonical exclusions. A CRM record never certifies a mailbox. Prioritize a
-- suppression or response over any fresh positive result across workspaces.
create or replace function public.verification_history(p_emails text[])
returns table(email text, source text)
language sql stable security invoker set search_path = pg_catalog, public as $$
  with matches as (
    select lower(trim(s.email)) address, 1 priority from public.suppression_list s where lower(trim(s.email))=any(p_emails)
    union all
    select lower(trim(r.from_email)), 2 from public.email_replies r where lower(trim(r.from_email))=any(p_emails)
    union all
    select lower(trim(l.email)), case when l.status='active' then 3 else 1 end
      from public.leads l where lower(trim(l.email))=any(p_emails)
  )
  select address, case min(priority) when 1 then 'suppressed' when 2 then 'reply' else 'lead' end
  from matches group by address order by address
$$;
revoke all on function public.verification_history(text[]) from public,anon,authenticated;
grant execute on function public.verification_history(text[]) to service_role;

-- The completed handoff job is the sole historical job with verified coverage.
update public.email_verification_jobs j set telemetry = (
 select jsonb_build_object('deliverable',count(*) filter(where verdict='deliverable'),
  'risky',count(*) filter(where verdict='risky'),'undeliverable',count(*) filter(where verdict='undeliverable'),
  'overQuota',count(*) filter(where provider_status in ('smtp_452_4.2.2','smtp_552_5.2.2')),
  'unknown',count(*) filter(where verdict='unknown'),'uncheckable',0)
 from public.email_verifications where email=any(j.emails)
) where provider_task_id='2c099735-e132-419b-8333-feaa70efd5f6' and status='completed' and telemetry is null;

-- Concurrent reconciliations and stale responses cannot overwrite newer evidence.
create or replace function public.save_verification_results(p_rows jsonb)
returns void language sql security invoker set search_path = pg_catalog, public as $$
  insert into public.email_verifications as v
   (email,verdict,provider_status,reason,provider,is_catch_all,is_disposable,is_role_account,checked_at)
  select email,verdict,provider_status,reason,provider,is_catch_all,is_disposable,is_role_account,checked_at
  from jsonb_populate_recordset(null::public.email_verifications,p_rows)
  where provider_status <> 'dns_error'
  on conflict (email) do update set
    verdict=excluded.verdict, provider_status=excluded.provider_status, reason=excluded.reason,
    provider=excluded.provider, is_catch_all=excluded.is_catch_all, is_disposable=excluded.is_disposable,
    is_role_account=excluded.is_role_account, checked_at=excluded.checked_at
  where v.checked_at < excluded.checked_at or v.provider_status='dns_error'
$$;
revoke all on function public.save_verification_results(jsonb) from public,anon,authenticated;
grant execute on function public.save_verification_results(jsonb) to service_role;
notify pgrst,'reload schema';
