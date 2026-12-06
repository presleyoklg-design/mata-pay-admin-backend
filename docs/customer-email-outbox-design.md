# Customer verification email outbox — implementation design

## Status

Design-only branch. This document does not change runtime behavior, database schema, deployment configuration, or send any email. The customer-registration pull request remains a draft.

## Goal

Remove the synchronous Brevo call from public registration and resend requests. Persist the verification challenge and an encrypted delivery job atomically, then deliver it asynchronously. Public HTTP responses must not depend on whether an address exists or whether Brevo accepts a message.

## Required behavior

1. Registration creates the pending customer, hashed verification challenge, and encrypted outbox job in the same PostgreSQL transaction.
2. Resend creates a new challenge and encrypted outbox job in the same transaction, under the existing per-account advisory lock and daily/cooldown quotas.
3. The HTTP request returns the existing neutral response after the database transaction commits. It never calls Brevo.
4. A background worker claims due jobs using a short transaction and `FOR UPDATE SKIP LOCKED`, with a lease timestamp so another worker can recover jobs after a crash.
5. The worker decrypts the message payload only in memory and calls the existing Brevo adapter.
6. Success marks the job delivered and stores only the provider message identifier. Failure stores a bounded, non-sensitive error category and schedules exponential backoff with jitter.
7. After a small bounded number of attempts, the job becomes dead-lettered. A safe operational metric/alert is required; no public endpoint may reveal recipient existence or delivery status.
8. Expired verification challenges are never delivered. The worker checks challenge status/expiry immediately before sending and discards obsolete jobs.
9. Duplicate delivery is possible if the worker crashes after Brevo accepts a message but before the database records success. The email content and one-time code semantics must tolerate this; delivery is at-least-once, not exactly-once.

## Data model

Add a dedicated `CustomerEmailOutbox` table with:
- UUID primary key
- recipient email
- encrypted payload, nonce, and authentication tag
- status: PENDING, PROCESSING, DELIVERED, DEAD, CANCELLED
- attempt count, next-attempt timestamp, processing lease timestamp
- provider message ID, delivered timestamp
- bounded error category (never provider response body)
- created/updated timestamps

Indexes:
- (status, next_attempt_at)
- processing lease timestamp for stale-lease recovery
- challenge identifier for cancellation/expiry checks

The payload must be encrypted using AES-256-GCM with a dedicated key. Do not store plaintext verification codes in the outbox. The encryption key must be a separately provisioned secret, not a value committed to GitHub. Rotation procedure must be documented before production use.

## Worker design

- Use a dedicated Nest provider with lifecycle-managed polling and a single-flight guard per process.
- Claim a small batch (for example, 10) atomically using row locks with `SKIP LOCKED`.
- Set a short lease when claiming; reclaim stale PROCESSING rows after lease expiry.
- Never hold a database transaction open while making the Brevo network request.
- Use a finite provider timeout, bounded exponential backoff with jitter, and a maximum attempt count.
- Ensure shutdown stops new claims and lets in-flight work finish within a bounded grace period.
- Multiple application instances must be safe; database leases and `SKIP LOCKED` coordinate workers.

## Security and privacy requirements

- Keep registration and resend response body and HTTP status identical for existing, non-existing, active, pending, and provider-failure cases, subject only to generic input/rate-limit validation.
- Avoid synchronous provider calls in public request paths to remove the current network-latency side channel.
- Never log verification codes, decrypted payloads, full recipient addresses, API keys, or provider response bodies.
- Do not add a public outbox inspection endpoint.
- Keep the existing rate limits, resend cooldown, daily quota, code expiry, one-time use, HMAC challenge hash, and audit events.
- A database/outbox failure must fail the request before returning acceptance; do not silently drop the delivery job.

## Tests required before this can leave draft

- Registration transaction creates customer, challenge, and encrypted outbox row atomically.
- Duplicate email and existing account responses remain neutral and do not create duplicate outbox jobs.
- Resend quota and cooldown remain atomic under concurrent requests.
- HTTP registration/resend never call Brevo directly.
- Encryption round-trip works; wrong key, altered nonce/tag, and altered ciphertext fail closed.
- Worker claims jobs safely under concurrent workers.
- Expired or consumed challenges are cancelled rather than delivered.
- Provider success marks delivered; transient failure retries; permanent/exhausted failure dead-letters.
- Stale PROCESSING leases are recovered.
- Logs and API responses contain no code, secret, provider body, or recipient address.
- Full backend build, unit suite, migration validation, and PR checks pass.

## Rollout constraints

- Keep the feature on a draft pull request and do not merge or deploy automatically.
- Before any deployment, provision the dedicated encryption secret privately in the hosting environment, confirm the worker's lifecycle and instance-count behavior, and apply the additive migration through the reviewed deployment process.
- Do not run real customer registration or send a real email as part of CI. All provider behavior must be mocked.
- MATA-PAY financial functionality remains simulation-only.
