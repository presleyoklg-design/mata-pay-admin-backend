# Centre SMS MATA-PAY ADMIN

## Current implementation

- `GET /api/v1/admin/sms/status` is protected by the administrator session guard and the `admin.sms.dashboard.read` permission.
- Every status consultation is written to the tamper-evident audit chain.
- The response never returns OTP values or provider API secrets.
- The dashboard is available as the **Centre SMS** navigation page in the admin prototype.
- Provider credentials are optional environment variables: `SMS_PROVIDER`, `SMS_API_KEY`, and `SMS_SENDER_ID`.

## Not yet connected

No SMS provider SDK/API is configured. Consequently, balance, monthly sent/failed counts, delivery history, and failover remain unavailable and are deliberately returned as `null` or `false`, not fabricated.

## Permissions

The permission catalogue now contains:
- `admin.sms.dashboard.read`
- `admin.sms.events.read`
- `admin.sms.alerts.manage`
- `admin.sms.provider.manage`

The catalogue is vocabulary only. It does not grant permissions to roles or administrator accounts. The approved role grants must be made through the existing access-change request and independent approval workflow. In particular, grant dashboard read access to every intended active administrator role; reserve provider configuration for specifically authorized administrators.

## Production follow-up

1. Select and contract an SMS provider that supports Congo-Brazzaville OTP delivery.
2. Store its credentials in the deployment secret manager, never in Git.
3. Implement provider balance, delivery callbacks, event persistence, alert thresholds, and secondary-provider failover.
4. Assign the read-only dashboard permission to all intended administrator roles through the access-control workflow.
5. Add and run automated tests, then verify a real delivery using a controlled test number.
