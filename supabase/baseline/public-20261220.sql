--
-- PostgreSQL database dump
--

\restrict DispatchBaseline20261220

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: email_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verifications (
    email text NOT NULL,
    verdict text NOT NULL,
    provider_status text NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    provider text NOT NULL,
    is_catch_all boolean DEFAULT false NOT NULL,
    is_disposable boolean DEFAULT false NOT NULL,
    is_role_account boolean DEFAULT false NOT NULL,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_verifications_verdict_check CHECK ((verdict = ANY (ARRAY['deliverable'::text, 'undeliverable'::text, 'risky'::text, 'unknown'::text])))
);


--
-- Name: lookup_email_verifications(text[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.lookup_email_verifications(p_emails text[]) RETURNS SETOF public.email_verifications
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select * from public.email_verifications where email = any(p_emails)
$$;


--
-- Name: agent_action_proposals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.agent_action_proposals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dot_id text,
    dot_name text,
    action_type text,
    payload jsonb DEFAULT '{}'::jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    decided_by text,
    decided_at timestamp with time zone,
    result jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    actor text NOT NULL,
    action text NOT NULL,
    campaign_id uuid,
    detail jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: automation_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.automation_runs (
    job_id text NOT NULL,
    job_name text NOT NULL,
    last_run_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'ok'::text NOT NULL,
    detail jsonb
);


--
-- Name: blast_queue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blast_queue (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid,
    recipient_email text NOT NULL,
    recipient_data jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    assigned_mailbox text,
    error_message text,
    sent_at timestamp with time zone,
    opened_at timestamp with time zone,
    clicked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT blast_queue_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'sent'::text, 'bounced'::text, 'failed'::text, 'opened'::text, 'clicked'::text])))
);


--
-- Name: campaigns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.campaigns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    name text NOT NULL,
    subject text NOT NULL,
    body_template text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    total_leads integer DEFAULT 0 NOT NULL,
    sent_count integer DEFAULT 0 NOT NULL,
    delivered_count integer DEFAULT 0 NOT NULL,
    opened_count integer DEFAULT 0 NOT NULL,
    clicked_count integer DEFAULT 0 NOT NULL,
    replied_count integer DEFAULT 0 NOT NULL,
    bounced_count integer DEFAULT 0 NOT NULL,
    throttling jsonb DEFAULT '{"maxPerHour": 180, "maxDelaySeconds": 45, "minDelaySeconds": 20, "selectedMailboxes": []}'::jsonb NOT NULL,
    ramp_day integer DEFAULT 1,
    daily_target integer DEFAULT 50,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT campaigns_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'running'::text, 'paused'::text, 'completed'::text])))
);


