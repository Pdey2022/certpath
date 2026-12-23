# Phase 11I — isolated beta operations

Apply db/beta/0007_safety.sql after 0006 on the isolated beta database only. Do not enable intake before rehearsal. Set a dedicated random BETA_DEVICE_SECRET of at least 32 bytes, distinct from email and staff secrets. Rotation invalidates browser recognition. Bind separate Worker rate limiters. Initial suggested settings per key per minute are BETA_LIMIT 10 for authentication or coupon attempts, BETA_STUDY_LIMIT 60 for sample and device requests, BETA_ALERT_LIMIT 1 per warning category. Tune using pilot measurements. Shared networks can trigger IP limits. No IP binding is used for sessions.

Set BETA_SAFETY_ADMIN=true only on the approved staff service with Access and MFA. Global Admin opens Beta safety. Review the previous 24 hours, distinguishing failed challenges and device limits from confirmed misuse. Alerts contain categories and five-minute UTC buckets. Schedule daily cleanup of warnings older than seven days alongside insights cleanup. Monitoring writes are best effort. Use independent platform error monitoring during database failures.

## Emergency pause

Pause registration and coupons in the console. Verify the revision changes and a new synthetic registration and claim are refused. Check that existing study still works. For provider abuse also close provider self-service sign-up. If the console is unavailable, close BETA_REGISTRATION and BETA_REDEMPTION at deployment. For broader incidents isolate the affected service. Preserve audit evidence and record the operator, time, impact and cause. Before resuming verify the active deployment, schema, membership count, campaign capacity and provider settings. Releasing the pause does not override closed environment settings.

## Backup and recovery rehearsal

Before opening, record the actual D1 database ID and plan-specific recovery window. Record a recovery bookmark before migrations. Export an independent backup before migrations and daily during pilot with an approved operator identity. Encrypt exports in restricted storage, record checksum, timestamp and schema version and apply the approved deletion schedule. Never upload database exports to the repository or CI logs.

Restore into an empty, isolated recovery database with no public routes, mail, payment or analytics connections. Check integrity and foreign keys, compare table counts, indexes, triggers, audit records and grant expiry. Verify roles, held accounts, redemptions, attempt snapshots, plan ownership and consent changes since the restore point. Keep intake closed. Invalidate restored sessions and pending login transactions, reconcile post-backup changes, then test synthetic sign-in, transfers, duplicate claims and staff permissions. Record actual recovery duration and data loss. Require owner approval before any live restore or cutover. CI exercises only a synthetic SQLite file restore.

## Cost and reliability

Before launch configure Cloudflare billable usage notifications for supported products against an owner-approved monthly budget. Suggested thresholds are 50%, 80% and 95%. Verify delivery with the operator. Check Worker requests, CPU time, errors and D1 rows read, rows written and storage daily. Compare with the approved allowances and previous baseline. Review rate-limit windows and query plans for spikes. Pause growth at 80% pending review and pause intake at 95% if spend is accelerating. Notifications do not cap spend. The application panel measures activity only.

- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/workers/observability/metrics-and-analytics/
- https://developers.cloudflare.com/d1/observability/metrics-analytics/
- https://developers.cloudflare.com/billing/usage-based-billing/
