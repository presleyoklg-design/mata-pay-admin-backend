ALTER TABLE "admin_tasks" ADD COLUMN "org_unit_id" UUID;
CREATE INDEX "admin_tasks_org_unit_id_status_due_at_idx" ON "admin_tasks"("org_unit_id", "status", "due_at");
ALTER TABLE "admin_tasks"
  ADD CONSTRAINT "admin_tasks_org_unit_id_fkey"
  FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
