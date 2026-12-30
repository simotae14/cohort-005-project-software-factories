# Which hosted notification vendor fits Cadence?

Research for issue #2, part of map #1 (In-app Notifications for Cadence).
All sources were checked on **2026-12-30**. Each claim links to the vendor's own pricing page or docs. Vendors change their prices and plans often, so check them again before you sign up.

## Recommendation

**Use Knock.** **Courier is the runner-up.**

Knock covers every must-have and every comparison criterion that matters for a production-grade spec. It has a headless feed API and JS client, RS256-signed user tokens ("enhanced security mode"), a websocket for real-time arrival, and bulk mark-all-read. It has preferences on every plan and a native Postmark integration. It retries failed sends 8 times over 30 minutes, and it accepts an `Idempotency-Key` on trigger. It also has the best dev/test story: per-channel **sandbox mode**, plus a per-trigger `sandbox_mode: true` flag that generates messages without delivering them. That is the closest match to the mailer's `.outbox/`. The free tier (10,000 messages/month) is plenty for development.

Its weak points:

- **Web Push needs a push provider.** Knock has no built-in VAPID sender. Browser push goes through FCM, which Knock documents for web push and which is a no-cost Firebase product. The other route is a Knock **webhook channel** that calls a Cadence endpoint, and that endpoint sends Web Push itself with Cadence's own VAPID keys. The webhook route means no extra sign-up.
- **Price at volume.** Knock bills per message per channel. A Notification that goes to the feed and to email counts twice.

**Why Courier is the runner-up.** It has the same feature depth: headless JS SDK, scoped JWTs, websocket updates, `readAll`, preferences, native Postmark, idempotency keys, and 24-hour 429 retries with failover. Its billing is per send, not per channel, so it is cheaper than Knock once Notifications go to several channels. It loses to Knock on dev/test: Courier says it "has no separate test mode", and its test email provider only reaches workspace teammates. Test-environment sends also count toward the bill. For Web Push it likewise needs FCM, OneSignal or Pusher Beams, or a custom webhook provider.

**Why not the others:**

- **Novu Cloud** is the cheapest, but it is weaker on production grade:
  - It **never retries a provider send**: "a transient provider outage results in permanently undelivered notifications".
  - The free tier allows only **5 workflows** and keeps activity logs for 24 hours.
- **MagicBell** is the only vendor with native VAPID Web Push and no third party. But:
  - Its free tier has only **1,000 deliveries** and **1 project**, so there is no dev/prod split.
  - It has no Postmark integration. Postmark would have to go through its generic SMTP integration.
  - Idempotency, retry behaviour and a no-send test mode are not in its docs.
- **SuprSend** passes the must-haves, but channel and category **preferences are only on the Business plan ($250/mo)**, so they can't be prototyped on the free tier.

**No vendor in this comparison fails a must-have.** All five have a free tier usable in development and a headless feed API. They are ranked below on the comparison criteria.

## Must-haves

