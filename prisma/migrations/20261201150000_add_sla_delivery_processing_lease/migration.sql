ALTER TABLE "security_incident_sla_deliveries"
ADD COLUMN "processing_started_at" TIMESTAMP(3);

CREATE INDEX "security_incident_sla_deliveries_status_processing_started_at_idx"
ON "security_incident_sla_deliveries"("status", "processing_started_at");
