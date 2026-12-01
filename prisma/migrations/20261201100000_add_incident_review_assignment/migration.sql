ALTER TABLE "security_incidents"
ADD COLUMN "reviewer_account_id" UUID;

ALTER TABLE "security_incidents"
ADD CONSTRAINT "security_incidents_reviewer_account_id_fkey"
FOREIGN KEY ("reviewer_account_id") REFERENCES "admin_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "security_incidents_reviewer_account_id_status_idx"
ON "security_incidents"("reviewer_account_id", "status");
