CREATE SEQUENCE IF NOT EXISTS "records_rev_seq";
--> statement-breakpoint
CREATE TABLE "records" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"data" jsonb NOT NULL,
	"field_times" jsonb NOT NULL,
	"rev" bigint DEFAULT nextval('records_rev_seq') NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "records_rev_idx" ON "records" USING btree ("rev");
--> statement-breakpoint
-- The kinds and lists Lelo starts with. Fixed ids, so every device agrees on them. Times of 0 mean any edit wins.
INSERT INTO "records" ("id", "type", "data", "field_times") VALUES
 ('people', 'kind', '{"name":"People","colour":"people","order":1,"deleted":false}', '{"name":0,"colour":0,"order":0,"deleted":0}'),
 ('work', 'kind', '{"name":"Work","colour":"work","order":2,"deleted":false}', '{"name":0,"colour":0,"order":0,"deleted":0}'),
 ('errands', 'kind', '{"name":"Errands","colour":"errands","order":3,"deleted":false}', '{"name":0,"colour":0,"order":0,"deleted":0}'),
 ('projects', 'list', '{"name":"Projects","order":1,"deleted":false}', '{"name":0,"order":0,"deleted":0}'),
 ('groceries', 'list', '{"name":"Groceries","order":2,"deleted":false}', '{"name":0,"order":0,"deleted":0}');