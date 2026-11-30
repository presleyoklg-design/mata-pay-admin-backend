CREATE TYPE "AccessChangeKind" AS ENUM (
  'ROLE_ASSIGN',
  'ROLE_REVOKE',
  'PERMISSION_ASSIGN',
  'PERMISSION_REVOKE'
);

CREATE TYPE "AccessChangeRequestStatus" AS ENUM (
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'APPLIED',
  'EXPIRED'
);

CREATE TABLE "access_change_requests" (
  "id" UUID NOT NULL,
  "kind" "AccessChangeKind" NOT NULL,
  "status" "AccessChangeRequestStatus" NOT NULL DEFAULT 'REQUESTED',
  "requested_by_account_id" UUID NOT NULL,
  "target_account_id" UUID,
  "target_role_id" UUID NOT NULL,
  "permission_id" UUID,
  "approved_by_account_id" UUID,
  "reason" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "approved_at" TIMESTAMP(3),
  "applied_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "access_change_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "access_change_requests_kind_target_check" CHECK (
    ("kind" IN ('ROLE_ASSIGN', 'ROLE_REVOKE') AND "target_account_id" IS NOT NULL AND "permission_id" IS NULL)
    OR
    ("kind" IN ('PERMISSION_ASSIGN', 'PERMISSION_REVOKE') AND "target_account_id" IS NULL AND "permission_id" IS NOT NULL)
  ),
  CONSTRAINT "access_change_requests_requester_not_target_check" CHECK (
    "target_account_id" IS NULL OR "requested_by_account_id" <> "target_account_id"
  )
);

CREATE INDEX "access_change_requests_status_expires_at_created_at_idx"
  ON "access_change_requests"("status", "expires_at", "created_at");
CREATE INDEX "access_change_requests_requested_by_account_id_created_at_idx"
  ON "access_change_requests"("requested_by_account_id", "created_at");
CREATE INDEX "access_change_requests_target_account_id_created_at_idx"
  ON "access_change_requests"("target_account_id", "created_at");

ALTER TABLE "access_change_requests"
  ADD CONSTRAINT "access_change_requests_requested_by_account_id_fkey"
  FOREIGN KEY ("requested_by_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "access_change_requests_target_account_id_fkey"
  FOREIGN KEY ("target_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "access_change_requests_approved_by_account_id_fkey"
  FOREIGN KEY ("approved_by_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "access_change_requests_target_role_id_fkey"
  FOREIGN KEY ("target_role_id") REFERENCES "roles"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "access_change_requests_permission_id_fkey"
  FOREIGN KEY ("permission_id") REFERENCES "permissions"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
