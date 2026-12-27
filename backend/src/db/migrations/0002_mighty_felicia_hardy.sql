CREATE TABLE "channel_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"direction" text NOT NULL,
	"author" text NOT NULL,
	"body" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_sec" integer,
	"wa_status" text,
	"template_name" text,
	"meta" text,
	"media_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_events_channel_check" CHECK ("channel_events"."channel" in ('voice', 'whatsapp', 'sms', 'email', 'web_chat', 'video', 'walk_in', 'internal_note', 'system')),
	CONSTRAINT "channel_events_direction_check" CHECK ("channel_events"."direction" in ('inbound', 'outbound', 'internal', 'system')),
	CONSTRAINT "channel_events_duration_sec_check" CHECK ("channel_events"."duration_sec" IS NULL OR "channel_events"."duration_sec" >= 0),
	CONSTRAINT "channel_events_wa_status_check" CHECK ("channel_events"."wa_status" IS NULL OR "channel_events"."wa_status" in ('sent', 'delivered', 'read'))
);
--> statement-breakpoint
CREATE TABLE "dlt_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"header" text NOT NULL,
	"label" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wa_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"body" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_templates_category_check" CHECK ("wa_templates"."category" in ('Utility', 'Marketing', 'Authentication'))
);
--> statement-breakpoint
CREATE TABLE "doc_checklist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"label" text NOT NULL,
	"status" text NOT NULL,
	"uploaded_at" timestamp with time zone,
	"preview_note" text NOT NULL,
	"storage_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "doc_checklist_status_check" CHECK ("doc_checklist"."status" in ('verified', 'pending', 'missing'))
);
--> statement-breakpoint
CREATE TABLE "knowledge_snippets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"title" text NOT NULL,
	"programme" text NOT NULL,
	"body" text NOT NULL,
	"source_label" text NOT NULL,
	"last_verified" date NOT NULL,
	"verified_by_human" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"tenant_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_status" integer,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY("tenant_id","scope","key"),
	CONSTRAINT "idempotency_keys_scope_check" CHECK (length(btrim("idempotency_keys"."scope")) > 0),
	CONSTRAINT "idempotency_keys_key_check" CHECK (length(btrim("idempotency_keys"."key")) > 0),
	CONSTRAINT "idempotency_keys_request_hash_check" CHECK ("idempotency_keys"."request_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "idempotency_keys_response_status_check" CHECK ("idempotency_keys"."response_status" IS NULL OR ("idempotency_keys"."response_status" BETWEEN 100 AND 599)),
	CONSTRAINT "idempotency_keys_expiry_check" CHECK ("idempotency_keys"."expires_at" > "idempotency_keys"."created_at")
);
--> statement-breakpoint
CREATE TABLE "offline_fair_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"client_batch_id" text NOT NULL,
	"device_id" uuid,
	"user_id" uuid,
	"capture_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"item_count" integer DEFAULT 0 NOT NULL,
	"payload_hash" text NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offline_fair_batches_item_count_check" CHECK ("offline_fair_batches"."item_count" >= 0),
	CONSTRAINT "offline_fair_batches_payload_hash_check" CHECK ("offline_fair_batches"."payload_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "offline_fair_batches_status_check" CHECK ("offline_fair_batches"."status" in ('received', 'processed', 'rejected')),
	CONSTRAINT "offline_fair_batches_processed_at_check" CHECK ("offline_fair_batches"."status" <> 'processed' OR "offline_fair_batches"."processed_at" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "channel_events" ADD CONSTRAINT "channel_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_events" ADD CONSTRAINT "channel_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dlt_templates" ADD CONSTRAINT "dlt_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wa_templates" ADD CONSTRAINT "wa_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_checklist" ADD CONSTRAINT "doc_checklist_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_checklist" ADD CONSTRAINT "doc_checklist_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_snippets" ADD CONSTRAINT "knowledge_snippets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offline_fair_batches" ADD CONSTRAINT "offline_fair_batches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offline_fair_batches" ADD CONSTRAINT "offline_fair_batches_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offline_fair_batches" ADD CONSTRAINT "offline_fair_batches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_channel_events_tenant_lead_occurred" ON "channel_events" USING btree ("tenant_id","lead_id","occurred_at");--> statement-breakpoint
CREATE INDEX "idx_channel_events_tenant_channel" ON "channel_events" USING btree ("tenant_id","channel");--> statement-breakpoint
CREATE UNIQUE INDEX "dlt_templates_tenant_header_label_unique" ON "dlt_templates" USING btree ("tenant_id","header","label");--> statement-breakpoint
CREATE UNIQUE INDEX "wa_templates_tenant_name_unique" ON "wa_templates" USING btree ("tenant_id","name");--> statement-breakpoint
CREATE INDEX "idx_wa_templates_tenant_last_used" ON "wa_templates" USING btree ("tenant_id","last_used_at");--> statement-breakpoint
CREATE UNIQUE INDEX "doc_checklist_tenant_lead_label_unique" ON "doc_checklist" USING btree ("tenant_id","lead_id","label");--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_snippets_tenant_title_unique" ON "knowledge_snippets" USING btree ("tenant_id","title");--> statement-breakpoint
CREATE INDEX "idx_knowledge_snippets_tenant_programme" ON "knowledge_snippets" USING btree ("tenant_id","programme");--> statement-breakpoint
CREATE INDEX "idx_idempotency_keys_tenant_expires" ON "idempotency_keys" USING btree ("tenant_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "offline_fair_batches_tenant_client_batch_unique" ON "offline_fair_batches" USING btree ("tenant_id","client_batch_id");--> statement-breakpoint
CREATE INDEX "idx_offline_fair_batches_tenant_status" ON "offline_fair_batches" USING btree ("tenant_id","status");