--
-- Name: dmarc_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dmarc_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    report_id text,
    org_name text,
    date_begin timestamp with time zone,
    date_end timestamp with time zone,
    total_count integer DEFAULT 0 NOT NULL,
    pass_count integer DEFAULT 0 NOT NULL,
    fail_count integer DEFAULT 0 NOT NULL,
    raw_summary jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: domain_postmaster_metrics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.domain_postmaster_metrics (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    reputation text DEFAULT 'UNKNOWN'::text NOT NULL,
    spam_rate double precision,
    spf_rate double precision,
    dkim_rate double precision,
    dmarc_rate double precision,
    verification_txt text,
    recorded_at timestamp with time zone DEFAULT now(),
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: domain_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.domain_settings (
    domain text NOT NULL,
    business_name text NOT NULL,
    mailing_address text NOT NULL,
    unsubscribe_url text NOT NULL,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: email_replies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_replies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mailbox text NOT NULL,
    from_email text NOT NULL,
    subject text,
    snippet text,
    kind text DEFAULT 'reply'::text,
    campaign_id uuid,
    message_id text,
    received_at timestamp with time zone DEFAULT now(),
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: email_verification_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verification_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider text NOT NULL,
    provider_task_id text NOT NULL,
    label text,
    email_hash text NOT NULL,
    emails text[] NOT NULL,
    status text DEFAULT 'running'::text NOT NULL,
    total integer NOT NULL,
    checked integer DEFAULT 0 NOT NULL,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT email_verification_jobs_status_check CHECK ((status = ANY (ARRAY['running'::text, 'completed'::text, 'failed'::text])))
);


--
-- Name: fleet_agents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_agents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dot_id text NOT NULL,
    display_name text NOT NULL,
    title text,
    signature_html text,
    mailbox_id uuid,
    is_active boolean DEFAULT true NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: fleet_mission_leads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_mission_leads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    mission_id uuid,
    lead_email text NOT NULL,
    esp_provider text,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: fleet_missions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fleet_missions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dot_id text NOT NULL,
    title text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    target_lead_count integer DEFAULT 0 NOT NULL,
    completed_at timestamp with time zone,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: inbox_placement_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inbox_placement_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id text NOT NULL,
    seed_account_id uuid,
    provider text NOT NULL,
    landed_in text NOT NULL,
    gmail_category text,
    message_id text,
    sending_mailbox text,
    sent_at timestamp with time zone DEFAULT now(),
    checked_at timestamp with time zone,
    CONSTRAINT inbox_placement_results_landed_in_check CHECK ((landed_in = ANY (ARRAY['inbox'::text, 'spam'::text, 'not_found'::text, 'pending'::text])))
);


--
-- Name: ip_reputation_checks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ip_reputation_checks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ip_id uuid,
    checked_at timestamp with time zone DEFAULT now(),
    listed boolean NOT NULL,
    listings jsonb NOT NULL
);


--
-- Name: leads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leads (
    id text NOT NULL,
    domain text NOT NULL,
    email text NOT NULL,
    first_name text DEFAULT ''::text NOT NULL,
    last_name text DEFAULT ''::text NOT NULL,
    company text DEFAULT ''::text NOT NULL,
    phone text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    score integer DEFAULT 0 NOT NULL,
    custom_fields jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    CONSTRAINT leads_status_check CHECK ((status = ANY (ARRAY['active'::text, 'unsubscribed'::text, 'bounced'::text, 'callback-requested'::text])))
);


--
-- Name: mailbox_warmup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mailbox_warmup (
    mailbox text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ramp_day integer DEFAULT 1 NOT NULL,
    daily_cap integer DEFAULT 20 NOT NULL,
    target_cap integer DEFAULT 150 NOT NULL,
    sent_today integer DEFAULT 0 NOT NULL,
    bounces_today integer DEFAULT 0 NOT NULL,
    complaints_today integer DEFAULT 0 NOT NULL,
    bounces_yesterday integer DEFAULT 0 NOT NULL,
    complaints_yesterday integer DEFAULT 0 NOT NULL,
    sent_yesterday integer DEFAULT 0 NOT NULL,
    consecutive_clean_days integer DEFAULT 0 NOT NULL,
    last_sent_date date,
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: mailboxes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mailboxes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    email text NOT NULL,
    provider text DEFAULT 'Custom SMTP'::text NOT NULL,
    warmup_stage text DEFAULT 'Day 1'::text NOT NULL,
    daily_limit integer DEFAULT 20 NOT NULL,
    sent_today integer DEFAULT 0 NOT NULL,
    health_score integer DEFAULT 100 NOT NULL,
    status text DEFAULT 'warming'::text NOT NULL,
    smtp_password text,
    sending_ip_id uuid,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT mailboxes_status_check CHECK ((status = ANY (ARRAY['active'::text, 'warming'::text, 'paused'::text])))
);


