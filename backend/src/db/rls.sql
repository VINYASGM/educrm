BEGIN;

CREATE OR REPLACE FUNCTION public.app_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog
AS $function$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$function$;

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.tenants;
CREATE POLICY tenant_isolation ON public.tenants
  FOR ALL TO PUBLIC
  USING (id = public.app_current_tenant_id())
  WITH CHECK (id = public.app_current_tenant_id());

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.users;
CREATE POLICY tenant_isolation ON public.users
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.devices;
CREATE POLICY tenant_isolation ON public.devices
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.sessions;
CREATE POLICY tenant_isolation ON public.sessions
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.failover_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.failover_passes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.failover_passes;
CREATE POLICY tenant_isolation ON public.failover_passes
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.leads;
CREATE POLICY tenant_isolation ON public.leads
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.pii_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pii_vault FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.pii_vault;
CREATE POLICY tenant_isolation ON public.pii_vault
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.households FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.households;
CREATE POLICY tenant_isolation ON public.households
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.lead_attributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_attributions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.lead_attributions;
CREATE POLICY tenant_isolation ON public.lead_attributions
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.calendar_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_slots FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.calendar_slots;
CREATE POLICY tenant_isolation ON public.calendar_slots
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.consent_records;
CREATE POLICY tenant_isolation ON public.consent_records
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.dpdp_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dpdp_ledger FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.dpdp_ledger;
CREATE POLICY tenant_isolation ON public.dpdp_ledger
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.suppression_blocklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppression_blocklist FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.suppression_blocklist;
CREATE POLICY tenant_isolation ON public.suppression_blocklist
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.audit_log;
CREATE POLICY tenant_isolation ON public.audit_log
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.ueba_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ueba_alerts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.ueba_alerts;
CREATE POLICY tenant_isolation ON public.ueba_alerts
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.channel_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channel_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.channel_events;
CREATE POLICY tenant_isolation ON public.channel_events
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.wa_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.wa_templates;
CREATE POLICY tenant_isolation ON public.wa_templates
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.dlt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dlt_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.dlt_templates;
CREATE POLICY tenant_isolation ON public.dlt_templates
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.doc_checklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doc_checklist FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.doc_checklist;
CREATE POLICY tenant_isolation ON public.doc_checklist
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.knowledge_snippets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_snippets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.knowledge_snippets;
CREATE POLICY tenant_isolation ON public.knowledge_snippets
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.idempotency_keys;
CREATE POLICY tenant_isolation ON public.idempotency_keys
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

ALTER TABLE public.offline_fair_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_fair_batches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.offline_fair_batches;
CREATE POLICY tenant_isolation ON public.offline_fair_batches
  FOR ALL TO PUBLIC
  USING (tenant_id = public.app_current_tenant_id())
  WITH CHECK (tenant_id = public.app_current_tenant_id());

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $function$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % is not permitted', TG_OP
    USING ERRCODE = '42501';
END;
$function$;

DROP TRIGGER IF EXISTS audit_log_append_only ON public.audit_log;
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS audit_log_no_truncate ON public.audit_log;
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON public.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.prevent_audit_log_mutation();

COMMIT;
