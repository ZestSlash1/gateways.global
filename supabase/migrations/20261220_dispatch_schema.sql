-- Apply before the browser-role grants. Additive and repeatable on the Dec 20
-- baseline. Unique indexes intentionally fail on conflicts rather than choosing
-- an owner for a device token or silently throwing away a DMARC report.
create table if not exists public.domain_onboarding_steps (
  domain text not null references public.sending_domains(domain) on delete cascade,
  step text not null,
  status text not null default 'pending' check (status in ('pending','running','done','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (domain, step)
);
alter table public.domain_onboarding_steps add column if not exists evidence jsonb not null default '{}'::jsonb;
alter table public.domain_onboarding_steps enable row level security;
revoke all on public.domain_onboarding_steps from public, anon, authenticated;
grant select, insert, update, delete on public.domain_onboarding_steps to service_role;

create unique index if not exists dmarc_report_identity
  on public.dmarc_reports(domain, org_name, report_id);
create index if not exists dmarc_reporting_period on public.dmarc_reports(domain, date_end);
create unique index if not exists mobile_devices_token_owner on public.mobile_devices(push_token);

alter table public.mailboxes
  add column if not exists archived_at timestamptz,
  add column if not exists updated_at timestamptz default now();
alter table public.blast_queue
  add column if not exists replied_at timestamptz,
  add column if not exists complained_at timestamptz;
alter table public.campaigns add column if not exists complaint_count integer not null default 0;
alter table public.agent_action_proposals
  add column if not exists thread_id text,
  add column if not exists rationale text;
alter table public.domain_settings add column if not exists throttling jsonb;
alter table public.fleet_missions
  add column if not exists subject text,
  add column if not exists body_html text,
  add column if not exists ai_prompt text,
  add column if not exists ai_fallback_text text,
  add column if not exists campaign_id uuid,
  add column if not exists audit_started_at timestamptz,
  add column if not exists sent_count integer not null default 0,
  add column if not exists bounced_count integer not null default 0,
  add column if not exists complaint_count integer not null default 0;
alter table public.fleet_mission_leads add column if not exists queue_order integer;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = 'public.fleet_missions'::regclass
    and conname = 'fleet_missions_dot_id_fkey'
  ) then
    alter table public.fleet_missions add constraint fleet_missions_dot_id_fkey
      foreign key(dot_id) references public.fleet_agents(dot_id) on update cascade on delete restrict;
  end if;
end $$;

create index if not exists mission_leads_by_email on public.fleet_mission_leads(lead_email);
create index if not exists leads_domain_created_id on public.leads(domain, created_at desc, id);
create index if not exists suppression_by_email on public.suppression_list(email, id);
create index if not exists queue_by_campaign_status_created on public.blast_queue(campaign_id, status, created_at, id);
create index if not exists send_stats_history on public.send_stats(domain, created_at, id);
notify pgrst, 'reload schema';
