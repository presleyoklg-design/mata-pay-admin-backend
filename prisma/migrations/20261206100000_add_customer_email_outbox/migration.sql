CREATE TABLE "customer_email_outbox" (
  "id" UUID NOT NULL,
  "verification_id" UUID NOT NULL,
  "recipient_email" TEXT NOT NULL,
  "payload_ciphertext" BYTEA NOT NULL,
  "payload_nonce" BYTEA NOT NULL,
  "payload_tag" BYTEA NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMP(3),
  "processing_started_at" TIMESTAMP(3),
  "delivered_at" TIMESTAMP(3),
  "provider_message_id" TEXT,
  "last_error_category" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_email_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_email_outbox_verification_id_fkey"
    FOREIGN KEY ("verification_id") REFERENCES "customer_email_verifications"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "customer_email_outbox_verification_id_key"
  ON "customer_email_outbox"("verification_id");
CREATE INDEX "customer_email_outbox_status_next_attempt_at_idx"
  ON "customer_email_outbox"("status", "next_attempt_at");
CREATE INDEX "customer_email_outbox_status_processing_started_at_idx"
  ON "customer_email_outbox"("status", "processing_started_at");
