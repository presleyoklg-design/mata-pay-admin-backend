CREATE TYPE "CustomerAccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'DISABLED');
CREATE TYPE "CustomerVerificationChannel" AS ENUM ('PHONE', 'EMAIL');
CREATE TYPE "CustomerVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'EXPIRED');
CREATE TYPE "CustomerRequestType" AS ENUM ('SAVINGS_DEPOSIT', 'MONTHLY_WITHDRAWAL');
CREATE TYPE "CustomerRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "customer_accounts" (
    "id" UUID NOT NULL,
    "phone_number" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "status" "CustomerAccountStatus" NOT NULL DEFAULT 'PENDING',
    "phone_verified_at" TIMESTAMP(3),
    "email_verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_accounts_phone_number_key" ON "customer_accounts"("phone_number");
CREATE UNIQUE INDEX "customer_accounts_email_key" ON "customer_accounts"("email");

CREATE TABLE "customer_sessions" (
    "id" UUID NOT NULL,
    "customer_account_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_sessions_token_hash_key" ON "customer_sessions"("token_hash");
CREATE INDEX "customer_sessions_customer_account_id_expires_at_idx" ON "customer_sessions"("customer_account_id", "expires_at");

CREATE TABLE "customer_verifications" (
    "id" UUID NOT NULL,
    "customer_account_id" UUID NOT NULL,
    "channel" "CustomerVerificationChannel" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "status" "CustomerVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customer_verifications_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_verifications_token_hash_key" ON "customer_verifications"("token_hash");
CREATE INDEX "customer_verifications_customer_account_id_channel_status_idx" ON "customer_verifications"("customer_account_id", "channel", "status");

CREATE TABLE "customer_requests" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_account_id" UUID NOT NULL,
    "type" "CustomerRequestType" NOT NULL,
    "status" "CustomerRequestStatus" NOT NULL DEFAULT 'PENDING',
    "product_code" TEXT,
    "amount" INTEGER,
    "currency" CHAR(3) NOT NULL DEFAULT 'XAF',
    "payment_channel" TEXT,
    "payment_reference" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),
    "decided_by_admin_id" UUID,
    "verification_note" TEXT,
    "rejection_reason" TEXT,
    "receipt_reference" TEXT,
    CONSTRAINT "customer_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_requests_reference_key" ON "customer_requests"("reference");
CREATE UNIQUE INDEX "customer_requests_idempotency_key_key" ON "customer_requests"("idempotency_key");
CREATE UNIQUE INDEX "customer_requests_receipt_reference_key" ON "customer_requests"("receipt_reference");
CREATE INDEX "customer_requests_status_type_requested_at_idx" ON "customer_requests"("status", "type", "requested_at");
CREATE INDEX "customer_requests_customer_account_id_requested_at_idx" ON "customer_requests"("customer_account_id", "requested_at");

ALTER TABLE "customer_sessions"
ADD CONSTRAINT "customer_sessions_customer_account_id_fkey"
FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_verifications"
ADD CONSTRAINT "customer_verifications_customer_account_id_fkey"
FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_requests"
ADD CONSTRAINT "customer_requests_customer_account_id_fkey"
FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_requests"
ADD CONSTRAINT "customer_requests_decided_by_admin_id_fkey"
FOREIGN KEY ("decided_by_admin_id") REFERENCES "admin_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
