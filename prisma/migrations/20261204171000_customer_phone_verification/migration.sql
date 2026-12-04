ALTER TABLE "customer_accounts"
  ALTER COLUMN "email" DROP NOT NULL;

ALTER TABLE "customer_accounts"
  ADD COLUMN "phone_verified_at" TIMESTAMPTZ;

CREATE TABLE "customer_phone_verifications" (
  "id" UUID NOT NULL,
  "customer_account_id" UUID NOT NULL,
  "phone" TEXT NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_phone_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "customer_phone_verifications_customer_account_id_consumed_at_expires_at_idx"
  ON "customer_phone_verifications"("customer_account_id", "consumed_at", "expires_at");
CREATE INDEX "customer_phone_verifications_expires_at_idx"
  ON "customer_phone_verifications"("expires_at");

ALTER TABLE "customer_phone_verifications"
  ADD CONSTRAINT "customer_phone_verifications_customer_account_id_fkey"
  FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
