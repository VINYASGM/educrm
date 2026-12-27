CREATE TABLE "consent_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"enquiry" boolean DEFAULT false NOT NULL,
	"promo" boolean DEFAULT false NOT NULL,
	"recording" boolean DEFAULT false NOT NULL,
	"is_minor" boolean DEFAULT false NOT NULL,
	"opted_out" boolean DEFAULT false NOT NULL,
	"notice_version" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consent_records_notice_version_check" CHECK (length(btrim("consent_records"."notice_version")) > 0)
);
--> statement-breakpoint
CREATE TABLE "dpdp_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid,
	"lead_token" text NOT NULL,
	"subject_label" text NOT NULL,
	"state" text NOT NULL,
	"request_type" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sla_due_at" timestamp with time zone NOT NULL,
	"purge_due_at" timestamp with time zone NOT NULL,
	"suppressed_hash_count" integer DEFAULT 0 NOT NULL,
	"purged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dpdp_ledger_state_check" CHECK ("dpdp_ledger"."state" in ('Active', 'Quarantined', 'Purged')),
	CONSTRAINT "dpdp_ledger_request_type_check" CHECK ("dpdp_ledger"."request_type" in ('Notice Issued', 'Erasure (Sec 12)', 'Opt-Out Sync', 'DSR Access')),
	CONSTRAINT "dpdp_ledger_suppressed_hash_count_check" CHECK ("dpdp_ledger"."suppressed_hash_count" >= 0),
	CONSTRAINT "dpdp_ledger_purged_state_check" CHECK ("dpdp_ledger"."state" <> 'Purged' OR "dpdp_ledger"."purged_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "suppression_blocklist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"blind_hash" text NOT NULL,
	"reason" text NOT NULL,
	"source_lead_token" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suppression_blocklist_blind_hash_check" CHECK ("suppression_blocklist"."blind_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "suppression_blocklist_reason_check" CHECK (length(btrim("suppression_blocklist"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"actor_user_id" uuid,
	"actor_name" text NOT NULL,
	"actor_role" text NOT NULL,
	"workstation_id" text NOT NULL,
	"action" text NOT NULL,
	"lead_token" text,
	"summary" text NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"prev_hash" text NOT NULL,
	"entry_hash" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_seq_check" CHECK ("audit_log"."seq" > 0),
	CONSTRAINT "audit_log_actor_role_check" CHECK ("audit_log"."actor_role" in ('counsellor', 'team_lead', 'manager', 'dpo')),
	CONSTRAINT "audit_log_action_check" CHECK ("audit_log"."action" in ('LEAD_OPENED', 'SEARCH_EXECUTED', 'CALL_STARTED', 'CALL_ENDED', 'DISPOSITION_SAVED', 'AUDIO_PLAYED', 'DOC_PREVIEWED', 'MESSAGE_SENT', 'INTERNAL_NOTE_ADDED', 'ALT_CONTACT_ADDED', 'STAGE_UPDATED', 'CONSENT_OPTOUT_SYNCED', 'EXPORT_DENIED', 'FAILOVER_REQUESTED', 'FAILOVER_APPROVED', 'FAILOVER_ENDED', 'SESSION_FROZEN', 'WALKIN_CAPTURED', 'ROLE_SWITCHED')),
	CONSTRAINT "audit_log_severity_check" CHECK ("audit_log"."severity" in ('info', 'warn', 'critical')),
	CONSTRAINT "audit_log_prev_hash_check" CHECK ("audit_log"."prev_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "audit_log_entry_hash_check" CHECK ("audit_log"."entry_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "ueba_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"actor_name" text NOT NULL,
	"workstation_id" text NOT NULL,
	"reason" text NOT NULL,
	"view_rate" text NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"frozen_session_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ueba_alerts_status_check" CHECK ("ueba_alerts"."status" in ('open', 'frozen', 'dismissed'))
);
--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dpdp_ledger" ADD CONSTRAINT "dpdp_ledger_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dpdp_ledger" ADD CONSTRAINT "dpdp_ledger_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppression_blocklist" ADD CONSTRAINT "suppression_blocklist_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ueba_alerts" ADD CONSTRAINT "ueba_alerts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ueba_alerts" ADD CONSTRAINT "ueba_alerts_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ueba_alerts" ADD CONSTRAINT "ueba_alerts_frozen_session_id_sessions_id_fk" FOREIGN KEY ("frozen_session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_consent_records_tenant_lead" ON "consent_records" USING btree ("tenant_id","lead_id","recorded_at");--> statement-breakpoint
CREATE INDEX "idx_dpdp_ledger_tenant_state" ON "dpdp_ledger" USING btree ("tenant_id","state");--> statement-breakpoint
CREATE INDEX "idx_dpdp_ledger_tenant_purge_due" ON "dpdp_ledger" USING btree ("tenant_id","purge_due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "suppression_blocklist_tenant_hash_unique" ON "suppression_blocklist" USING btree ("tenant_id","blind_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "audit_log_tenant_seq_unique" ON "audit_log" USING btree ("tenant_id","seq");--> statement-breakpoint
CREATE INDEX "idx_audit_log_tenant_occurred_at" ON "audit_log" USING btree ("tenant_id","occurred_at");--> statement-breakpoint
CREATE INDEX "idx_ueba_alerts_tenant_status" ON "ueba_alerts" USING btree ("tenant_id","status");