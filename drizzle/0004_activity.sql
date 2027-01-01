CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid,
	"email" text,
	"action" text NOT NULL,
	"source" text NOT NULL,
	"target" text,
	"detail" jsonb,
	"ip" text,
	"user_agent" text,
	"browser" text,
	"os" text,
	"device" text,
	"client" jsonb,
	"headers" jsonb
);
--> statement-breakpoint
ALTER TABLE "activity" ADD CONSTRAINT "activity_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_at" ON "activity" USING btree ("at");--> statement-breakpoint
CREATE INDEX "activity_user_at" ON "activity" USING btree ("user_id","at");--> statement-breakpoint
CREATE INDEX "activity_action_at" ON "activity" USING btree ("action","at");