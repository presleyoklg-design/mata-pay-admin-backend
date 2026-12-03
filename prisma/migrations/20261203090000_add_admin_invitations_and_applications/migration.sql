CREATE TYPE "AdminInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED', 'DECLINED');
CREATE TYPE "AdminApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'NEEDS_INFORMATION', 'APPROVED', 'REJECTED', 'WITHDRAWN');

CREATE TABLE "admin_invitations" (
  "id" UUID NOT NULL,
  "invitee_email" TEXT NOT NULL,
  "customer_account_id" UUID,
  "role_id" UUID NOT NULL,
  "service_code" TEXT NOT NULL,
  "organization_scope" TEXT NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "status" "AdminInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "created_by_admin_id" UUID NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "accepted_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "admin_invitations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_applications" (
  "id" UUID NOT NULL,
  "invitation_id" UUID NOT NULL,
  "customer_account_id" UUID NOT NULL,
  "legal_name" TEXT NOT NULL,
  "first_names" TEXT NOT NULL,
  "contact_phone" TEXT NOT NULL,
  "requested_job_title" TEXT NOT NULL,
  "service_code" TEXT NOT NULL,
  "professional_summary" TEXT,
  "supporting_document_refs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" "AdminApplicationStatus" NOT NULL DEFAULT 'DRAFT',
  "submitted_at" TIMESTAMP(3),
  "reviewed_by_admin_id" UUID,
  "reviewed_at" TIMESTAMP(3),
  "review_note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "admin_applications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_invitations_token_hash_key" ON "admin_invitations"("token_hash");
CREATE INDEX "admin_invitations_invitee_email_status_expires_at_idx" ON "admin_invitations"("invitee_email", "status", "expires_at");
CREATE INDEX "admin_invitations_customer_account_id_status_idx" ON "admin_invitations"("customer_account_id", "status");
CREATE INDEX "admin_invitations_created_by_admin_id_created_at_idx" ON "admin_invitations"("created_by_admin_id", "created_at");

CREATE UNIQUE INDEX "admin_applications_invitation_id_key" ON "admin_applications"("invitation_id");
CREATE UNIQUE INDEX "admin_applications_customer_account_id_key" ON "admin_applications"("customer_account_id");
CREATE INDEX "admin_applications_status_submitted_at_idx" ON "admin_applications"("status", "submitted_at");
CREATE INDEX "admin_applications_reviewed_by_admin_id_reviewed_at_idx" ON "admin_applications"("reviewed_by_admin_id", "reviewed_at");

ALTER TABLE "admin_invitations" ADD CONSTRAINT "admin_invitations_customer_account_id_fkey"
  FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_invitations" ADD CONSTRAINT "admin_invitations_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_invitations" ADD CONSTRAINT "admin_invitations_created_by_admin_id_fkey"
  FOREIGN KEY ("created_by_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "admin_applications" ADD CONSTRAINT "admin_applications_invitation_id_fkey"
  FOREIGN KEY ("invitation_id") REFERENCES "admin_invitations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_applications" ADD CONSTRAINT "admin_applications_customer_account_id_fkey"
  FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_applications" ADD CONSTRAINT "admin_applications_reviewed_by_admin_id_fkey"
  FOREIGN KEY ("reviewed_by_admin_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
