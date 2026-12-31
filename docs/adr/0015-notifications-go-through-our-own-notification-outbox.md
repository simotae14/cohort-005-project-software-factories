# Notifications go through our own Notification Outbox

Knock retries a failed Postmark send (ADR 0013), but nothing covers Knock's own API being down at the moment Cadence triggers a Notification. So every change that sends a Notification also writes a **Notification Outbox** entry in the same database transaction, and only the Notification Outbox talks to Knock. Notifications must survive a vendor outage, and both Refund Request Notifications can't be turned off, so they must arrive. A person's action never fails because Knock is down.

- **Sending.** Right after commit, Cadence claims the entry and sends it through `NotificationTransport`. A timer in the server process sweeps every minute for entries that are still pending: either more than a minute old and unclaimed, or with an expired claim. Tests never start the timer; they call the sweep directly.
- **Claiming.** SQLite has no `SKIP LOCKED`, so a claim is an atomic `UPDATE … SET claimed_at … RETURNING`. The claim lasts 5 minutes. The Knock request times out after about 30 s, so a hung call can't outlive its claim.
- **No double delivery.** Every trigger carries `Idempotency-Key: notification-outbox:<entry id>`.
- **Statuses.** An entry is `pending`, `sent` or `failed`. `sent` means Knock accepted the trigger (2xx), not that the Notification reached the person.
- **Giving up.** Retries back off for one hour less than Knock's documented idempotency window (24 h, so 23 h). The entry is then marked `failed` and an error is logged. In v1, someone deals with failed entries by querying the table.
- **Contents.** An entry holds the complete trigger as it was at commit time: workflow key, recipients with name and email, actor and template data. Its personal data therefore stays until the entry is pruned. Knock applies Notification Preferences when it sends, not when Cadence commits.
- **Pruning.** `sent` entries are deleted after 7 days.

Knock stays the source of truth for Notifications, read state and preferences, and Cadence keeps no copy. Swapping vendors would mean exporting feed history and preferences.

## Considered Options

- **Trust Knock's retries alone** (trigger after commit, retry briefly within the request, log on failure). Rejected: a Knock outage, or a crash between commit and trigger, loses the Notification for good.
- **External cron or request piggybacking to run the sweep.** Rejected: Cadence runs as one long-lived process with no job runner, so a timer in that process is the least machinery.
