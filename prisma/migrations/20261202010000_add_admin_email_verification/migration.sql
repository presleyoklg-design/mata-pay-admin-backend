-- Add administrator email identity and short-lived verification challenges.
ALTER TABLE "admin_accounts"
  ADD COLUMN "email" TEXT,
  ADD COLUMN "pending_email" TEXT,
  ADD COLUMN "email_verified_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "admin_accounts_email_key"
  ON "admin_accounts"("email");

CREATE UNIQUE INDEX "admin_accounts_pending_email_key"
  ON "admin_accounts"("pending_email");

CREATE TABLE "admin_email_verifications" (
  "id" UUID NOT NULL,
  "admin_account_id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_email_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "admin_email_verifications_admin_account_id_consumed_at_expires_at_idx"
  ON "admin_email_verifications"("admin_account_id", "consumed_at", "expires_at");

CREATE INDEX "admin_email_verifications_expires_at_idx"
  ON "admin_email_verifications"("expires_at");

ALTER TABLE "admin_email_verifications"
  ADD CONSTRAINT "admin_email_verifications_admin_account_id_fkey"
  FOREIGN KEY ("admin_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
