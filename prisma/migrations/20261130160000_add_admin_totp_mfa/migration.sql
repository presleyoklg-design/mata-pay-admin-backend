ALTER TABLE "admin_accounts"
  ADD COLUMN "totp_secret_encrypted" TEXT,
  ADD COLUMN "totp_pending_secret_encrypted" TEXT,
  ADD COLUMN "totp_pending_expires_at" TIMESTAMP(3),
  ADD COLUMN "totp_enabled_at" TIMESTAMP(3),
  ADD COLUMN "totp_recovery_code_hashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "admin_login_challenges" (
  "id" UUID NOT NULL,
  "admin_account_id" UUID NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_login_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_login_challenges_token_hash_key"
  ON "admin_login_challenges"("token_hash");
CREATE INDEX "admin_login_challenges_admin_account_id_expires_at_idx"
  ON "admin_login_challenges"("admin_account_id", "expires_at");
ALTER TABLE "admin_login_challenges"
  ADD CONSTRAINT "admin_login_challenges_admin_account_id_fkey"
  FOREIGN KEY ("admin_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
