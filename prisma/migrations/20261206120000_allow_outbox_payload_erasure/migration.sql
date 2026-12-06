ALTER TABLE "customer_email_outbox"
  ALTER COLUMN "payload_ciphertext" DROP NOT NULL,
  ALTER COLUMN "payload_nonce" DROP NOT NULL,
  ALTER COLUMN "payload_tag" DROP NOT NULL;
