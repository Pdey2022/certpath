# 13G.1 · Pilot consolidation decision

26 December 2026 · source 05ab5a3 · read-only audit of source, prior release records and local staging artefacts. No remote database query, import, permission change or deployment.

## Finding

Retain the shared Standard engine. The historical Google pilot Worker, learner-auth staging and private Cognito beta are distinct environments. Reuse functions and components selectively. A deployed route, a registered React route and a reachable authorised API are different evidence.

| Capability | Code evidence relative to apps/ | Decision and acceptance test |
|---|---|---|
| Public | web/app/routes.ts, components/cissp-site.tsx under web/app | Retain one walkthrough. Keep marketing samples independent. Verify closed sign-up and no protected answers in public assets. |
| Identity | web/workers/pilot.ts, api/src/beta-identity.ts | Retire old entrypoint only after parity. Keep beta Cognito, users, auth_identities and app_sessions isolated. Never migrate pilot accounts, sessions, tokens or grants. |
| Study | api/src/beta-membership.ts, beta-plan.ts, security/study-lease.ts | Keep free allowance and coaching. Share lease and hold checks. Reconcile progress by mode and original revision, distinguish retries. Verify release after failed starts and transfer between devices. |
| Standard | api/src/beta-identity.ts mounts learnerPracticeApi from learner-practice.ts. security/practice.ts and security/timed-mocks.ts use separate attempt and answer tables. | Already wired behind BETA_STANDARD_ENABLED and active CISSP Standard access. Verify scope selection, timed_mock_profiles, resume, submission, expiry and exact scoring privately before opening. Do not build a third engine. |
| Adaptive | api/src/adaptive.ts uses adaptive_runs and concurrent Pro/Standard grants. web/app/routes.ts has an adaptive screen. | Defer. Beta restricts routes and denies other active grant types. Changing a flag alone cannot support Pro. Test both entitlements and scope in isolation first. |
| Free content | api/src/beta-quality.ts and beta-candidates.ts use beta_items, beta_current, beta_flags and beta_answers. | Keep 25+10 separately versioned. No bulk replacement with paid items. Only unchanged V1 drafts receive proposals. Historical answers retain revision identity. |
| Standard content | api/src/security/question-imports.ts uses preview rows, results, questions, revisions, seals, options and exam_version_questions. | Use approved source through supported preview/confirm and review flow against a new beta exam version. Resolve local taxonomy IDs and protect publication separately. No D1 clone or reused staging pointers. |
| Staff | web/app/routes/operations.tsx imports directory, profile, case, alerts, promotions, staff, examinations, privacy and insights. web/workers/staff-beta-access.ts limits endpoints. | Adapt read-only directory/profile first. Join beta members and free history explicitly. Then add scoped diagnostics, notes, audit, reports, exam settings, campaign and role operations separately. Test Global Admin and exam Manager with out-of-scope denial. Keep Access, IP and fresh TOTP. |
| Commerce | api/src/promotions.ts uses beta_campaigns, beta_redemptions, beta_brake and learner_access_grants. api/src/index.ts mounts commerce and separate webhook routes. | Reuse grant logic. Keep payment endpoints isolated from free signup. Test duplicate redemption, cap, refund, replay, webhook reconciliation and expiry with sandbox identities only. |
| Operations | beta-privacy.ts, beta-insights.ts, beta-safety.ts in api/src | Reuse controls. Verify opt-out, erasure across both histories, staff exclusion, monitored alerts and rollback before intake. |

## Staging bank reconciliation

[Issue 190](https://github.com/Pdey2022/certpath/issues/190) describes the planned import. Local checkpoint additionally records all five stages complete, 93 confirmed upload units, 463 published question records, three recoveries and zero conflicts. All 93 upload file hashes match the checkpoint set. All 463 source keys match checkpoint keys. Upload CSV rows match source fields excluding remapped exam/domain/topic identifiers. This is historical staging evidence only. Current remote counts and commercial rights are unresolved.

47 source CSV files, 463 unique keys and whitespace/case-normalised stems, 28 topic IDs. Every row has four distinct populated choices, one keyed option and four nonempty explanations. Zero exact normalised stem matches against the 35 proposals. Semantic duplicates, technical validity and explanation quality still require review. One shared source reference and one shared licence reference do not establish redistribution rights. No protected questions included here.

| Domain | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Source rows | 209 | 52 | 22 | 64 | 30 | 32 | 16 | 38 |

D1 accounts for 45.1%. D7 has only 16 items. For two disjoint 100-item examples at 13% D7 and D3, the floors would be 26 each, leaving gaps of 10 and 4 respectively even before exclusions. This illustration is not an approved mock configuration. Validate tagging and avoid repeated exposure before promising mock counts.

## Order of work

1. Establish provenance, permitted use and current remote version, publication, seal and topic counts. Compare against the checkpoint. Quarantine discrepancies.
2. Compare core schema and beta ledger including 0009–0011 with a restored isolated copy. Verify constraints, role scope, grant identity, lease behaviour and old Worker compatibility. No migration is authorised here.
3. Complete independent free review. Coordinate learner coaching before changed topics become available. Preview a small authorised Standard subset separately and test scoring, timing, expiry and recovery.
4. Enable staff modules individually after scope and audit tests. Keep the staging fallback until telemetry and support workflows reconcile. Retire duplicate UI only after parity and recovery rehearsal.
