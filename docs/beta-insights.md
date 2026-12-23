# Phase 11H — beta insights contract v1

Use db/beta/0006_insights.sql after 0005 on the isolated beta database. No external analytics provider. Keep BETA_INSIGHTS unset outside an approved beta. Only set it to live after notice and consent review, test exclusion checks and a daily scheduled prune on the learner Worker. Only enable BETA_INSIGHTS_ADMIN=true on the MFA and Access protected staff service connected to the same DB. Global Admin plus audit.read required. Never use these numbers for billing.

## Events and denominators

UTC, last twelve calendar months. Random participant key, event kind, UTC day bucket for study (zero otherwise) and server timestamp only. A unique participant, kind and bucket tuple deduplicates writes. No identity provider credentials, names, content or answer choices in analytics. Keep opt-in mappings private. No anonymous marketing attribution. Do not run synthetic tests in live mode. Mark known internal members in beta_test_accounts. Staff and marked account events are excluded from reports. Unlinked failed starts cannot be filtered by account.

- start records an explicitly opted-in registration attempt after the challenge succeeds. Registration conversion counts these attempts after the ten-minute login window. Retries or existing learners selecting the new-account checkbox can increase starts. This does not measure website visitors.
- registered requires a new verified membership from that attempt. A later opt-in records only future events. plan is the first saved plan. coupon is a verified local claim. These rates use tracked registrations only.
- practice and mock record the first saved answer. practice_done and mock_done require the final answer. Completion rates require a tracked start. The scope is free beta exercises.
- study stores the last saved answer or daily plan completion per UTC day. Daily is today, weekly is today plus six prior days. Retention counts exact day 7 and day 30, excluding incomplete days. Post-claim activity must be later than the claim. Withdrawal stops future events and may reduce observed returns. Retain historical events for 12 months. Optional write failures are non-blocking and can undercount.
- Feedback is separate, voluntary and categorical. One current survey response per member, feature votes per category and latest bug type per area. No free text. Interest in paying is self-reported. Do not infer purchase conversion. The daily scheduler removes expired feedback and events. Account preferences remain until account removal.

Before opening, test the scheduled prune, test-account flags, opt-in and withdrawal, staff permissions and all forms in the isolated browser deployment. A disabled or unavailable environment is distinct from a measured zero.
