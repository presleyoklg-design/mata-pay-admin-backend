-- Role privilege levels are intentionally unset until the governance matrix is approved.
ALTER TABLE "roles" ALTER COLUMN "privilege_level" DROP NOT NULL;
