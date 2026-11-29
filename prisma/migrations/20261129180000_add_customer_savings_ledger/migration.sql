CREATE TYPE "CustomerLedgerDirection" AS ENUM ('CREDIT', 'DEBIT');

CREATE TABLE "customer_savings_accounts" (
  "id" UUID NOT NULL,
  "customer_account_id" UUID NOT NULL,
  "product_code" TEXT NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'XAF',
  "balance" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_savings_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_savings_accounts_customer_account_id_product_code_key"
ON "customer_savings_accounts"("customer_account_id", "product_code");
CREATE INDEX "customer_savings_accounts_customer_account_id_idx"
ON "customer_savings_accounts"("customer_account_id");
ALTER TABLE "customer_savings_accounts"
ADD CONSTRAINT "customer_savings_accounts_customer_account_id_fkey"
FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "customer_ledger_entries" (
  "id" UUID NOT NULL,
  "reference" TEXT NOT NULL,
  "savings_account_id" UUID NOT NULL,
  "customer_request_id" UUID NOT NULL,
  "amount" INTEGER NOT NULL,
  "direction" "CustomerLedgerDirection" NOT NULL,
  "balance_after" INTEGER NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'XAF',
  "posted_by_admin_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_ledger_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_ledger_entries_reference_key" ON "customer_ledger_entries"("reference");
CREATE UNIQUE INDEX "customer_ledger_entries_customer_request_id_key" ON "customer_ledger_entries"("customer_request_id");
CREATE INDEX "customer_ledger_entries_savings_account_id_created_at_idx"
ON "customer_ledger_entries"("savings_account_id", "created_at");
ALTER TABLE "customer_ledger_entries"
ADD CONSTRAINT "customer_ledger_entries_savings_account_id_fkey"
FOREIGN KEY ("savings_account_id") REFERENCES "customer_savings_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_ledger_entries"
ADD CONSTRAINT "customer_ledger_entries_customer_request_id_fkey"
FOREIGN KEY ("customer_request_id") REFERENCES "customer_requests"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_ledger_entries"
ADD CONSTRAINT "customer_ledger_entries_posted_by_admin_id_fkey"
FOREIGN KEY ("posted_by_admin_id") REFERENCES "admin_accounts"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
