CREATE TABLE "security_incident_sla_deliveries" (
  "id" UUID NOT NULL,
  "event_id" UUID NOT NULL,
  "recipient_account_id" UUID NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMP(3),
  "last_attempt_at" TIMESTAMP(3),
  "delivered_at" TIMESTAMP(3),
  "acknowledged_at" TIMESTAMP(3),
  "provider_message_id" TEXT,
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "security_incident_sla_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "security_incident_sla_deliveries_event_id_recipient_account_id_key"
ON "security_incident_sla_deliveries"("event_id", "recipient_account_id");

CREATE INDEX "security_incident_sla_deliveries_status_next_attempt_at_idx"
ON "security_incident_sla_deliveries"("status", "next_attempt_at");

CREATE INDEX "security_incident_sla_deliveries_recipient_account_id_status_idx"
ON "security_incident_sla_deliveries"("recipient_account_id", "status");

ALTER TABLE "security_incident_sla_deliveries"
ADD CONSTRAINT "security_incident_sla_deliveries_event_id_fkey"
FOREIGN KEY ("event_id") REFERENCES "security_incident_sla_events"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "security_incident_sla_deliveries"
ADD CONSTRAINT "security_incident_sla_deliveries_recipient_account_id_fkey"
FOREIGN KEY ("recipient_account_id") REFERENCES "admin_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
