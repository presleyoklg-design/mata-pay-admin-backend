ALTER TYPE "CorrectiveActionStatus" ADD VALUE 'AWAITING_VERIFICATION';

ALTER TABLE "security_corrective_actions"
  ADD COLUMN "verification_note" TEXT,
  ADD COLUMN "verified_at" TIMESTAMP(3),
  ADD COLUMN "verified_by_account_id" TEXT;
