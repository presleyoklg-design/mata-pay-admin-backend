CREATE TYPE "AdminInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

CREATE TABLE "admin_invitations" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "role_id" UUID NOT NULL,
  "invited_by_account_id" UUID NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "status" "AdminInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "expires_at" TIMESTAMP(3) NOT NULL,
  "accepted_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "admin_invitations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_invitations_role_id_fkey"
    FOREIGN KEY ("role_id") REFERENCES "roles"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "admin_invitations_invited_by_account_id_fkey"
    FOREIGN KEY ("invited_by_account_id") REFERENCES "admin_accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "admin_invitations_token_hash_key" ON "admin_invitations"("token_hash");
CREATE INDEX "admin_invitations_email_status_expires_at_idx"
  ON "admin_invitations"("email", "status", "expires_at");
CREATE INDEX "admin_invitations_invited_by_account_id_created_at_idx"
  ON "admin_invitations"("invited_by_account_id", "created_at");

CREATE UNIQUE INDEX "admin_invitations_one_pending_per_email_key"
  ON "admin_invitations"("email") WHERE "status" = 'PENDING';
