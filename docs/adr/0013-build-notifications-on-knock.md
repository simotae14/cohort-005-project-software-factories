# Build Notifications on Knock

Cadence sends Notifications to the Notification Feed and by email through Knock, a hosted notification service. The deciding reason is Knock's sandbox mode: it can be set per channel or per trigger (`sandbox_mode: true`), and either way Knock generates the Notification but never delivers it. That makes it the only option that meets "no real sends in dev/test" without us building a workaround. Next in weight: Knock signs recipient identity with RS256 user tokens, retries failed sends 8 times over 30 minutes, and accepts an `Idempotency-Key` when a Notification is triggered. Postmark stays as the email provider through Knock's native Postmark integration, so Knock is the only new service we sign up for.

If [Does the vendor's headless API carry a Cadence Notification end to end?](https://github.com/simotae14/cohort-005-project-software-factories/issues/6) (#6) shows Knock can't carry a Notification end to end, this ADR is superseded and we fall back to Courier.

## Considered Options

- **Courier.** The runner-up. It has the same features, and because it bills per send rather than per channel, it costs less with two channels. Rejected because it has no no-send mode: test sends are billed and only go to teammates. Falling back to Courier therefore also means building a local transport that mirrors the mailer's `.outbox/`.
- **Novu Cloud.** The cheapest. Rejected because it never retries a send to a provider: a provider outage leaves the Notification undelivered for good.
- **MagicBell.** Rejected: its free tier is 1,000 deliveries and 1 project (no dev/prod split), it reaches Postmark only through generic SMTP, and its docs say nothing about retries, idempotency or a test mode.
- **SuprSend.** Rejected: preferences per channel and per category come only with the $250/mo Business plan, so we couldn't prototype them on the free tier.

## Consequences

Knock bills one message per person per channel, so a Notification that goes to the Notification Feed and by email is billed twice. At about 100k Notifications a month on both channels it would cost about $1,000/mo, against about $500 on Courier. The free tier covers 10,000 messages a month. Revisit this choice when paid volume goes past Knock's Starter tier (50,000 messages a month), and compare Courier and Knock Enterprise pricing then. How soon that happens depends on how many Notifications the catalogue in [Which Notifications does Cadence send, to whom, on which channels?](https://github.com/simotae14/cohort-005-project-software-factories/issues/8) (#8) sends by email.