--
-- Name: message_templates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    name text NOT NULL,
    subject text NOT NULL,
    body_template text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: mobile_devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mobile_devices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id text NOT NULL,
    push_token text NOT NULL,
    platform text,
    device_name text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: seed_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seed_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider text NOT NULL,
    email text NOT NULL,
    imap_host text NOT NULL,
    imap_port integer DEFAULT 993 NOT NULL,
    credential_ref text DEFAULT 'db'::text NOT NULL,
    app_password text,
    auth_type text DEFAULT 'password'::text,
    oauth_token text,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: send_stats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.send_stats (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    sent_count integer DEFAULT 0 NOT NULL,
    delivered_count integer DEFAULT 0 NOT NULL,
    bounced_count integer DEFAULT 0 NOT NULL,
    opened_count integer DEFAULT 0 NOT NULL,
    clicked_count integer DEFAULT 0 NOT NULL,
    replied_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: sending_domains; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sending_domains (
    domain text NOT NULL,
    state text DEFAULT 'onboarding'::text NOT NULL,
    daily_cap integer DEFAULT 0 NOT NULL,
    ceiling_cap integer DEFAULT 150 NOT NULL,
    consecutive_clean_days integer DEFAULT 0 NOT NULL,
    aging_days integer DEFAULT 7 NOT NULL,
    aging_started_at timestamp with time zone,
    approved_at timestamp with time zone,
    approved_by text,
    last_advanced_on date,
    notes text,
    link_host_ready boolean DEFAULT false NOT NULL,
    cap_mode text DEFAULT 'auto'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: sending_ips; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sending_ips (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ip_address inet NOT NULL,
    label text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: suppression_list; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppression_list (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    domain text NOT NULL,
    email text NOT NULL,
    reason text NOT NULL,
    campaign_id uuid,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT suppression_list_reason_check CHECK ((reason = ANY (ARRAY['hard_bounce'::text, 'complaint'::text, 'unsubscribe'::text, 'manual'::text])))
);


--
-- Name: agent_action_proposals agent_action_proposals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.agent_action_proposals
    ADD CONSTRAINT agent_action_proposals_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: automation_runs automation_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.automation_runs
    ADD CONSTRAINT automation_runs_pkey PRIMARY KEY (job_id);


--
-- Name: blast_queue blast_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blast_queue
    ADD CONSTRAINT blast_queue_pkey PRIMARY KEY (id);


--
-- Name: campaigns campaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.campaigns
    ADD CONSTRAINT campaigns_pkey PRIMARY KEY (id);


--
-- Name: dmarc_reports dmarc_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dmarc_reports
    ADD CONSTRAINT dmarc_reports_pkey PRIMARY KEY (id);


--
-- Name: domain_postmaster_metrics domain_postmaster_metrics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.domain_postmaster_metrics
    ADD CONSTRAINT domain_postmaster_metrics_pkey PRIMARY KEY (id);


--
-- Name: domain_settings domain_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.domain_settings
    ADD CONSTRAINT domain_settings_pkey PRIMARY KEY (domain);


--
-- Name: email_replies email_replies_message_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_replies
    ADD CONSTRAINT email_replies_message_id_key UNIQUE (message_id);


--
-- Name: email_replies email_replies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_replies
    ADD CONSTRAINT email_replies_pkey PRIMARY KEY (id);


--
-- Name: email_verification_jobs email_verification_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_jobs
    ADD CONSTRAINT email_verification_jobs_pkey PRIMARY KEY (id);


--
-- Name: email_verifications email_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verifications
    ADD CONSTRAINT email_verifications_pkey PRIMARY KEY (email);


--
-- Name: fleet_agents fleet_agents_dot_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_agents
    ADD CONSTRAINT fleet_agents_dot_id_key UNIQUE (dot_id);


--
-- Name: fleet_agents fleet_agents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_agents
    ADD CONSTRAINT fleet_agents_pkey PRIMARY KEY (id);


--
-- Name: fleet_mission_leads fleet_mission_leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_mission_leads
    ADD CONSTRAINT fleet_mission_leads_pkey PRIMARY KEY (id);


--
-- Name: fleet_missions fleet_missions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_missions
    ADD CONSTRAINT fleet_missions_pkey PRIMARY KEY (id);


--
-- Name: inbox_placement_results inbox_placement_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_placement_results
    ADD CONSTRAINT inbox_placement_results_pkey PRIMARY KEY (id);


--
-- Name: ip_reputation_checks ip_reputation_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ip_reputation_checks
    ADD CONSTRAINT ip_reputation_checks_pkey PRIMARY KEY (id);


--
-- Name: leads leads_domain_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_domain_email_key UNIQUE (domain, email);


--
-- Name: leads leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_pkey PRIMARY KEY (id);


--
-- Name: mailbox_warmup mailbox_warmup_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mailbox_warmup
    ADD CONSTRAINT mailbox_warmup_pkey PRIMARY KEY (mailbox);


--
-- Name: mailboxes mailboxes_domain_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mailboxes
    ADD CONSTRAINT mailboxes_domain_email_key UNIQUE (domain, email);


--
-- Name: mailboxes mailboxes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mailboxes
    ADD CONSTRAINT mailboxes_pkey PRIMARY KEY (id);


--
-- Name: message_templates message_templates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message_templates
    ADD CONSTRAINT message_templates_pkey PRIMARY KEY (id);


--
-- Name: mobile_devices mobile_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mobile_devices
    ADD CONSTRAINT mobile_devices_pkey PRIMARY KEY (id);


--
-- Name: mobile_devices mobile_devices_user_id_push_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mobile_devices
    ADD CONSTRAINT mobile_devices_user_id_push_token_key UNIQUE (user_id, push_token);


--
-- Name: seed_accounts seed_accounts_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seed_accounts
    ADD CONSTRAINT seed_accounts_email_key UNIQUE (email);


--
-- Name: seed_accounts seed_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seed_accounts
    ADD CONSTRAINT seed_accounts_pkey PRIMARY KEY (id);


--
-- Name: send_stats send_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.send_stats
    ADD CONSTRAINT send_stats_pkey PRIMARY KEY (id);


--
-- Name: sending_domains sending_domains_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sending_domains
    ADD CONSTRAINT sending_domains_pkey PRIMARY KEY (domain);


--
-- Name: sending_ips sending_ips_ip_address_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sending_ips
    ADD CONSTRAINT sending_ips_ip_address_key UNIQUE (ip_address);


--
-- Name: sending_ips sending_ips_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sending_ips
    ADD CONSTRAINT sending_ips_pkey PRIMARY KEY (id);


--
-- Name: suppression_list suppression_list_domain_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppression_list
    ADD CONSTRAINT suppression_list_domain_email_key UNIQUE (domain, email);


--
-- Name: suppression_list suppression_list_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppression_list
    ADD CONSTRAINT suppression_list_pkey PRIMARY KEY (id);


--
-- Name: email_verification_jobs_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_jobs_open_idx ON public.email_verification_jobs USING btree (email_hash, status, created_at DESC);


--
-- Name: email_verifications_checked_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verifications_checked_at_idx ON public.email_verifications USING btree (checked_at);


--
-- Name: email_verifications_verdict_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verifications_verdict_idx ON public.email_verifications USING btree (verdict);


--
-- Name: idx_audit_log_campaign_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_log_campaign_created ON public.audit_log USING btree (campaign_id, created_at);


--
-- Name: idx_automation_runs_last_run; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_automation_runs_last_run ON public.automation_runs USING btree (last_run_at DESC);


--
-- Name: idx_blast_queue_campaign_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_blast_queue_campaign_status ON public.blast_queue USING btree (campaign_id, status);


--
-- Name: idx_campaigns_domain; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_campaigns_domain ON public.campaigns USING btree (domain);


--
-- Name: idx_inbox_placement_campaign; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inbox_placement_campaign ON public.inbox_placement_results USING btree (campaign_id);


--
-- Name: idx_ip_reputation_checks_ip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ip_reputation_checks_ip ON public.ip_reputation_checks USING btree (ip_id, checked_at DESC);


--
-- Name: idx_leads_domain; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_leads_domain ON public.leads USING btree (domain);


--
-- Name: idx_mailboxes_domain; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mailboxes_domain ON public.mailboxes USING btree (domain);


--
-- Name: idx_postmaster_domain_recorded; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_postmaster_domain_recorded ON public.domain_postmaster_metrics USING btree (domain, recorded_at DESC);


--
-- Name: idx_send_stats_domain_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_send_stats_domain_created ON public.send_stats USING btree (domain, created_at);


--
-- Name: idx_suppression_list_domain_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suppression_list_domain_email ON public.suppression_list USING btree (domain, email);


--
-- Name: fleet_agents fleet_agents_mailbox_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_agents
    ADD CONSTRAINT fleet_agents_mailbox_id_fkey FOREIGN KEY (mailbox_id) REFERENCES public.mailboxes(id) ON DELETE SET NULL;


--
-- Name: fleet_mission_leads fleet_mission_leads_mission_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fleet_mission_leads
    ADD CONSTRAINT fleet_mission_leads_mission_id_fkey FOREIGN KEY (mission_id) REFERENCES public.fleet_missions(id) ON DELETE CASCADE;


--
-- Name: inbox_placement_results inbox_placement_results_seed_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inbox_placement_results
    ADD CONSTRAINT inbox_placement_results_seed_account_id_fkey FOREIGN KEY (seed_account_id) REFERENCES public.seed_accounts(id) ON DELETE CASCADE;


--
-- Name: ip_reputation_checks ip_reputation_checks_ip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ip_reputation_checks
    ADD CONSTRAINT ip_reputation_checks_ip_id_fkey FOREIGN KEY (ip_id) REFERENCES public.sending_ips(id) ON DELETE CASCADE;


--
-- Name: mailboxes mailboxes_sending_ip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mailboxes
    ADD CONSTRAINT mailboxes_sending_ip_id_fkey FOREIGN KEY (sending_ip_id) REFERENCES public.sending_ips(id);


--
-- Name: email_verification_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_verification_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: email_verifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: TABLE email_verifications; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_verifications TO service_role;


--
-- Name: FUNCTION lookup_email_verifications(p_emails text[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.lookup_email_verifications(p_emails text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lookup_email_verifications(p_emails text[]) TO service_role;


--
-- Name: TABLE agent_action_proposals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.agent_action_proposals TO anon;
GRANT ALL ON TABLE public.agent_action_proposals TO authenticated;
GRANT ALL ON TABLE public.agent_action_proposals TO service_role;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_log TO anon;
GRANT ALL ON TABLE public.audit_log TO authenticated;
GRANT ALL ON TABLE public.audit_log TO service_role;


--
-- Name: TABLE automation_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.automation_runs TO anon;
GRANT ALL ON TABLE public.automation_runs TO authenticated;
GRANT ALL ON TABLE public.automation_runs TO service_role;


--
-- Name: TABLE blast_queue; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.blast_queue TO anon;
GRANT ALL ON TABLE public.blast_queue TO authenticated;
GRANT ALL ON TABLE public.blast_queue TO service_role;


--
-- Name: TABLE campaigns; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.campaigns TO anon;
GRANT ALL ON TABLE public.campaigns TO authenticated;
GRANT ALL ON TABLE public.campaigns TO service_role;


--
-- Name: TABLE dmarc_reports; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.dmarc_reports TO anon;
GRANT ALL ON TABLE public.dmarc_reports TO authenticated;
GRANT ALL ON TABLE public.dmarc_reports TO service_role;


--
-- Name: TABLE domain_postmaster_metrics; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.domain_postmaster_metrics TO anon;
GRANT ALL ON TABLE public.domain_postmaster_metrics TO authenticated;
GRANT ALL ON TABLE public.domain_postmaster_metrics TO service_role;


--
-- Name: TABLE domain_settings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.domain_settings TO anon;
GRANT ALL ON TABLE public.domain_settings TO authenticated;
GRANT ALL ON TABLE public.domain_settings TO service_role;


--
-- Name: TABLE email_replies; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_replies TO anon;
GRANT ALL ON TABLE public.email_replies TO authenticated;
GRANT ALL ON TABLE public.email_replies TO service_role;


--
-- Name: TABLE email_verification_jobs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.email_verification_jobs TO service_role;


--
-- Name: TABLE fleet_agents; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fleet_agents TO anon;
GRANT ALL ON TABLE public.fleet_agents TO authenticated;
GRANT ALL ON TABLE public.fleet_agents TO service_role;


--
-- Name: TABLE fleet_mission_leads; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fleet_mission_leads TO anon;
GRANT ALL ON TABLE public.fleet_mission_leads TO authenticated;
GRANT ALL ON TABLE public.fleet_mission_leads TO service_role;


--
-- Name: TABLE fleet_missions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.fleet_missions TO anon;
GRANT ALL ON TABLE public.fleet_missions TO authenticated;
GRANT ALL ON TABLE public.fleet_missions TO service_role;


--
-- Name: TABLE inbox_placement_results; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.inbox_placement_results TO anon;
GRANT ALL ON TABLE public.inbox_placement_results TO authenticated;
GRANT ALL ON TABLE public.inbox_placement_results TO service_role;


--
-- Name: TABLE ip_reputation_checks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ip_reputation_checks TO anon;
GRANT ALL ON TABLE public.ip_reputation_checks TO authenticated;
GRANT ALL ON TABLE public.ip_reputation_checks TO service_role;


--
-- Name: TABLE leads; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.leads TO anon;
GRANT ALL ON TABLE public.leads TO authenticated;
GRANT ALL ON TABLE public.leads TO service_role;


--
-- Name: TABLE mailbox_warmup; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mailbox_warmup TO anon;
GRANT ALL ON TABLE public.mailbox_warmup TO authenticated;
GRANT ALL ON TABLE public.mailbox_warmup TO service_role;


--
-- Name: TABLE mailboxes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mailboxes TO anon;
GRANT ALL ON TABLE public.mailboxes TO authenticated;
GRANT ALL ON TABLE public.mailboxes TO service_role;


--
-- Name: TABLE message_templates; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.message_templates TO anon;
GRANT ALL ON TABLE public.message_templates TO authenticated;
GRANT ALL ON TABLE public.message_templates TO service_role;


--
-- Name: TABLE mobile_devices; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mobile_devices TO anon;
GRANT ALL ON TABLE public.mobile_devices TO authenticated;
GRANT ALL ON TABLE public.mobile_devices TO service_role;


--
-- Name: TABLE seed_accounts; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.seed_accounts TO anon;
GRANT ALL ON TABLE public.seed_accounts TO authenticated;
GRANT ALL ON TABLE public.seed_accounts TO service_role;


--
-- Name: TABLE send_stats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.send_stats TO anon;
GRANT ALL ON TABLE public.send_stats TO authenticated;
GRANT ALL ON TABLE public.send_stats TO service_role;


--
-- Name: TABLE sending_domains; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.sending_domains TO anon;
GRANT ALL ON TABLE public.sending_domains TO authenticated;
GRANT ALL ON TABLE public.sending_domains TO service_role;


--
-- Name: TABLE sending_ips; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.sending_ips TO anon;
GRANT ALL ON TABLE public.sending_ips TO authenticated;
GRANT ALL ON TABLE public.sending_ips TO service_role;


--
-- Name: TABLE suppression_list; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.suppression_list TO anon;
GRANT ALL ON TABLE public.suppression_list TO authenticated;
GRANT ALL ON TABLE public.suppression_list TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict DispatchBaseline20261220
