-- Renames keys and indexes to drizzle's names. Production first had Postgres's default names.
-- No data changes: the same keys and indexes, dropped and added back inside one transaction.
ALTER TABLE "api_keys" DROP CONSTRAINT "api_keys_key_hash_key";--> statement-breakpoint
ALTER TABLE "feedback" DROP CONSTRAINT "feedback_client_id_fkey";
--> statement-breakpoint
ALTER TABLE "lessons" DROP CONSTRAINT "lessons_client_id_fkey";
--> statement-breakpoint
ALTER TABLE "api_keys" DROP CONSTRAINT "api_keys_user_id_fkey";
--> statement-breakpoint
ALTER TABLE "learn_runs" DROP CONSTRAINT "learn_runs_client_id_fkey";
--> statement-breakpoint
DROP INDEX "meta_changes_client_day";--> statement-breakpoint
DROP INDEX "meta_changes_once";--> statement-breakpoint
DROP INDEX "guidance_client_created";--> statement-breakpoint
DROP INDEX "feedback_one_vote";--> statement-breakpoint
DROP INDEX "learn_runs_client_started";--> statement-breakpoint
DROP INDEX "learn_runs_one_running";--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn_runs" ADD CONSTRAINT "learn_runs_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meta_changes_client_day" ON "meta_changes" USING btree ("client_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "meta_changes_once" ON "meta_changes" USING btree ("client_id","object_id","event_time","kind");--> statement-breakpoint
CREATE INDEX "guidance_client_created" ON "guidance" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "feedback_one_vote" ON "feedback" USING btree ("client_id","day","target_id","voter");--> statement-breakpoint
CREATE INDEX "learn_runs_client_started" ON "learn_runs" USING btree ("client_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "learn_runs_one_running" ON "learn_runs" USING btree ("client_id") WHERE "learn_runs"."finished_at" is null;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_key_hash_unique" UNIQUE("key_hash");