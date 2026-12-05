DROP INDEX "admin_org_memberships_admin_account_id_org_unit_id_key";
CREATE INDEX "admin_org_memberships_admin_account_id_org_unit_id_ends_at_idx"
  ON "admin_org_memberships"("admin_account_id", "org_unit_id", "ends_at");
