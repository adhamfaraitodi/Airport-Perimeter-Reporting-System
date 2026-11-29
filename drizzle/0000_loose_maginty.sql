CREATE TYPE "public"."account_status" AS ENUM('ACTIVE', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."daily_rotation_status" AS ENUM('draft', 'active', 'finished');--> statement-breakpoint
CREATE TYPE "public"."location_source" AS ENUM('GPS', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."logParticipants_action" AS ENUM('handed_over', 'received', 'approved', 'replaced');--> statement-breakpoint
CREATE TYPE "public"."log_status" AS ENUM('create', 'ongoing', 'waiting', 'signed', 'revision', 'completed');--> statement-breakpoint
CREATE TYPE "public"."notification_category" AS ENUM('REPORT_NEW', 'STATUS_UPDATE', 'REPORT_CLOSED', 'SYSTEM');--> statement-breakpoint
CREATE TYPE "public"."photo_type" AS ENUM('REPORT_INITIAL', 'STATUS_UPDATE', 'SOFT_DELETE');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"id_token" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_rotation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"id_team" uuid NOT NULL,
	"id_shift" uuid NOT NULL,
	"id_post" uuid,
	"lane" integer DEFAULT 1 NOT NULL,
	"rotation_date" text NOT NULL,
	"status" "daily_rotation_status" DEFAULT 'draft' NOT NULL,
	"active_turn" integer DEFAULT 1 NOT NULL,
	"formations" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"inspections" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_by" uuid,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_daily_rotation_lane" CHECK ("daily_rotation"."lane" between 1 and 9)
);
--> statement-breakpoint
CREATE TABLE "damage_types" (
	"id" text NOT NULL,
	"part_id" text NOT NULL,
	"name" text NOT NULL,
	"exclusive_group" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "damage_types_part_id_id_pk" PRIMARY KEY("part_id","id")
);
--> statement-breakpoint
CREATE TABLE "inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "inventory_log_zone" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"id_log" uuid NOT NULL,
	"id_inventory_zone" uuid NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	CONSTRAINT "uq_log_inventory_zone" UNIQUE("id_log","id_inventory_zone")
);
--> statement-breakpoint
CREATE TABLE "inventory_zone" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"id_inventory" uuid NOT NULL,
	"id_zone" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"id_user" uuid NOT NULL,
	"id_post" uuid,
	"id_shift" uuid,
	"status" "log_status" DEFAULT 'create' NOT NULL,
	"clock_in" timestamp with time zone,
	"clock_out" timestamp with time zone,
	"inventory_note" text,
	"is_approved" boolean DEFAULT false NOT NULL,
	"approved_at" timestamp with time zone,
	"takeover_next_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "log_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"id_log" uuid NOT NULL,
	"time" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "log_participant_action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"log_id" uuid NOT NULL,
	"action" "logParticipants_action",
	"signature_url" text,
	"reason" text,
	"delegated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid,
	"category" "notification_category" DEFAULT 'SYSTEM' NOT NULL,
	"status" text,
	"template_key" text DEFAULT 'SYSTEM_ALERT' NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"title" text,
	"description" text,
	"target_role" text,
	"target_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_read" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"notification_id" uuid NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "perimeter_parts" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personnel_batch_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_by" uuid NOT NULL,
	"filename" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"payload" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"processed" integer DEFAULT 0 NOT NULL,
	"succeeded" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"id_zone" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "report_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"history_id" uuid,
	"photo_type" "photo_type" DEFAULT 'REPORT_INITIAL' NOT NULL,
	"file_path" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"exif_or_meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"previous_status" "report_status",
	"new_status" "report_status" NOT NULL,
	"narrative" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"status" "report_status" DEFAULT 'OPEN' NOT NULL,
	"side" text,
	"segment_code" text,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"location_source" "location_source" DEFAULT 'MANUAL' NOT NULL,
	"findings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"gps_metadata" jsonb,
	"narrative" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"deletion_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	CONSTRAINT "role_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "shift" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"shift_start_time" time NOT NULL,
	"shift_end_time" time NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "subpost" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"id_zone" uuid NOT NULL,
	"id_post" uuid NOT NULL,
	CONSTRAINT "uq_subpost_post_name" UNIQUE("id_post","name")
);
--> statement-breakpoint
CREATE TABLE "team" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"id_zone" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nomor_induk_pekerja" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"username" text,
	"display_username" text,
	"id_role_perimeter" uuid,
	"id_role_logbook" uuid,
	"id_team" uuid,
	"position" text DEFAULT 'Officer',
	"unit" text DEFAULT 'Operasional Bandara' NOT NULL,
	"phone" text,
	"status" "account_status" DEFAULT 'ACTIVE' NOT NULL,
	"pin_hash" text,
	"pin_failed_attempts" integer DEFAULT 0 NOT NULL,
	"pin_locked_until" timestamp with time zone,
	"avatar_url" text,
	"signature_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "user_nomor_induk_pekerja_unique" UNIQUE("nomor_induk_pekerja"),
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "zone" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_rotation" ADD CONSTRAINT "daily_rotation_id_team_team_id_fk" FOREIGN KEY ("id_team") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_rotation" ADD CONSTRAINT "daily_rotation_id_shift_shift_id_fk" FOREIGN KEY ("id_shift") REFERENCES "public"."shift"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_rotation" ADD CONSTRAINT "daily_rotation_id_post_post_id_fk" FOREIGN KEY ("id_post") REFERENCES "public"."post"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_rotation" ADD CONSTRAINT "daily_rotation_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_types" ADD CONSTRAINT "damage_types_part_id_perimeter_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."perimeter_parts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_log_zone" ADD CONSTRAINT "inventory_log_zone_id_log_log_id_fk" FOREIGN KEY ("id_log") REFERENCES "public"."log"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_log_zone" ADD CONSTRAINT "inventory_log_zone_id_inventory_zone_inventory_zone_id_fk" FOREIGN KEY ("id_inventory_zone") REFERENCES "public"."inventory_zone"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_zone" ADD CONSTRAINT "inventory_zone_id_inventory_inventory_id_fk" FOREIGN KEY ("id_inventory") REFERENCES "public"."inventory"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_zone" ADD CONSTRAINT "inventory_zone_id_zone_zone_id_fk" FOREIGN KEY ("id_zone") REFERENCES "public"."zone"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log" ADD CONSTRAINT "log_id_user_user_id_fk" FOREIGN KEY ("id_user") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log" ADD CONSTRAINT "log_id_post_post_id_fk" FOREIGN KEY ("id_post") REFERENCES "public"."post"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log" ADD CONSTRAINT "log_id_shift_shift_id_fk" FOREIGN KEY ("id_shift") REFERENCES "public"."shift"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log" ADD CONSTRAINT "log_takeover_next_user_id_user_id_fk" FOREIGN KEY ("takeover_next_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log_activity" ADD CONSTRAINT "log_activity_id_log_log_id_fk" FOREIGN KEY ("id_log") REFERENCES "public"."log"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log_participant_action" ADD CONSTRAINT "log_participant_action_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log_participant_action" ADD CONSTRAINT "log_participant_action_log_id_log_id_fk" FOREIGN KEY ("log_id") REFERENCES "public"."log"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "log_participant_action" ADD CONSTRAINT "log_participant_action_delegated_by_user_id_fk" FOREIGN KEY ("delegated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_read" ADD CONSTRAINT "notification_read_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_read" ADD CONSTRAINT "notification_read_notification_id_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notification"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel_batch_job" ADD CONSTRAINT "personnel_batch_job_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post" ADD CONSTRAINT "post_id_zone_zone_id_fk" FOREIGN KEY ("id_zone") REFERENCES "public"."zone"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_photos" ADD CONSTRAINT "report_photos_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_photos" ADD CONSTRAINT "report_photos_history_id_report_status_history_id_fk" FOREIGN KEY ("history_id") REFERENCES "public"."report_status_history"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_status_history" ADD CONSTRAINT "report_status_history_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_status_history" ADD CONSTRAINT "report_status_history_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_user_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subpost" ADD CONSTRAINT "subpost_id_zone_zone_id_fk" FOREIGN KEY ("id_zone") REFERENCES "public"."zone"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subpost" ADD CONSTRAINT "subpost_id_post_post_id_fk" FOREIGN KEY ("id_post") REFERENCES "public"."post"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_id_zone_zone_id_fk" FOREIGN KEY ("id_zone") REFERENCES "public"."zone"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_id_role_perimeter_role_id_fk" FOREIGN KEY ("id_role_perimeter") REFERENCES "public"."role"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_id_role_logbook_role_id_fk" FOREIGN KEY ("id_role_logbook") REFERENCES "public"."role"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_id_team_team_id_fk" FOREIGN KEY ("id_team") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_account_user_id" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_daily_rotation_team_shift_date_post_lane" ON "daily_rotation" USING btree ("id_team","id_shift","rotation_date","id_post","lane");--> statement-breakpoint
CREATE INDEX "idx_daily_rotation_team_date" ON "daily_rotation" USING btree ("id_team","rotation_date");--> statement-breakpoint
CREATE INDEX "idx_daily_rotation_post" ON "daily_rotation" USING btree ("id_post");--> statement-breakpoint
CREATE INDEX "damage_types_part_id_idx" ON "damage_types" USING btree ("part_id");--> statement-breakpoint
CREATE INDEX "idx_ilz_id_log" ON "inventory_log_zone" USING btree ("id_log");--> statement-breakpoint
CREATE INDEX "idx_ilz_id_inv_zone" ON "inventory_log_zone" USING btree ("id_inventory_zone");--> statement-breakpoint
CREATE INDEX "idx_ilz_inv_zone_created_id" ON "inventory_log_zone" USING btree ("id_inventory_zone","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_inventory_zone_inv" ON "inventory_zone" USING btree ("id_inventory");--> statement-breakpoint
CREATE INDEX "idx_inventory_zone_zone" ON "inventory_zone" USING btree ("id_zone");--> statement-breakpoint
CREATE INDEX "idx_log_id_user" ON "log" USING btree ("id_user");--> statement-breakpoint
CREATE INDEX "idx_log_id_post" ON "log" USING btree ("id_post");--> statement-breakpoint
CREATE INDEX "idx_log_id_shift" ON "log" USING btree ("id_shift");--> statement-breakpoint
CREATE INDEX "idx_log_created_at" ON "log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_log_status" ON "log" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_log_user_created" ON "log" USING btree ("id_user","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_log_status_created_id" ON "log" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_log_takeover_next_user" ON "log" USING btree ("takeover_next_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_log_active_draft_user" ON "log" USING btree ("id_user") WHERE "log"."status" in ('create', 'ongoing');--> statement-breakpoint
CREATE INDEX "idx_log_activities_id_log" ON "log_activity" USING btree ("id_log");--> statement-breakpoint
CREATE INDEX "idx_lpa_user_id" ON "log_participant_action" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_lpa_log_id" ON "log_participant_action" USING btree ("log_id");--> statement-breakpoint
CREATE INDEX "idx_lpa_signature_url" ON "log_participant_action" USING btree ("signature_url");--> statement-breakpoint
CREATE INDEX "idx_lpa_user_action_created_id" ON "log_participant_action" USING btree ("user_id","action","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_lpa_pending_received" ON "log_participant_action" USING btree ("user_id") WHERE "log_participant_action"."action" = 'received' and "log_participant_action"."signature_url" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_lpa_log_action_unique" ON "log_participant_action" USING btree ("log_id","action") WHERE "log_participant_action"."action" in ('handed_over', 'received', 'approved');--> statement-breakpoint
CREATE INDEX "notification_target_role_idx" ON "notification" USING btree ("target_role");--> statement-breakpoint
CREATE INDEX "notification_target_user_id_idx" ON "notification" USING btree ("target_user_id");--> statement-breakpoint
CREATE INDEX "notification_created_at_idx" ON "notification" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "notification_report_id_idx" ON "notification" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "notification_template_key_idx" ON "notification" USING btree ("template_key");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_read_user_notif_idx" ON "notification_read" USING btree ("user_id","notification_id");--> statement-breakpoint
CREATE INDEX "idx_pbj_created_by" ON "personnel_batch_job" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "idx_pbj_status" ON "personnel_batch_job" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_pbj_expires_at" ON "personnel_batch_job" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_post_id_zone" ON "post" USING btree ("id_zone");--> statement-breakpoint
CREATE INDEX "idx_rate_limit_last_request" ON "rate_limit" USING btree ("last_request");--> statement-breakpoint
CREATE INDEX "report_photos_report_id_idx" ON "report_photos" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "report_photos_history_id_idx" ON "report_photos" USING btree ("history_id");--> statement-breakpoint
CREATE INDEX "report_status_history_report_id_idx" ON "report_status_history" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "report_status_history_actor_id_idx" ON "report_status_history" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "reports_reporter_id_idx" ON "reports" USING btree ("reporter_id");--> statement-breakpoint
CREATE INDEX "reports_deleted_by_idx" ON "reports" USING btree ("deleted_by");--> statement-breakpoint
CREATE INDEX "reports_status_idx" ON "reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "reports_created_at_idx" ON "reports" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "reports_findings_gin_idx" ON "reports" USING gin ("findings");--> statement-breakpoint
CREATE INDEX "reports_active_idx" ON "reports" USING btree ("created_at") WHERE deleted_at IS NULL;--> statement-breakpoint
CREATE INDEX "idx_session_user_id" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_session_expires_at" ON "session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_subpost_id_zone" ON "subpost" USING btree ("id_zone");--> statement-breakpoint
CREATE INDEX "idx_subpost_id_post" ON "subpost" USING btree ("id_post");--> statement-breakpoint
CREATE INDEX "idx_team_id_zone" ON "team" USING btree ("id_zone");--> statement-breakpoint
CREATE INDEX "idx_user_id_role_perimeter" ON "user" USING btree ("id_role_perimeter");--> statement-breakpoint
CREATE INDEX "idx_user_id_role_logbook" ON "user" USING btree ("id_role_logbook");--> statement-breakpoint
CREATE INDEX "idx_user_id_team" ON "user" USING btree ("id_team");--> statement-breakpoint
CREATE INDEX "idx_verification_identifier" ON "verification" USING btree ("identifier");