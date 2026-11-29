CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "admin_account_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_sessions_token_hash_key"
ON "admin_sessions"("token_hash");

CREATE INDEX "admin_sessions_admin_account_id_expires_at_idx"
ON "admin_sessions"("admin_account_id", "expires_at");

ALTER TABLE "admin_sessions"
ADD CONSTRAINT "admin_sessions_admin_account_id_fkey"
FOREIGN KEY ("admin_account_id") REFERENCES "admin_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
