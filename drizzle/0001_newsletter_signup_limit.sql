CREATE TABLE "NewsletterSignupLimit" (
	"ipHash" varchar(64) PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "newsletter_limit_expiry" ON "NewsletterSignupLimit" USING btree ("expiresAt");