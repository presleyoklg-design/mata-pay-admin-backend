CREATE TABLE "sms_delivery_events" (
  "id" UUID NOT NULL,
  "provider" TEXT NOT NULL,
  "provider_message_id" TEXT,
  "recipient_masked" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "error_code" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "delivered_at" TIMESTAMP(3),
  CONSTRAINT "sms_delivery_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sms_delivery_events_created_at_status_idx" ON "sms_delivery_events"("created_at", "status");
CREATE INDEX "sms_delivery_events_provider_provider_message_id_idx" ON "sms_delivery_events"("provider", "provider_message_id");

CREATE TABLE "sms_operational_alerts" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledged_at" TIMESTAMP(3),
  "acknowledged_by_account_id" UUID,
  CONSTRAINT "sms_operational_alerts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sms_operational_alerts_status_created_at_idx" ON "sms_operational_alerts"("status", "created_at");
CREATE INDEX "sms_operational_alerts_code_created_at_idx" ON "sms_operational_alerts"("code", "created_at");
