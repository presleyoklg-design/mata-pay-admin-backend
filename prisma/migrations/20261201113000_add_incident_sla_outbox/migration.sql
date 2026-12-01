CREATE TABLE "security_incident_sla_events" (
  "id" UUID NOT NULL,
  "incident_id" UUID NOT NULL,
  "event_key" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "recipient_account_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dispatched_at" TIMESTAMP(3),
  "last_error" TEXT,
  CONSTRAINT "security_incident_sla_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "security_incident_sla_events_event_key_key"
ON "security_incident_sla_events"("event_key");

CREATE INDEX "security_incident_sla_events_status_detected_at_idx"
ON "security_incident_sla_events"("status", "detected_at");

CREATE INDEX "security_incident_sla_events_incident_id_detected_at_idx"
ON "security_incident_sla_events"("incident_id", "detected_at");

ALTER TABLE "security_incident_sla_events"
ADD CONSTRAINT "security_incident_sla_events_incident_id_fkey"
FOREIGN KEY ("incident_id") REFERENCES "security_incidents"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
