create table if not exists public.mailbox_invitations (
  email text primary key,
  invitation text unique not null,
  proof text unique,
  created_at timestamptz not null default now(),
  requested_at timestamptz,
  used_at timestamptz
);
alter table public.mailbox_invitations enable row level security;
revoke all on public.mailbox_invitations from public,anon,authenticated;
grant select,insert,update,delete on public.mailbox_invitations to service_role;

create index if not exists bounced_recipient_lookup on public.blast_queue(lower(trim(recipient_email)))
  where status='bounced' or complained_at is not null;
create or replace function public.verification_history(p_emails text[])
returns table(email text, source text)
language sql stable security invoker set search_path = pg_catalog, public as $$
  with matches as (
    select lower(trim(s.email)) address, case when s.reason='hard_bounce' then 2 else 1 end priority
      from public.suppression_list s where lower(trim(s.email))=any(p_emails)
    union all
    select lower(trim(b.recipient_email)), case when b.complained_at is not null then 1 else 2 end
      from public.blast_queue b where (b.status='bounced' or b.complained_at is not null)
        and lower(trim(b.recipient_email))=any(p_emails)
    union all
    select lower(trim(r.from_email)), 3 from public.email_replies r where lower(trim(r.from_email))=any(p_emails)
    union all
    select lower(trim(l.email)), case when l.status='active' then 4 else 1 end
      from public.leads l where lower(trim(l.email))=any(p_emails)
  )
  select address, case min(priority) when 1 then 'suppressed' when 2 then 'bounce' when 3 then 'reply' else 'lead' end
    from matches group by address order by address
$$;
revoke all on function public.verification_history(text[]) from public,anon,authenticated;
grant execute on function public.verification_history(text[]) to service_role;

create or replace function public.confirm_mailbox(p_invitation text, p_proof text)
returns boolean language plpgsql security invoker set search_path = pg_catalog,public as $$
declare address text;
begin
  update public.mailbox_invitations set used_at=now(),proof=null
    where invitation=p_invitation and proof=p_proof and used_at is null
      and requested_at > now()-interval '15 minutes' returning email into address;
  if address is null then return false; end if;
  if exists (select 1 from public.verification_history(array[address]) where source <> 'lead') then return false; end if;
  perform public.save_verification_results(jsonb_build_array(jsonb_build_object(
    'email',address,'verdict','deliverable','provider','owner','provider_status','owner_confirmed',
    'reason','Owner confirmed by email code','checked_at',now(),'is_disposable',false,'is_role_account',false,'is_catch_all',false)));
  return true;
end $$;
revoke all on function public.confirm_mailbox(text,text) from public,anon,authenticated;
grant execute on function public.confirm_mailbox(text,text) to service_role;
notify pgrst,'reload schema';

-- Single row per key even when the same address was suppressed across domains.
create or replace function public.suppression_batch(p_emails text[])
returns table(email text, reason text) language sql stable security invoker set search_path = pg_catalog, public as $$
  select lower(trim(s.email)), min(s.reason)
  from public.suppression_list s where lower(trim(s.email)) = any(p_emails)
  group by lower(trim(s.email))
$$;
revoke all on function public.suppression_batch(text[]) from public,anon,authenticated;
grant execute on function public.suppression_batch(text[]) to service_role;
notify pgrst,'reload schema';
