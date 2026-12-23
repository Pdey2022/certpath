# Study devices and transfers

On the learner dashboard, open Study devices. The first study claim registers the browser. A fresh successful sign-in within 15 minutes verifies a new registration or removal. No IP pinning or hardware fingerprint is used. Two browsers can be registered. The secure, HTTP-only browser cookie is separate from the sign-in credential. Clearing cookies or switching profiles can use another slot.

Only one authenticated session may study at once across exams. Tabs sharing the same cookies share that session. Dashboard browsing, history lists and device status do not claim it. To move, confirm Transfer study here on the destination browser. Resume the existing attempt. The server keeps accepted answers and the original deadline. Unsaved choices on the previous browser cannot be recovered.

The reservation expires after 20 minutes or when the sign-in session ends, whichever comes first. A visible study page checks every 45 seconds and renews after at least ten minutes when there has been recent interaction. Leave the study view or use End study session to stop renewal. Losing connectivity does not immediately release a reservation. A new browser can transfer without waiting for expiry.

Removing a browser ends its study registration. It does not sign the account out. For lost devices, a Global Admin should use Students → Account management and support → End all sessions, then check sign-in history. The browser summary is approximate. A recorded reservation can remain visible after logout until expiry or explicit transfer.

## Implementation and checks

The Worker keeps per-user device snapshots in the existing append-only audit ledger, under the same retention policy. The latest study event is the current state. A conditional append compares the prior operation ID, verifies the session and retries competing claims. Removal invalidates the registration's last linked session for study. A transfer changes the reservation ID. Conditional study writes recheck that ID before accepting changes. Session cookies, raw browser identifiers, IP addresses and full user-agent strings are excluded from the state.

Run `npm run verify`. Before pilot launch, use two signed-in browser profiles and a third fresh profile. Confirm that browsing does not interrupt the first session, a simultaneous claim has only one winner, a transfer retains saved answers and the original timed deadline, stale submissions fail and removing a registration frees a slot. Check recovery after closing a tab and after a network interruption. Keep the two-profile check separate from the same-browser tab test.
