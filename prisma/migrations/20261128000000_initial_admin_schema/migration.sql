CREATE TYPE "AdminAccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'DISABLED');
CREATE TYPE "PrivilegeLevel" AS ENUM ('P1', 'P2', 'P3', 'P4');
CREATE TYPE "AuditActorType" AS ENUM ('HUMAN', 'SYSTEM');
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'DENIED', 'FAILED');

CREATE TABLE "admin_accounts" (
    "id" UUID NOT NULL,
    "professional_identifier" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status" "AdminAccountStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "admin_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "admin_accounts_professional_identifier_key"
ON "admin_accounts"("professional_identifier");

CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "privilege_level" "PrivilegeLevel" NOT NULL,
    "is_system_role" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

CREATE TABLE "admin_account_roles" (
    "admin_account_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "admin_account_roles_pkey" PRIMARY KEY ("admin_account_id", "role_id")
);
CREATE INDEX "admin_account_roles_role_id_idx" ON "admin_account_roles"("role_id");

CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_id")
);
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

CREATE TABLE "audit_events" (
    "event_id" UUID NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "actor_account_id" TEXT NOT NULL,
    "actor_type" "AuditActorType" NOT NULL,
    "action" TEXT NOT NULL,
    "target_account_id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "outcome" "AuditOutcome" NOT NULL,
    "previous_event_hash" CHAR(64),
    "event_hash" CHAR(64) NOT NULL,
    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("event_id")
);
CREATE UNIQUE INDEX "audit_events_event_hash_key" ON "audit_events"("event_hash");
CREATE INDEX "audit_events_occurred_at_idx" ON "audit_events"("occurred_at");
CREATE INDEX "audit_events_actor_account_id_occurred_at_idx"
ON "audit_events"("actor_account_id", "occurred_at");
CREATE INDEX "audit_events_target_account_id_occurred_at_idx"
ON "audit_events"("target_account_id", "occurred_at");

CREATE TABLE "audit_chain_head" (
    "id" TEXT NOT NULL,
    "event_hash" CHAR(64),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "audit_chain_head_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "audit_chain_head_event_hash_key"
ON "audit_chain_head"("event_hash");

ALTER TABLE "admin_account_roles"
ADD CONSTRAINT "admin_account_roles_admin_account_id_fkey"
FOREIGN KEY ("admin_account_id") REFERENCES "admin_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_account_roles"
ADD CONSTRAINT "admin_account_roles_role_id_fkey"
FOREIGN KEY ("role_id") REFERENCES "roles"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "role_permissions"
ADD CONSTRAINT "role_permissions_role_id_fkey"
FOREIGN KEY ("role_id") REFERENCES "roles"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "role_permissions"
ADD CONSTRAINT "role_permissions_permission_id_fkey"
FOREIGN KEY ("permission_id") REFERENCES "permissions"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