| Vendor | Free tier usable in dev | Headless feed API | Verdict |
| --- | --- | --- | --- |
| Knock | Free, $0, up to 10,000 messages/mo, no credit card ([pricing](https://knock.app/pricing)) | Feed REST API + `FeedClient` in `@knocklabs/client`; "Custom UI (headless)" guide ([in-app API](https://docs.knock.app/in-app-ui/api-overview.md), [headless](https://docs.knock.app/in-app-ui/feeds/custom-ui.md)) | Pass |
| Novu Cloud | Free, $0, 10K workflow runs/mo, 2 environments, 5 workflows ([pricing](https://novu.co/pricing)) | `@novu/js` browser SDK + "Headless Mode" hooks ([JS SDK](https://docs.novu.co/platform/sdks/javascript.md), [headless](https://docs.novu.co/platform/inbox/headless-mode.md)) | Pass |
| Courier | Developer, free, 10,000 sends/mo ([pricing](https://www.courier.com/pricing.md)) | Courier JS SDK: "Read and update inbox and preferences data in the browser without UI components" ([JS SDK](https://www.courier.com/docs/sdk-libraries/courier-js-web.md)) | Pass |
| MagicBell | Builder, $0, 1,000 deliveries/mo, 1 project ([pricing](https://www.magicbell.com/pricing)) | REST API (list, mark read/unread/seen, mark all read) + `magicbell-js` with a `Realtime` client ([API reference](https://www.magicbell.com/docs/api/reference), [JS client](https://www.magicbell.com/docs/libraries/magicbell-js)) | Pass (free tier is thin) |
| SuprSend | Free, $0, 10k notifications/mo ([pricing](https://www.suprsend.com/pricing)) | Headless inbox via `@suprsend/react` hooks and SDKs ([React inbox](https://docs.suprsend.com/docs/react-inbox-integration.md)) | Pass |

Also looked at:

- **NotificationAPI** now redirects to **Pingram**. Its pricing page is a monthly budget for email, SMS and voice ([pricing](https://www.pingram.io/pricing)), so its in-app feed offer was not checked further.
- **Engagespot**'s pricing page returned 404 and could not be checked.

## Comparison (criteria in the ticket's rank order)

### 1. Web Push (browser, via a service worker)

- **Knock:** through FCM. The FCM page covers "mobile or web push notifications" and shows storing a web FCM token as channel data ([FCM](https://docs.knock.app/integrations/push/firebase.md)). Knock's own push providers are APNs, FCM, Expo, OneSignal and Amazon SNS ([push overview](https://docs.knock.app/integrations/push/overview.md)). FCM is "No-cost" on Firebase ([Firebase pricing](https://firebase.google.com/pricing)). There is a no-sign-up route too: a Knock webhook channel can call any endpoint ([webhook channel](https://docs.knock.app/integrations/webhook/overview.md)). That endpoint would be a Cadence route that sends Web Push itself.
- **Novu:** through FCM webpush, OneSignal, Pusher Beams or Pushpad. Or through **Push Webhook**, which "does not depend on a third-party service" and posts an HMAC-signed payload to your own endpoint ([push](https://docs.novu.co/platform/integrations/push.md), [FCM](https://docs.novu.co/platform/integrations/push/fcm.md), [Push Webhook](https://docs.novu.co/platform/integrations/push/push-webhook.md)).
- **Courier:** through FCM, OneSignal or Pusher Beams (web mode), or a custom provider that posts to your own HTTPS webhook ([push providers](https://www.courier.com/docs/integrations/push/overview.md), [custom provider](https://www.courier.com/docs/integrations/other/custom-provider.md)).
- **MagicBell:** **native**. You give MagicBell your own VAPID public and private keys, and you save each browser's `PushSubscription` (`endpoint`, `p256dh`, `auth`) as a channel token ([web push](https://www.magicbell.com/docs/channels/web_push)). No third party is needed.
- **SuprSend:** Web Push is a channel on every plan ([pricing](https://www.suprsend.com/pricing)). Its setup was not checked in depth.

### 2. Email, ideally through Postmark

- **Knock:** has a native Postmark channel with delivery tracking, bounces and sandbox mode, configured per environment ([Postmark](https://docs.knock.app/integrations/email/postmark.md)).
- **Novu:** has a native Postmark integration ([Postmark](https://docs.novu.co/platform/integrations/email/postmark.md)).
- **Courier:** has a native Postmark integration. It also has a guide to "Keep your email provider and add Courier" ([Postmark](https://www.courier.com/docs/integrations/email/postmark.md)).
- **MagicBell:** its email providers are SendGrid, Ping Email, Mailgun, Amazon SES and SMTP ([email](https://www.magicbell.com/docs/channels/email)), with no Postmark integration. Postmark accepts SMTP at `smtp.postmarkapp.com` ([Postmark SMTP](https://postmarkapp.com/developer/user-guide/send-email-with-smtp)), so MagicBell could reach Postmark through its SMTP integration ([SMTP](https://www.magicbell.com/docs/channels/email/smtp)).
- **SuprSend:** has a native Postmark integration ([Postmark](https://docs.suprsend.com/docs/postmark.md)).

All four main candidates can keep Postmark as the email provider. Cadence would not need a new email service with any of them.

### 3. Signed recipient identity

- **Knock:** "enhanced security mode". The client sends the public key plus a user token that your backend signs with RS256 (`sub`, `iat`, `exp`). Once it is on, requests without the token are rejected. Knock recommends it for production and keeping it off in development. Without the token, some endpoints are limited to 1 request per second ([security](https://docs.knock.app/in-app-ui/security-and-authentication.md)).
- **Novu:** "subscriber tokens". Your backend mints a short-lived token (1 hour by default) and the SDK asks for a fresh one before it expires. Each environment has a "Require signed subscriber tokens" setting. HMAC hashes are deprecated ([migration guide](https://docs.novu.co/platform/sdks/authenticate-subscribers/migrate-from-hmac.md)).
- **Courier:** your backend calls `POST /auth/issue-token` with scopes such as `user_id:<id> inbox:read:messages inbox:write:events` and an expiry. Every client SDK signs in with that JWT ([authenticate users](https://www.courier.com/docs/in-app/authenticate-users.md)).
- **MagicBell:** a "User JWT" signed HS256 with the project Secret Key, carrying `user_external_id` or `user_email` plus `api_key`. Rotating the secret takes effect at once ([user JWT](https://www.magicbell.com/docs/api/authentication/user)).

### 4. Real-time arrival without a reload

- **Knock:** a websocket emits `new-message` with badge-count metadata. The docs say it "Might be throttled" ([in-app API](https://docs.knock.app/in-app-ui/api-overview.md)).
- **Novu:** a websocket with `notification_received`, `notification_updated` and `unread_count_changed` events, plus socket lifecycle events. Events sent while the socket is down are not replayed ([JS SDK](https://docs.novu.co/platform/sdks/javascript.md)).
- **Courier:** a websocket with `NewMessage`, `Read`, `MarkAllRead` and other events. It does not push an unread total, so the client refetches counts ([JS SDK](https://www.courier.com/docs/sdk-libraries/courier-js-web.md), [inbox behaviour](https://www.courier.com/docs/in-app/how-the-inbox-behaves.md)).
- **MagicBell:** a `Realtime` websocket client that reconnects on its own ([JS client](https://www.magicbell.com/docs/libraries/magicbell-js)).

### 5. Read/unread and mark-all-read via the API

- **Knock:** mark seen, read, unread, archived and interacted, plus a bulk status update per channel ([messages API](https://docs.knock.app/api-reference/messages.md), [security](https://docs.knock.app/in-app-ui/security-and-authentication.md)).
- **Novu:** mark read/unread, mark all as read and mark seen ([API reference index](https://docs.novu.co/_llms/api-reference.txt)), plus `readAll()` in `@novu/js`.
- **Courier:** `read`, `unread` and `readAll()` ([JS SDK](https://www.courier.com/docs/sdk-libraries/courier-js-web.md)).
- **MagicBell:** "Mark all notifications read", "Mark all notifications seen" and mark read/unread for one notification ([API reference](https://www.magicbell.com/docs/api/reference)).

All four meet this criterion.

### 6. Per-recipient preferences (per Notification type and channel)

- **Knock:** preferences for "channels, notifications, and categories" are on every plan, Free included ([pricing](https://knock.app/pricing), [preferences](https://docs.knock.app/preferences/overview.md)).
- **Novu:** subscriber preferences per workflow and per channel, through the API and headless hooks ([preferences](https://docs.novu.co/platform/concepts/preferences.md)).
- **Courier:** a preference center, hosted or embedded, plus a preferences API. Its pricing does not limit preferences to a paid plan ([preference center guide](https://www.courier.com/docs/guides/build-a-preference-center.md), [pricing](https://www.courier.com/pricing.md)).
- **MagicBell:** a channel preferences API, `PUT/GET /channels/user_preferences` ([API reference](https://www.magicbell.com/docs/api/reference)).
- **SuprSend:** channel preferences and category preferences are "Not included" on Free and Essentials. They start on Business ([pricing](https://www.suprsend.com/pricing)).

### 7. Retries, idempotency keys, behaviour when the vendor is down

- **Knock:**
  - Retries retryable provider errors "up to 8 times over a 30-minute window" with exponential backoff and jitter. Message statuses include `undelivered` and `bounced` ([delivering notifications](https://docs.knock.app/send-notifications/delivering-notifications.md)).
  - `Idempotency-Key` is accepted on `POST /workflows/:key/trigger` only. The window is 24 hours, and only successful (2xx) responses are cached ([API overview](https://docs.knock.app/api-reference/overview.md)).
- **Novu:**
  - "a provider send is attempted once". A 429 or 503 from a provider is final. There is no automatic failover. Outbound webhooks retry 8 times ([delivery retries](https://docs.novu.co/platform/developer/delivery-retries.md)).
  - Idempotency keys work on POST and PATCH and are kept for 24 hours ([idempotency](https://docs.novu.co/api-reference/idempotency.md)).
- **Courier:**
  - Provider 429s are queued and retried for up to 24 hours (about 104 attempts). After that it fails over to another provider or channel, and with no alternative the message is marked `UNDELIVERABLE` ([integrations](https://www.courier.com/docs/integrations/overview.md)).
  - `Idempotency-Key` is supported ([API conventions](https://www.courier.com/docs/reference/get-started.md)).
  - Its Enterprise plan lists "failover past slow providers or channels" ([pricing](https://www.courier.com/pricing.md)).
- **MagicBell:** retry and idempotency behaviour was **not found** in its docs or API reference.

**Vendor down at trigger time:** none of these vendors can help if Cadence's own trigger call fails. Cadence's retry, paired with each vendor's idempotency key, is what makes a retried trigger safe. The "Delivery reliability" fog item on the map still needs this decision.

### 8. A test/dev mode with no real sends

- **Knock:** the best fit. Channel **sandbox mode** "will never send the request to your downstream provider". It works on every channel type except in-app, and it can be saved without provider credentials ([integrations overview](https://docs.knock.app/integrations/overview.md)). A trigger can also pass `sandbox_mode: true` to force sandbox mode for the whole run: "Messages are generated but not delivered" ([trigger API](https://docs.knock.app/send-notifications/triggering-workflows/api.md)). The built-in test email channel only sends to account members ([Knock test email](https://docs.knock.app/integrations/email/knock-test.md)).
- **Novu:** Development and Production environments. Integrations can send a test email ([Postmark](https://docs.novu.co/platform/integrations/email/postmark.md)). No equivalent of a no-delivery flag was found. Runs in every environment count toward billing ([pricing](https://novu.co/pricing)).
- **Courier:** "Courier has no separate test mode: a Test key is what puts you in the Test environment". The Test environment's email provider only delivers to teammates, up to 100 emails ([environments](https://www.courier.com/docs/workspaces/environments.md)). Test sends count toward billing ([pricing](https://www.courier.com/pricing.md)).
- **MagicBell:** no no-send mode was found in its docs. The free plan has 1 project, so there is no separate dev project ([pricing](https://www.magicbell.com/pricing)).

### 9. Pricing at volume

**Billing units differ, so the same traffic costs different amounts:**

- **Knock:** "a single message delivered to a single user on a single channel". Messages that bounce or fail, or are skipped by preferences, are not billed ([pricing](https://knock.app/pricing)).
- **Novu:** per workflow run, meaning one workflow for one subscriber, with every channel included ([pricing](https://novu.co/pricing)).
- **Courier:** per send, meaning one template to one recipient, with every channel included. Bounced and preference-blocked sends **are** billed ([pricing](https://www.courier.com/pricing.md)).
- **MagicBell:** per delivery, one per channel per user ([pricing](https://www.magicbell.com/pricing)).

**Plans:**

| Vendor | Free | First paid tier | Overage |
| --- | --- | --- | --- |
| Knock | 10,000 messages | Starter $250/mo, 50,000 messages | $0.005/message |
| Novu | 10K runs, 5 workflows, 24h activity log, 30-day feed retention | Pro $30/mo, 30K runs, 20 workflows; Team $250/mo, 250K runs | $1.20 per 1K runs |
| Courier | 10,000 sends | Business, pay as you go | $0.005 per send, including the first 10,000 |
| MagicBell | 1,000 deliveries, 1 project | Startup $249/mo, 50,000 deliveries | $0.0025/delivery |
| SuprSend | 10k notifications | Essentials $100/mo (billed annually), 50k; Business $250/mo, 50k (needed for preferences) | $2 / $5 per 1,000 |

**Estimated monthly cost.** A is one channel per Notification (Notification Feed only). B is two channels per Notification (Notification Feed + email or Web Push).

| Notifications/mo | Knock A / B | Novu (A = B) | Courier (A = B) | MagicBell A / B |
| --- | --- | --- | --- | --- |
| ~1k | $0 / $0 | $0 | $0 | $0 / $249 (2k deliveries is over the free 1k) |
| ~10k | $0 / $250 (20k messages) | $0 on Free (dev runs count too, so Pro $30 in practice) | $0 on Developer (dev sends count, so Business $50 in practice) | $249 / $249 |
| ~100k | $500 / $1,000 | $114 on Pro (30 + 70 × $1.20), or $250 on Team | $500 | $374 / $624 |

The estimates are worked out from the list prices above. They are not vendor quotes. Annual and volume discounts aren't included. Knock and Courier both offer Enterprise volume pricing ([Knock](https://knock.app/pricing), [Courier](https://www.courier.com/pricing.md)).

## Summary scorecard

| Criterion (ranked) | Knock | Courier | Novu Cloud | MagicBell |
| --- | --- | --- | --- | --- |
| Web Push | Via FCM (no-cost) or own webhook | Via FCM/OneSignal/Pusher Beams or own webhook | Via FCM/OneSignal/Pusher Beams/Pushpad or Push Webhook | **Native VAPID** |
| Email via Postmark | Native | Native | Native | SMTP only |
| Signed identity | RS256 JWT, enforced | Scoped JWT | Subscriber tokens | HS256 JWT |
| Real-time | Websocket | Websocket | Websocket | Websocket |
| Read / mark-all-read | Yes | Yes | Yes | Yes |
| Preferences | All plans | All plans | Yes | Yes |
| Retries / idempotency | 8 retries over 30 min / 24h key | 24h 429 retries + failover / key | **No provider retry** / 24h key | Not documented |
| No-send test mode | **Sandbox mode + per-trigger flag** | Test env, teammates only | Dev environment | Not documented |
| Cost at 100k (1 / 2 channels) | $500 / $1,000 | $500 | $114 | $374 / $624 |

## Implications for the map

- **Fewest services:** with Knock, Postmark stays the email provider. Knock is the only new sign-up if Web Push goes through a Knock webhook channel to a Cadence endpoint. If Web Push uses FCM instead, Cadence also needs a Firebase project.
- **Dev/test with no real sends:** Knock's per-trigger `sandbox_mode` and per-channel sandbox mode cover vendor-side sends. A local transport like `.outbox/` is still needed for unit tests that should not call Knock at all.
- **Signed recipient identity:** the sign-up ticket should record that `.env` needs the Knock secret API key, the public API key and the private signing key, with enhanced security on in production.
