CREATE TABLE "tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"region" text DEFAULT 'ap-southeast-1' NOT NULL,
	"office_ip_cidrs" text[] DEFAULT '{}'::text[] NOT NULL,
	"calling_window_start" text DEFAULT '09:00' NOT NULL,
	"calling_window_end" text DEFAULT '21:00' NOT NULL,
	"sla_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_demo_data" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_calling_window_start_check" CHECK ("tenants"."calling_window_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "tenants_calling_window_end_check" CHECK ("tenants"."calling_window_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"pod" text,
	"workstation_label" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"buddy_user_id" uuid,
	"capacity_cap" integer DEFAULT 60 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_role_check" CHECK ("users"."role" in ('counsellor', 'team_lead', 'manager', 'dpo')),
	CONSTRAINT "users_capacity_cap_check" CHECK ("users"."capacity_cap" > 0)
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid,
	"label" text NOT NULL,
	"passkey_type" text NOT NULL,
	"credential_id" text,
	"public_key" text,
	"counter" integer DEFAULT 0 NOT NULL,
	"ip_masked" text NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "devices_passkey_type_check" CHECK ("devices"."passkey_type" in ('Hardware WebAuthn', 'Platform TPM')),
	CONSTRAINT "devices_status_check" CHECK ("devices"."status" in ('active', 'revoked')),
	CONSTRAINT "devices_counter_check" CHECK ("devices"."counter" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"csrf_hash" text NOT NULL,
	"posture_state" text DEFAULT 'verified' NOT NULL,
	"ip_masked" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_posture_state_check" CHECK ("sessions"."posture_state" in ('verified', 'failover', 'blocked'))
);
--> statement-breakpoint
CREATE TABLE "failover_passes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"beneficiary_user_id" uuid NOT NULL,
	"requester_user_id" uuid NOT NULL,
	"approver_user_id" uuid,
	"status" text DEFAULT 'requested' NOT NULL,
	"reason" text NOT NULL,
	"starts_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "failover_passes_status_check" CHECK ("failover_passes"."status" in ('requested', 'approved', 'ended', 'expired', 'rejected')),
	CONSTRAINT "failover_passes_window_check" CHECK ("failover_passes"."starts_at" IS NULL OR "failover_passes"."expires_at" IS NULL OR "failover_passes"."expires_at" > "failover_passes"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"token" text NOT NULL,
	"display_name" text NOT NULL,
	"programme" text NOT NULL,
	"campus" text NOT NULL,
	"language" text NOT NULL,
	"source" text NOT NULL,
	"stage" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"masked_phone" text NOT NULL,
	"masked_email" text NOT NULL,
	"masked_govt_id" text,
	"phone_last4_hint" text NOT NULL,
	"has_alternate_contact" boolean DEFAULT false NOT NULL,
	"alternate_count" integer DEFAULT 0 NOT NULL,
	"last_channel" text NOT NULL,
	"last_activity_at" timestamp with time zone NOT NULL,
	"sla_due_at" timestamp with time zone,
	"sla_breached" boolean DEFAULT false NOT NULL,
	"missed_call" boolean DEFAULT false NOT NULL,
	"wa_window_expires_at" timestamp with time zone,
	"next_follow_up_at" timestamp with time zone,
	"lifecycle_state" text DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"is_demo_data" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_language_check" CHECK ("leads"."language" in ('English', 'Hindi', 'Kannada', 'Tamil', 'Hinglish')),
	CONSTRAINT "leads_source_check" CHECK ("leads"."source" in ('Meta Ads', 'Google Ads', 'Shiksha', 'Collegedunia', 'Walk-In QR', 'Missed Call', 'Website Chat')),
	CONSTRAINT "leads_stage_check" CHECK ("leads"."stage" in ('new', 'contacted', 'counselling_done', 'shortlisted', 'application_started', 'docs_verified', 'fee_applied', 'enrolled', 'lost')),
	CONSTRAINT "leads_last_channel_check" CHECK ("leads"."last_channel" in ('voice', 'whatsapp', 'sms', 'email', 'web_chat', 'video', 'walk_in')),
	CONSTRAINT "leads_lifecycle_state_check" CHECK ("leads"."lifecycle_state" in ('active', 'quarantined', 'purged')),
	CONSTRAINT "leads_phone_last4_hint_check" CHECK ("leads"."phone_last4_hint" ~ '^[0-9]{4}$'),
	CONSTRAINT "leads_alternate_count_check" CHECK ("leads"."alternate_count" >= 0),
	CONSTRAINT "leads_version_check" CHECK ("leads"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "pii_vault" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"slot" text DEFAULT 'primary' NOT NULL,
	"key_version" text DEFAULT '1' NOT NULL,
	"ciphertext" text,
	"blind_hash" text,
	"last4_hint" text,
	"purged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pii_vault_kind_check" CHECK ("pii_vault"."kind" in ('phone', 'email', 'govt_id')),
	CONSTRAINT "pii_vault_slot_check" CHECK ("pii_vault"."slot" = 'primary' OR "pii_vault"."slot" ~ '^alt_[0-9]+$'),
	CONSTRAINT "pii_vault_key_version_check" CHECK ("pii_vault"."key_version" ~ '^[A-Za-z0-9_-]{1,16}$'),
	CONSTRAINT "pii_vault_lifecycle_check" CHECK (("pii_vault"."purged_at" IS NULL AND "pii_vault"."ciphertext" IS NOT NULL AND "pii_vault"."blind_hash" IS NOT NULL) OR ("pii_vault"."purged_at" IS NOT NULL AND "pii_vault"."ciphertext" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "households" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"member_token" text NOT NULL,
	"member_name" text NOT NULL,
	"relation" text NOT NULL,
	"masked_phone" text NOT NULL,
	"programme" text NOT NULL,
	"stage" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "households_relation_check" CHECK ("households"."relation" in ('Student', 'Parent / Guardian', 'Sibling')),
	CONSTRAINT "households_stage_check" CHECK ("households"."stage" in ('new', 'contacted', 'counselling_done', 'shortlisted', 'application_started', 'docs_verified', 'fee_applied', 'enrolled', 'lost'))
);
--> statement-breakpoint
CREATE TABLE "lead_attributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"source" text NOT NULL,
	"campaign" text,
	"medium" text,
	"spend_inr" numeric(12, 2) DEFAULT '0' NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_attributions_source_check" CHECK ("lead_attributions"."source" in ('Meta Ads', 'Google Ads', 'Shiksha', 'Collegedunia', 'Walk-In QR', 'Missed Call', 'Website Chat')),
	CONSTRAINT "lead_attributions_spend_inr_check" CHECK ("lead_attributions"."spend_inr" >= 0)
);
--> statement-breakpoint
CREATE TABLE "calendar_slots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"type" text NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'upcoming' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_slots_type_check" CHECK ("calendar_slots"."type" in ('callback', 'video_demo', 'walk_in')),
	CONSTRAINT "calendar_slots_status_check" CHECK ("calendar_slots"."status" in ('upcoming', 'completed', 'missed'))
);
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_buddy_user_id_users_id_fk" FOREIGN KEY ("buddy_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failover_passes" ADD CONSTRAINT "failover_passes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failover_passes" ADD CONSTRAINT "failover_passes_beneficiary_user_id_users_id_fk" FOREIGN KEY ("beneficiary_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failover_passes" ADD CONSTRAINT "failover_passes_requester_user_id_users_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "failover_passes" ADD CONSTRAINT "failover_passes_approver_user_id_users_id_fk" FOREIGN KEY ("approver_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pii_vault" ADD CONSTRAINT "pii_vault_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pii_vault" ADD CONSTRAINT "pii_vault_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "households" ADD CONSTRAINT "households_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_attributions" ADD CONSTRAINT "lead_attributions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_attributions" ADD CONSTRAINT "lead_attributions_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_slots" ADD CONSTRAINT "calendar_slots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_slots" ADD CONSTRAINT "calendar_slots_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_slots" ADD CONSTRAINT "calendar_slots_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_tenant_code_unique" ON "users" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE INDEX "idx_users_tenant_role" ON "users" USING btree ("tenant_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "devices_credential_id_unique" ON "devices" USING btree ("credential_id");--> statement-breakpoint
CREATE INDEX "idx_devices_tenant_user" ON "devices" USING btree ("tenant_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_unique" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "idx_sessions_tenant_user" ON "sessions" USING btree ("tenant_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_sessions_expires_at" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_failover_passes_tenant_beneficiary" ON "failover_passes" USING btree ("tenant_id","beneficiary_user_id");--> statement-breakpoint
CREATE INDEX "idx_failover_passes_tenant_status" ON "failover_passes" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_tenant_token_unique" ON "leads" USING btree ("tenant_id","token");--> statement-breakpoint
CREATE INDEX "idx_leads_tenant_stage" ON "leads" USING btree ("tenant_id","stage");--> statement-breakpoint
CREATE INDEX "idx_leads_tenant_owner" ON "leads" USING btree ("tenant_id","owner_id");--> statement-breakpoint
CREATE INDEX "idx_leads_tenant_lifecycle" ON "leads" USING btree ("tenant_id","lifecycle_state");--> statement-breakpoint
CREATE UNIQUE INDEX "pii_vault_tenant_lead_kind_slot_unique" ON "pii_vault" USING btree ("tenant_id","lead_id","kind","slot");--> statement-breakpoint
CREATE INDEX "idx_pii_vault_tenant_blind_hash" ON "pii_vault" USING btree ("tenant_id","blind_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "households_tenant_lead_member_unique" ON "households" USING btree ("tenant_id","lead_id","member_token");--> statement-breakpoint
CREATE INDEX "idx_lead_attributions_tenant_lead" ON "lead_attributions" USING btree ("tenant_id","lead_id");--> statement-breakpoint
CREATE INDEX "idx_lead_attributions_tenant_source" ON "lead_attributions" USING btree ("tenant_id","source");--> statement-breakpoint
CREATE INDEX "idx_calendar_slots_tenant_scheduled_for" ON "calendar_slots" USING btree ("tenant_id","scheduled_for");--> statement-breakpoint
CREATE INDEX "idx_calendar_slots_tenant_owner" ON "calendar_slots" USING btree ("tenant_id","owner_id");--> statement-breakpoint
CREATE INDEX "idx_calendar_slots_tenant_lead" ON "calendar_slots" USING btree ("tenant_id","lead_id");