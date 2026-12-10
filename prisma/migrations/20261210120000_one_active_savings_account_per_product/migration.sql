-- Enforce one ACTIVE savings account per customer and product, including concurrent requests.
CREATE UNIQUE INDEX "savings_accounts_one_active_product_per_customer_key"
ON "savings_accounts" ("customer_account_id", "product_type")
WHERE "status" = 'ACTIVE';
