CREATE TYPE "SecurityIncidentSeverity" AS ENUM ('S1', 'S2', 'S3', 'S4');
CREATE TYPE "SecurityIncidentStatus" AS ENUM ('REPORTED', 'QUALIFYING', 'TAKEN_IN_CHARGE', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED', 'REOPENED');
CREATE TYPE "CorrectiveActionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'CANCELLED');

CREATE TABLE "security_incidents" (
  "id" UUID NOT NULL,
  "reference" TEXT NOT NULL,
  "reporter_account_id" TEXT NOT NULL,
  "assigned_to_account_id" TEXT,
  "severity" "SecurityIncidentSeverity" NOT NULL,
  "status" "SecurityIncidentStatus" NOT NULL DEFAULT 'REPORTED',
  "category" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "first_response_due_at" TIMESTAMP(3),
  "first_responded_at" TIMESTAMP(3),
  "resolution_summary" TEXT,
  "resolved_at" TIMESTAMP(3),
  "closed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "security_incidents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "security_incidents_reference_key" ON "security_incidents"("reference");
CREATE INDEX "security_incidents_status_severity_created_at_idx" ON "security_incidents"("status", "severity", "created_at");
CREATE INDEX "security_incidents_assigned_to_account_id_status_idx" ON "security_incidents"("assigned_to_account_id", "status");
CREATE INDEX "security_incidents_first_response_due_at_first_responded_at_idx" ON "security_incidents"("first_response_due_at", "first_responded_at");

CREATE TABLE "security_corrective_actions" (
  "id" UUID NOT NULL,
  "incident_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "owner_account_id" TEXT NOT NULL,
  "due_at" TIMESTAMP(3),
  "status" "CorrectiveActionStatus" NOT NULL DEFAULT 'OPEN',
  "evidence_ref" TEXT,
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "security_corrective_actions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "security_corrective_actions_incident_id_status_idx" ON "security_corrective_actions"("incident_id", "status");
CREATE INDEX "security_corrective_actions_owner_account_id_status_due_at_idx" ON "security_corrective_actions"("owner_account_id", "status", "due_at");

CREATE TABLE "security_incident_reviews" (
  "id" UUID NOT NULL,
  "incident_id" UUID NOT NULL,
  "reviewer_account_id" TEXT NOT NULL,
  "findings" TEXT NOT NULL,
  "root_cause" TEXT NOT NULL,
  "lessons_learned" TEXT NOT NULL,
  "reviewed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "security_incident_reviews_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "security_incident_reviews_incident_id_key" ON "security_incident_reviews"("incident_id");

ALTER TABLE "security_corrective_actions"
ADD CONSTRAINT "security_corrective_actions_incident_id_fkey"
FOREIGN KEY ("incident_id") REFERENCES "security_incidents"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "security_incident_reviews"
ADD CONSTRAINT "security_incident_reviews_incident_id_fkey"
FOREIGN KEY ("incident_id") REFERENCES "security_incidents"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
