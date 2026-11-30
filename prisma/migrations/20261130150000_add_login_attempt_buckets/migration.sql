CREATE TABLE "login_attempt_buckets" (
  "id" CHAR(64) NOT NULL,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "login_attempt_buckets_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "login_attempt_buckets_expires_at_idx"
  ON "login_attempt_buckets"("expires_at");
