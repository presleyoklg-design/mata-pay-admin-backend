CREATE TABLE "customer_case_assignments" (
  "id" UUID NOT NULL,
  "customer_request_id" UUID NOT NULL,
  "assigned_admin_id" UUID NOT NULL,
  "assigned_by_admin_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  CONSTRAINT "customer_case_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_case_assignments_request_fkey" FOREIGN KEY ("customer_request_id") REFERENCES "customer_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "customer_case_assignments_assignee_fkey" FOREIGN KEY ("assigned_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "customer_case_assignments_assigner_fkey" FOREIGN KEY ("assigned_by_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "customer_case_assignments_assigned_admin_id_revoked_at_expires_at_idx"
ON "customer_case_assignments"("assigned_admin_id", "revoked_at", "expires_at");
CREATE INDEX "customer_case_assignments_customer_request_id_revoked_at_idx"
ON "customer_case_assignments"("customer_request_id", "revoked_at");
CREATE UNIQUE INDEX "customer_case_assignments_one_active_per_request"
ON "customer_case_assignments"("customer_request_id") WHERE "revoked_at" IS NULL;
