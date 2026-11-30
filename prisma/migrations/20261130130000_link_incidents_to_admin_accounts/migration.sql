ALTER TABLE "security_incidents"
  ALTER COLUMN "reporter_account_id" TYPE UUID USING "reporter_account_id"::uuid,
  ALTER COLUMN "assigned_to_account_id" TYPE UUID USING "assigned_to_account_id"::uuid;

ALTER TABLE "security_corrective_actions"
  ALTER COLUMN "owner_account_id" TYPE UUID USING "owner_account_id"::uuid,
  ALTER COLUMN "verified_by_account_id" TYPE UUID USING "verified_by_account_id"::uuid;

ALTER TABLE "security_incident_reviews"
  ALTER COLUMN "reviewer_account_id" TYPE UUID USING "reviewer_account_id"::uuid;

ALTER TABLE "security_incidents"
  ADD CONSTRAINT "security_incidents_reporter_account_id_fkey"
  FOREIGN KEY ("reporter_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "security_incidents_assigned_to_account_id_fkey"
  FOREIGN KEY ("assigned_to_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "security_corrective_actions"
  ADD CONSTRAINT "security_corrective_actions_owner_account_id_fkey"
  FOREIGN KEY ("owner_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "security_corrective_actions_verified_by_account_id_fkey"
  FOREIGN KEY ("verified_by_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "security_incident_reviews"
  ADD CONSTRAINT "security_incident_reviews_reviewer_account_id_fkey"
  FOREIGN KEY ("reviewer_account_id") REFERENCES "admin_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
