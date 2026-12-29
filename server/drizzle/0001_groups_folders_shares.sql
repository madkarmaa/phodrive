ALTER TABLE "google_account" DROP CONSTRAINT "google_account_pkey";--> statement-breakpoint
ALTER TABLE "google_account" ADD COLUMN "id" text;--> statement-breakpoint
UPDATE "google_account" SET "id" = gen_random_uuid() WHERE "id" IS NULL;--> statement-breakpoint
ALTER TABLE "google_account" ALTER COLUMN "id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "google_account" ADD CONSTRAINT "google_account_pkey" PRIMARY KEY ("id");--> statement-breakpoint
ALTER TABLE "google_account" ADD CONSTRAINT "google_account_user_id_id_unique" UNIQUE("user_id","id");--> statement-breakpoint
UPDATE "google_account" SET "email" = lower("email");--> statement-breakpoint
ALTER TABLE "google_account" ADD CONSTRAINT "google_account_user_id_email_unique" UNIQUE("user_id","email");--> statement-breakpoint
CREATE TABLE "chunk_metadata" (
	"user_id" text NOT NULL,
	"google_account_id" text NOT NULL,
	"media_key" text NOT NULL,
	"sha1" text NOT NULL,
	"stored_bmp_size" integer NOT NULL,
	"file_hash" text NOT NULL,
	"file_id" text NOT NULL,
	"chunk_index" integer NOT NULL,
	"is_last" boolean NOT NULL,
	"original_name" text,
	"folder" text,
	"size" integer NOT NULL,
	CONSTRAINT "chunk_metadata_scope_pk" PRIMARY KEY("user_id","google_account_id","media_key")
);
--> statement-breakpoint
CREATE TABLE "google_account_group" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "google_account_group_user_id_id_unique" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "google_account_group_member" (
	"user_id" text NOT NULL,
	"group_id" text NOT NULL,
	"google_account_id" text NOT NULL,
	CONSTRAINT "google_account_group_member_pk" PRIMARY KEY("user_id","group_id","google_account_id")
);
--> statement-breakpoint
ALTER TABLE "chunk_metadata" ADD CONSTRAINT "chunk_metadata_account_fk" FOREIGN KEY ("user_id","google_account_id") REFERENCES "public"."google_account"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_account_group" ADD CONSTRAINT "google_account_group_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_account_group_member" ADD CONSTRAINT "google_account_group_member_group_fk" FOREIGN KEY ("user_id","group_id") REFERENCES "public"."google_account_group"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_account_group_member" ADD CONSTRAINT "google_account_group_member_account_fk" FOREIGN KEY ("user_id","google_account_id") REFERENCES "public"."google_account"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "google_account_group_member_account_idx" ON "google_account_group_member" USING btree ("user_id","google_account_id");--> statement-breakpoint
CREATE TABLE "share" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"request_key" text NOT NULL,
	"request_fingerprint" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"public_token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"revoked_at" timestamp,
	CONSTRAINT "share_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "share_user_request_key_unique" UNIQUE("user_id","request_key"),
	CONSTRAINT "share_public_token_unique" UNIQUE("public_token"),
	CONSTRAINT "share_status_check" CHECK ("share"."status" in ('active', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "share_chunk" (
	"share_id" text NOT NULL,
	"user_id" text NOT NULL,
	"google_account_email" text NOT NULL,
	"file_id" text NOT NULL,
	"chunk_index" integer NOT NULL,
	"media_key" text NOT NULL,
	"sha1" text NOT NULL,
	"payload_size" integer NOT NULL,
	"is_last" boolean NOT NULL,
	CONSTRAINT "share_chunk_pk" PRIMARY KEY("share_id","user_id","google_account_email","file_id","chunk_index")
);
--> statement-breakpoint
CREATE TABLE "share_file" (
	"id" text NOT NULL,
	"share_id" text NOT NULL,
	"user_id" text NOT NULL,
	"google_account_email" text NOT NULL,
	"file_id" text NOT NULL,
	"file_hash" text NOT NULL,
	"name" text NOT NULL,
	"original_name" text,
	"folder" text NOT NULL,
	"relative_folder" text NOT NULL,
	"chunk_count" integer NOT NULL,
	"size" bigint NOT NULL,
	CONSTRAINT "share_file_pk" PRIMARY KEY("share_id","user_id","google_account_email","file_id"),
	CONSTRAINT "share_file_id_unique" UNIQUE("id")
);
--> statement-breakpoint
ALTER TABLE "share" ADD CONSTRAINT "share_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_chunk" ADD CONSTRAINT "share_chunk_file_fk" FOREIGN KEY ("share_id","user_id","google_account_email","file_id") REFERENCES "public"."share_file"("share_id","user_id","google_account_email","file_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_file" ADD CONSTRAINT "share_file_share_fk" FOREIGN KEY ("share_id","user_id") REFERENCES "public"."share"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "share_user_created_idx" ON "share" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE TABLE "file_location" (
	"user_id" text NOT NULL,
	"google_account_email" text NOT NULL,
	"media_key" text NOT NULL,
	"file_id" text NOT NULL,
	"name" text,
	"folder" text,
	CONSTRAINT "file_location_scope_pk" PRIMARY KEY("user_id","google_account_email","media_key","file_id")
);
--> statement-breakpoint
ALTER TABLE "file_location" ADD CONSTRAINT "file_location_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chunk_metadata_folder_idx" ON "chunk_metadata" USING btree ("user_id","google_account_id","folder" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "file_location_folder_idx" ON "file_location" USING btree ("user_id","google_account_email","folder" text_pattern_ops);