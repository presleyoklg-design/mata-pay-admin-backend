CREATE TYPE "CustomerGender" AS ENUM ('MAN', 'WOMAN', 'BUSINESS');

ALTER TABLE "customer_accounts"
  ADD COLUMN "birth_date" DATE,
  ADD COLUMN "birth_place" TEXT,
  ADD COLUMN "gender" "CustomerGender",
  ADD COLUMN "country" TEXT,
  ADD COLUMN "city" TEXT,
  ADD COLUMN "district" TEXT,
  ADD COLUMN "neighborhood" TEXT;
