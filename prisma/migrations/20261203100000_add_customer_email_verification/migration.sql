ALTER TYPE "CustomerAccountStatus" ADD VALUE 'PENDING';
ALTER TABLE "customer_accounts" ADD COLUMN "email_verified_at" TIMESTAMP(3);

ALTER TABLE "customer_accounts" ALTER COLUMN "status" SET DEFAULT 'PENDING';
UPDATE "customer_accounts" SET "status" = 'PENDING', "email_verified_at" = NULL;

CREATE TABLE "customer_email_verifications" (
  "id" UUID NOT NULL,
  "customer_account_id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_email_verifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_email_verifications_customer_account_id_fkey"
    FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "customer_email_verifications_customer_account_id_consumed_at_expires_at_idx"
  ON "customer_email_verifications"("customer_account_id", "consumed_at", "expires_at");
CREATE INDEX "customer_email_verifications_expires_at_idx"
  ON "customer_email_verifications"("expires_at");
