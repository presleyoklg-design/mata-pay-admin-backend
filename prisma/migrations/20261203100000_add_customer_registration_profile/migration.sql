CREATE TYPE "CustomerProfileType" AS ENUM ('MAN', 'WOMAN', 'BUSINESS');
ALTER TABLE "customer_accounts"
  ADD COLUMN "surname" TEXT,
  ADD COLUMN "first_names" TEXT,
  ADD COLUMN "profile_type" "CustomerProfileType",
  ADD COLUMN "birth_date" TIMESTAMP(3),
  ADD COLUMN "country" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "district" TEXT,
  ADD COLUMN "neighborhood" TEXT;
