-- Baseline. Production already had these tables when migrations started (read from it on 2026-12-30).
-- Nothing runs here: the SQL below is kept as a record of that starting point.
/*
CREATE TYPE "public"."feedback_verdict" AS ENUM('up', 'down');
CREATE TYPE "public"."user_role" AS ENUM('super_admin', 'admin', 'member');
CREATE TABLE "meta_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"event_time" timestamp with time zone NOT NULL,
	"day" text NOT NULL,
	"actor" text NOT NULL,
	"app" text,
	"object_id" text NOT NULL,
	"object_name" text NOT NULL,
	"level" text NOT NULL,
	"kind" text NOT NULL,
	"budget_from" numeric,
	"budget_to" numeric,
	"numbers" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "brief_state" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"payload" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb NOT NULL,
	"notified" boolean DEFAULT false NOT NULL
);

CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);

CREATE TABLE "invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"role" "user_role" NOT NULL,
	"token" text NOT NULL,
	"invited_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "invites_token_unique" UNIQUE("token")
);

CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"meta_ad_account_id" text NOT NULL,
	"periscope_spreadsheet_id" text NOT NULL,
	"periscope_tab_name" text DEFAULT 'Periscope Data' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"learn_from" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"learn_from_changed_at" timestamp with time zone
);

CREATE TABLE "guidance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"words" text NOT NULL,
	"by" text NOT NULL,
	"result" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "rule_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"rules" jsonb NOT NULL,
	"changed_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"day" text NOT NULL,
	"target_id" text,
	"target_name" text,
	"action" text,
	"budget_from" numeric,
	"budget_to" numeric,
	"reason" text,
	"verdict" "feedback_verdict",
	"note" text,
	"voter" text NOT NULL,
	"voter_name" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"text" text NOT NULL,
	"source" text NOT NULL,
	"created_by" text NOT NULL,
	"feedback_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	"removed_at" timestamp with time zone,
	"removed_by" text,
	"change_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"guidance_ids" jsonb DEFAULT '[]'::jsonb NOT NULL
);

CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"key_hash" text NOT NULL,
	"hint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "api_keys_key_hash_key" UNIQUE("key_hash")
);

CREATE TABLE "learn_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"trigger" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"asked" boolean DEFAULT false NOT NULL,
	"learned" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rule_ideas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text
);

ALTER TABLE "meta_changes" ADD CONSTRAINT "meta_changes_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "brief_state" ADD CONSTRAINT "brief_state_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "briefs" ADD CONSTRAINT "briefs_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "invites" ADD CONSTRAINT "invites_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "guidance" ADD CONSTRAINT "guidance_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "rule_changes" ADD CONSTRAINT "rule_changes_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "learn_runs" ADD CONSTRAINT "learn_runs_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "meta_changes_client_day" ON "meta_changes" USING btree ("client_id" text_ops,"day" text_ops);
CREATE UNIQUE INDEX "meta_changes_once" ON "meta_changes" USING btree ("client_id" timestamptz_ops,"object_id" text_ops,"event_time" timestamptz_ops,"kind" uuid_ops);
CREATE INDEX "guidance_client_created" ON "guidance" USING btree ("client_id" timestamptz_ops,"created_at" timestamptz_ops);
CREATE UNIQUE INDEX "feedback_one_vote" ON "feedback" USING btree ("client_id" text_ops,"day" text_ops,"target_id" uuid_ops,"voter" uuid_ops);
CREATE INDEX "learn_runs_client_started" ON "learn_runs" USING btree ("client_id" timestamptz_ops,"started_at" timestamptz_ops);
CREATE UNIQUE INDEX "learn_runs_one_running" ON "learn_runs" USING btree ("client_id" uuid_ops) WHERE (finished_at IS NULL);
*/
SELECT 1;
