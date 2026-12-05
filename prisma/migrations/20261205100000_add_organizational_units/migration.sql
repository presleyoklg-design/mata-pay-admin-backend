CREATE TYPE "OrgUnitStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "AdminOrgMembershipRole" AS ENUM ('MEMBER', 'MANAGER');

CREATE TABLE "org_units" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "status" "OrgUnitStatus" NOT NULL DEFAULT 'ACTIVE',
  "parent_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "org_units_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_org_memberships" (
  "id" UUID NOT NULL,
  "admin_account_id" UUID NOT NULL,
  "org_unit_id" UUID NOT NULL,
  "role" "AdminOrgMembershipRole" NOT NULL DEFAULT 'MEMBER',
  "starts_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ends_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_org_memberships_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "org_units_code_key" ON "org_units"("code");
CREATE INDEX "org_units_parent_id_status_idx" ON "org_units"("parent_id", "status");
CREATE UNIQUE INDEX "admin_org_memberships_admin_account_id_org_unit_id_key" ON "admin_org_memberships"("admin_account_id", "org_unit_id");
CREATE INDEX "admin_org_memberships_org_unit_id_role_ends_at_idx" ON "admin_org_memberships"("org_unit_id", "role", "ends_at");
CREATE INDEX "admin_org_memberships_admin_account_id_ends_at_idx" ON "admin_org_memberships"("admin_account_id", "ends_at");

ALTER TABLE "org_units"
  ADD CONSTRAINT "org_units_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "org_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_org_memberships"
  ADD CONSTRAINT "admin_org_memberships_admin_account_id_fkey"
  FOREIGN KEY ("admin_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "admin_org_memberships_org_unit_id_fkey"
  FOREIGN KEY ("org_unit_id") REFERENCES "org_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
