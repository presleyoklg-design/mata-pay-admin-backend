-- Cash operations foundation. No real-money execution is enabled by this migration.
CREATE TYPE "SavingsProductType" AS ENUM ('SIMPLE', 'BLOCKED', 'MOBIKISI');
CREATE TYPE "SavingsAccountStatus" AS ENUM ('ACTIVE', 'FROZEN', 'CLOSED');
CREATE TYPE "CashRegisterStatus" AS ENUM ('OPEN', 'CLOSED', 'SUSPENDED');
CREATE TYPE "CashOperationType" AS ENUM ('DEPOSIT', 'WITHDRAWAL');
CREATE TYPE "CashOperationStatus" AS ENUM ('PENDING_CONFIRMATION', 'CONFIRMED', 'REJECTED', 'CANCELLED');
CREATE TYPE "LedgerEntryType" AS ENUM ('CREDIT', 'DEBIT', 'REVERSAL');

CREATE TABLE "savings_accounts" (
  "id" UUID NOT NULL,
  "account_number" TEXT NOT NULL,
  "customer_account_id" UUID NOT NULL,
  "product_type" "SavingsProductType" NOT NULL,
  "status" "SavingsAccountStatus" NOT NULL DEFAULT 'ACTIVE',
  "currency" VARCHAR(3) NOT NULL DEFAULT 'XAF',
  "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "savings_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "savings_accounts_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$')
);

CREATE TABLE "cash_registers" (
  "id" UUID NOT NULL,
  "register_code" TEXT NOT NULL,
  "branch_code" TEXT NOT NULL,
  "status" "CashRegisterStatus" NOT NULL DEFAULT 'OPEN',
  "opening_float" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "closing_declared_amount" DECIMAL(18,2),
  "opened_by_account_id" UUID NOT NULL,
  "closed_by_account_id" UUID,
  "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "cash_registers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_registers_opening_float_check" CHECK ("opening_float" >= 0),
  CONSTRAINT "cash_registers_closing_amount_check" CHECK ("closing_declared_amount" IS NULL OR "closing_declared_amount" >= 0)
);

CREATE TABLE "cash_operations" (
  "id" UUID NOT NULL,
  "reference" TEXT NOT NULL,
  "savings_account_id" UUID NOT NULL,
  "cash_register_id" UUID NOT NULL,
  "type" "CashOperationType" NOT NULL,
  "status" "CashOperationStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'XAF',
  "description" TEXT,
  "received_by_account_id" UUID NOT NULL,
  "confirmed_by_account_id" UUID,
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "confirmed_at" TIMESTAMP(3),
  "rejected_at" TIMESTAMP(3),
  "rejection_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "cash_operations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_operations_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "cash_operations_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "cash_operations_confirmation_check" CHECK (
    ("status" <> 'CONFIRMED') OR ("confirmed_at" IS NOT NULL AND "confirmed_by_account_id" IS NOT NULL AND "confirmed_by_account_id" = "received_by_account_id")
  ),
  CONSTRAINT "cash_operations_rejection_check" CHECK (
    ("status" <> 'REJECTED') OR ("rejected_at" IS NOT NULL AND "rejection_reason" IS NOT NULL)
  )
);

CREATE TABLE "ledger_entries" (
  "id" UUID NOT NULL,
  "savings_account_id" UUID NOT NULL,
  "cash_operation_id" UUID,
  "type" "LedgerEntryType" NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'XAF',
  "reason" TEXT NOT NULL,
  "recorded_by_id" UUID NOT NULL,
  "reversal_of_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_entries_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "ledger_entries_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "ledger_entries_reversal_type_check" CHECK (
    ("type" = 'REVERSAL' AND "reversal_of_id" IS NOT NULL) OR
    ("type" <> 'REVERSAL' AND "reversal_of_id" IS NULL)
  )
);

CREATE UNIQUE INDEX "savings_accounts_account_number_key" ON "savings_accounts"("account_number");
CREATE INDEX "savings_accounts_customer_account_id_status_idx" ON "savings_accounts"("customer_account_id", "status");
CREATE INDEX "savings_accounts_product_type_status_idx" ON "savings_accounts"("product_type", "status");
CREATE UNIQUE INDEX "cash_registers_register_code_key" ON "cash_registers"("register_code");
CREATE INDEX "cash_registers_branch_code_status_idx" ON "cash_registers"("branch_code", "status");
CREATE INDEX "cash_registers_opened_by_account_id_opened_at_idx" ON "cash_registers"("opened_by_account_id", "opened_at");
CREATE UNIQUE INDEX "cash_operations_reference_key" ON "cash_operations"("reference");
CREATE INDEX "cash_operations_savings_account_id_created_at_idx" ON "cash_operations"("savings_account_id", "created_at");
CREATE INDEX "cash_operations_cash_register_id_status_received_at_idx" ON "cash_operations"("cash_register_id", "status", "received_at");
CREATE INDEX "cash_operations_received_by_account_id_created_at_idx" ON "cash_operations"("received_by_account_id", "created_at");
CREATE INDEX "cash_operations_status_created_at_idx" ON "cash_operations"("status", "created_at");
CREATE UNIQUE INDEX "ledger_entries_cash_operation_id_key" ON "ledger_entries"("cash_operation_id");
CREATE UNIQUE INDEX "ledger_entries_reversal_of_id_key" ON "ledger_entries"("reversal_of_id");
CREATE INDEX "ledger_entries_savings_account_id_created_at_idx" ON "ledger_entries"("savings_account_id", "created_at");
CREATE INDEX "ledger_entries_recorded_by_id_created_at_idx" ON "ledger_entries"("recorded_by_id", "created_at");

ALTER TABLE "savings_accounts" ADD CONSTRAINT "savings_accounts_customer_account_id_fkey"
  FOREIGN KEY ("customer_account_id") REFERENCES "customer_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_registers" ADD CONSTRAINT "cash_registers_opened_by_account_id_fkey"
  FOREIGN KEY ("opened_by_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_registers" ADD CONSTRAINT "cash_registers_closed_by_account_id_fkey"
  FOREIGN KEY ("closed_by_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_operations" ADD CONSTRAINT "cash_operations_savings_account_id_fkey"
  FOREIGN KEY ("savings_account_id") REFERENCES "savings_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_operations" ADD CONSTRAINT "cash_operations_cash_register_id_fkey"
  FOREIGN KEY ("cash_register_id") REFERENCES "cash_registers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_operations" ADD CONSTRAINT "cash_operations_received_by_account_id_fkey"
  FOREIGN KEY ("received_by_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_operations" ADD CONSTRAINT "cash_operations_confirmed_by_account_id_fkey"
  FOREIGN KEY ("confirmed_by_account_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_savings_account_id_fkey"
  FOREIGN KEY ("savings_account_id") REFERENCES "savings_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_cash_operation_id_fkey"
  FOREIGN KEY ("cash_operation_id") REFERENCES "cash_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_recorded_by_id_fkey"
  FOREIGN KEY ("recorded_by_id") REFERENCES "admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reversal_of_id_fkey"
  FOREIGN KEY ("reversal_of_id") REFERENCES "ledger_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prevent silent edits/deletions: accounting corrections must be appended as reversals.
CREATE FUNCTION prevent_ledger_entry_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only; create a reversal entry instead';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_entries_no_update"
BEFORE UPDATE OR DELETE ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();
