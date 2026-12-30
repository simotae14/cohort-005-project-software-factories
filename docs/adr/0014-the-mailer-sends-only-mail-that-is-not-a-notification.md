# The mailer sends only mail that is not a Notification

Cadence has two paths for email, and each kind of email takes exactly one of them. A Notification's email goes through Knock (ADR 0013), which delivers it with Postmark. Every other email goes through `app/lib/mailer.server.ts`, straight to Postmark (or `.outbox/` in dev and tests). The **Refund requested** receipt stays on the mailer because it confirms the buyer's own action, and a Notification can't be email-only or about the recipient's own action. Don't move it into Knock, and don't send a Notification's email through the mailer. Either one gives a buyer two emails or none. Both paths use the same Postmark account, so nothing new is signed up for.

## Considered Options

- **Send the receipt through Knock as an email-only workflow.** Rejected: it would make the receipt a Notification that breaks the catalogue's rules (no email-only Notifications, nobody told about their own action) and blurs what a Notification is.
- **Drop the receipt.** Rejected: the buyer would get no confirmation that their Refund Request arrived.
- **Keep the decided email on the mailer and make the Refund Request decided Notification feed-only.** Rejected: it goes against the agreed catalogue, and the decision email would miss out on Knock's retries and sandbox mode.

## Consequences

- **Cutover.** The direct `sendEmail` in `admin.refunds.tsx` is removed in the same change that adds the Knock trigger for Refund Request decided. At no point does the buyer get zero or two decision emails.
- **Decision email copy lives in a Knock template**, which also renders the Notification Feed entry. The payload carries the course title, the formatted amount paid, `decision` (approved or declined) and the Platform Admin's note (nullable). The template picks the approved or declined copy based on `decision`, and it escapes the note because the note is free text.
- **One sender.** In production both paths send as `Cadence <hello@cadence.dev>` on Postmark's `outbound` stream with the same server token. Knock's Development environment must not send real email: its Postmark channel uses Postmark's `POSTMARK_API_TEST` token or has no email channel at all, matching the mailer's `.outbox/` in dev.
- **Rotating the Postmark server token means updating it in two places**: `POSTMARK_SERVER_TOKEN` for the mailer, and Knock's Postmark channel settings.
