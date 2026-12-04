CREATE TYPE "CustomerAccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'DISABLED');

CREATE TABLE "customer_accounts" (
  "id" UUID NOT NULL,
  "full_name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "password_hash" TEXT NOT NULL,
  "status" "CustomerAccountStatus" NOT NULL DEFAULT 'PENDING',
  "email_verified_at" TIMESTAMP(3),
  "birth_date" DATE,
  "birth_place" TEXT,
  "gender" TEXT,
  "country" TEXT,
  "city" TEXT,
  "district" TEXT,
  "neighborhood" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_email_verifications" (
  "id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "code_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_email_verifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "customer_sessions" (
  "id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "token_hash" CHAR(64) NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customer_accounts_email_key" ON "customer_accounts"("email");
CREATE UNIQUE INDEX "customer_accounts_phone_key" ON "customer_accounts"("phone");
CREATE INDEX "customer_accounts_status_created_at_idx" ON "customer_accounts"("status", "created_at");
CREATE INDEX "customer_email_verifications_customer_id_consumed_at_expires_at_idx"
  ON "customer_email_verifications"("customer_id", "consumed_at", "expires_at");
CREATE INDEX "customer_email_verifications_expires_at_idx" ON "customer_email_verifications"("expires_at");
CREATE UNIQUE INDEX "customer_sessions_token_hash_key" ON "customer_sessions"("token_hash");
CREATE INDEX "customer_sessions_customer_id_expires_at_idx" ON "customer_sessions"("customer_id", "expires_at");

ALTER TABLE "customer_email_verifications"
  ADD CONSTRAINT "customer_email_verifications_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customer_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_sessions"
  ADD CONSTRAINT "customer_sessions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customer_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
