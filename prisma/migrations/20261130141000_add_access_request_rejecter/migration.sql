ALTER TABLE "access_change_requests"
  ADD COLUMN "rejected_by_account_id" UUID;

ALTER TABLE "access_change_requests"
  ADD CONSTRAINT "access_change_requests_rejected_by_account_id_fkey"
  FOREIGN KEY ("rejected_by_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
