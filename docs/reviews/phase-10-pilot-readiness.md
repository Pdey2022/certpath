# Phase 10 pilot review • 19 December 2026

**Hold wider invitations.** Scope is an invited CISSP Standard pilot using Cloudflare Access and Stripe test mode. This review covers main at 15255ee and the expanded local journey test. It authorises no production changes.

## Evidence

| Check | Result and limits |
| --- | --- |
| Local Worker and D1 | Passed. A verified buyer signs in, checks out with simulated Stripe transport and receives access only after a signed paid event. Duplicate delivery grants access once. Other exams and adaptive access remain locked. |
| Staging Stripe sandbox | Passed from the learner side. One three-month CISSP Standard checkout at USD 59 in test mode changed the dashboard from no active access to authorised CISSP with practice and timed mock setup. Access persisted after reload. No live charge or automatic renewal. The dashboard did not show expiry or grant count. |
| Study continuity | Passed locally. Practice reveals feedback after submission. Retrying an answer leaves the mock count and version unchanged. Logout invalidates the session. Signing in again restores the mock and completion updates readiness without recommending an early upgrade. |
| Two sessions | Blocked. With two valid sessions for one synthetic Standard learner, start a two-question practice in each using distinct request IDs. Both returned HTTP 201 with different IDs. Reading the first returned 200 and in_progress. This checks concurrent starts and status, not simultaneous answer writes. |
| Public preview | Local site build and release checks passed. Chromium at 320, 375, 768 and 1280 px with JavaScript on and off showed no horizontal overflow on / and /exams. One main region and heading, first Tab reached a link. Private routes stayed unavailable on the public build. |
| Deployment target | Staging permits temporary staff password login behind Access. The separate pilot configuration has a placeholder database ID. Do not deploy it as a substitute for staging. |

Run `npm run verify` from the repository root. For the focused test run `../../node_modules/.bin/vitest run --config vitest.config.ts test/learner-practice.test.ts -t 'pilot journey'` from apps/api. Local fixtures cannot confirm external webhook delivery.

## Before admitting testers

1. Engineering must enforce one active study session per learner across practice and mocks. Test two devices, explicit transfer, stale saves, expiry and recovery without progress loss.
2. The owner should verify admin and manager MFA enrolment and recovery, disable the staging build login exception and retest both roles with fresh sessions. Confirm invited and uninvited outcomes and a working recovery route before widening Access.
3. Reconcile the existing staging sandbox checkout with a paid order, successful webhook and exactly one matching Standard grant after a fresh login. Record the outcome privately without credentials or payment identifiers. If interrupted, reconcile before retrying.
4. Confirm reviewed CISSP coverage, timed mock supply and explanations. Keep other exams and Premium outside this sign-off. Walk the protected journey on a phone, with a keyboard and with a screen reader.
5. Assign a support owner. Confirm alerts, usage limits, a recoverable backup and rollback rehearsal for the chosen environment. Local restore fixtures alone cannot establish staging recoverability.

Pause invitations on duplicate grants, lost answers, unexpected access or lockout. Preserve redacted evidence, reconcile orders and attempts, and repeat the affected checks before reopening.
