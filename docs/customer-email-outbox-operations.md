# Customer email outbox — operational notes

## Required configuration

The feature is intentionally not enabled by default.

- `CUSTOMER_EMAIL_OUTBOX_KEY`: a dedicated 32-byte AES-256 key encoded as exactly 64 hexadecimal characters. Generate and store it only in the hosting provider's private secret manager. Never put it in GitHub, source files, logs, or chat. Do not reuse `EMAIL_VERIFICATION_PEPPER`.
- `CUSTOMER_EMAIL_OUTBOX_ENABLED`: set to the literal `true` only when the key has been provisioned and the migration has been reviewed and applied. Any other value leaves the background worker stopped.

The API will not accept a new registration or resend if it cannot encrypt and persist the delivery job. This avoids accepting a request whose verification message cannot be safely queued.

**Key retention warning:** the current schema does not store a key version and the worker decrypts every job with the single configured key. Do not replace or rotate `CUSTOMER_EMAIL_OUTBOX_KEY` while any encrypted jobs may still need processing or recovery. Losing or changing the key makes those queued payloads permanently unreadable. A safe automated rotation requires a future versioned-key / dual-decryption design; until then, preserve the key securely and restrict access.

## Processing

The recipient address and verification code are stored together only in the AES-256-GCM encrypted payload; the outbox table has no plaintext recipient-address column. After a job reaches `DELIVERED`, `CANCELLED`, or `DEAD`, the ciphertext, nonce, and authentication tag are set to `NULL`; operational metadata remains for audit and troubleshooting. The worker polls every five seconds, claims up to five due jobs using PostgreSQL row locks and `SKIP LOCKED`, and processes them outside the claim transaction. A two-minute processing lease makes abandoned jobs eligible for recovery. Provider failures are retried at most five times with bounded exponential backoff. Exhausted jobs are marked `DEAD`; expired or consumed verification challenges are marked `CANCELLED`.

Delivery is at-least-once. If Brevo accepts a message and the process stops before the success update commits, a later lease recovery can send it again. The verification code remains one-time-use and expires after ten minutes.

## Safe rollout checklist

1. Review the migration and schema diff.
2. Confirm the deployment process runs Prisma migrations before starting the application.
3. Privately provision the dedicated key in the hosting secret manager and establish a restricted, recoverable backup procedure.
4. Keep the worker disabled until the migration and key are both ready.
5. Enable the worker only after an approved deployment window.
6. Monitor dead-letter counts and provider failures without logging recipient addresses or verification codes.
7. Preserve the exact key across restarts and deployments; do not rotate it until versioned-key support and a tested migration procedure exist.

CI must mock Brevo. The PostgreSQL integration test runs two workers concurrently against one queued job and verifies that the job is claimed and delivered only once. Do not run live registration, resend, or real email delivery as part of tests.
