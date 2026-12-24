-- The browser uses the signed-in JWT through the same-origin data route.
-- No service-role key or session token is returned to browser JavaScript.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('alter table public.%I enable row level security',t);
  end loop;
  foreach t in array array['send_stats','mailboxes','mailbox_warmup','campaigns','leads','email_replies',
    'audit_log','domain_settings','message_templates','suppression_list','automation_runs','sending_domains'] loop
    execute format('drop policy if exists dispatch_operators on public.%I',t);
    execute format($p$create policy dispatch_operators on public.%I to authenticated
      using ((select current_setting('request.jwt.claims',true)::jsonb #>> '{app_metadata,role}') in ('admin','operator'))
      with check ((select current_setting('request.jwt.claims',true)::jsonb #>> '{app_metadata,role}') in ('admin','operator'))$p$,t);
  end loop;
end $$;
grant select on public.send_stats, public.mailbox_warmup, public.campaigns, public.leads, public.email_replies,
 public.audit_log,public.domain_settings,public.message_templates,public.suppression_list,public.automation_runs,public.sending_domains to authenticated;
grant select(id, domain, email, provider, warmup_stage, daily_limit, sent_today, health_score, status, created_at, archived_at),
 insert(domain,email,provider,warmup_stage,daily_limit,status,health_score) on public.mailboxes to authenticated;
grant insert on public.campaigns, public.audit_log to authenticated;
grant insert,update,delete on public.leads,public.message_templates to authenticated;
grant insert,update on public.domain_settings to authenticated;
notify pgrst,'reload schema';
