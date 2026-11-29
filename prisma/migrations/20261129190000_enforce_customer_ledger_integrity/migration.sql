ALTER TABLE "customer_savings_accounts"
ADD CONSTRAINT "customer_savings_accounts_balance_nonnegative_check" CHECK ("balance" >= 0);

ALTER TABLE "customer_ledger_entries"
ADD CONSTRAINT "customer_ledger_entries_amount_positive_check" CHECK ("amount" > 0),
ADD CONSTRAINT "customer_ledger_entries_balance_nonnegative_check" CHECK ("balance_after" >= 0);

CREATE OR REPLACE FUNCTION prevent_customer_ledger_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'CUSTOMER_LEDGER_IS_APPEND_ONLY';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "customer_ledger_entries_no_update"
BEFORE UPDATE OR DELETE ON "customer_ledger_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_customer_ledger_mutation();
