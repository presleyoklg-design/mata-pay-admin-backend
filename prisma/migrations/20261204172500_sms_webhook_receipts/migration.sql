CREATE TABLE "sms_webhook_receipts" (
  "id" UUID NOT NULL,
  "provider" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_webhook_receipts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sms_webhook_receipts_idempotency_key_key"
  ON "sms_webhook_receipts"("idempotency_key");
CREATE INDEX "sms_webhook_receipts_provider_received_at_idx"
  ON "sms_webhook_receipts"("provider", "received_at");
