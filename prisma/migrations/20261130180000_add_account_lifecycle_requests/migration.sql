CREATE TYPE "AdminAccountLifecycleAction" AS ENUM ('ACTIVATE', 'SUSPEND', 'REACTIVATE', 'DISABLE');
CREATE TYPE "AdminAccountLifecycleRequestStatus" AS ENUM ('REQUESTED', 'REJECTED', 'CANCELLED', 'APPLIED', 'EXPIRED');

CREATE TABLE "admin_account_lifecycle_requests" (
  "id" UUID NOT NULL,
  "action" "AdminAccountLifecycleAction" NOT NULL,
  "status" "AdminAccountLifecycleRequestStatus" NOT NULL DEFAULT 'REQUESTED',
  "requested_by_account_id" UUID NOT NULL,
  "target_account_id" UUID NOT NULL,
  "decided_by_account_id" UUID,
  "reason" TEXT NOT NULL,
  "decision_reason" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "decided_at" TIMESTAMP(3),
  "applied_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "admin_account_lifecycle_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "admin_account_lifecycle_requests_status_expires_at_created_at_idx"
  ON "admin_account_lifecycle_requests"("status", "expires_at", "created_at");
CREATE INDEX "admin_account_lifecycle_requests_requested_by_account_id_created_at_idx"
  ON "admin_account_lifecycle_requests"("requested_by_account_id", "created_at");
CREATE INDEX "admin_account_lifecycle_requests_target_account_id_created_at_idx"
  ON "admin_account_lifecycle_requests"("target_account_id", "created_at");

ALTER TABLE "admin_account_lifecycle_requests"
  ADD CONSTRAINT "admin_account_lifecycle_requests_requested_by_account_id_fkey"
  FOREIGN KEY ("requested_by_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_account_lifecycle_requests"
  ADD CONSTRAINT "admin_account_lifecycle_requests_target_account_id_fkey"
  FOREIGN KEY ("target_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_account_lifecycle_requests"
  ADD CONSTRAINT "admin_account_lifecycle_requests_decided_by_account_id_fkey"
  FOREIGN KEY ("decided_by_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
