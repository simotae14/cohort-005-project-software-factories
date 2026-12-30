# How far does browser Web Push reach?

Research for issue #3, part of map #1 (Notifications for Cadence).
Sources checked on 2026-12-30. Cadence is web-only (React Router v8 framework mode, Vite 7) with no mobile app, so "push" here means W3C/IETF Web Push only.

## Conclusion

**Web Push is not good enough to be the second channel. Email should take that role.** Web Push could still ship later as an extra that people opt into.

Why it falls short as the guaranteed second channel:

1. **iPhone and iPad users only get it if they add Cadence to the Home Screen.** Safari tabs on iOS/iPadOS cannot receive Web Push at all, and neither can in-app browsers built on WKWebView or SFSafariViewController. Since iOS 26, any site added to the Home Screen opens as a web app, but the person still has to choose to add it.
2. **Every person has to opt in, and the browser controls the prompt.** The request must follow a user gesture (Safari, Firefox). Chrome can quietly hide the prompt. Once someone denies it, the site cannot ask again. Firefox's own data showed about 99% of notification prompts went unaccepted.
3. **Delivery depends on the device.** On desktop, Chrome, Edge and Firefox only receive messages while the browser process is running (Safari on macOS is the exception). Messages wait at the push service only until their TTL runs out. Subscriptions can expire or be revoked without warning, and Safari on iOS has no `pushsubscriptionchange` event.
4. **It reaches a browser on one device, not a person.** Each browser profile has its own subscription. A Student who has never granted permission on the device they are using gets nothing.

Email reaches every Student, Instructor and admin who has an account address. Cadence already sends refund emails through Postmark (`app/lib/mailer.server.ts`), so it needs no new permission, install step or device. It meets the map's "fewest services" preference.

**What this means for the vendor ticket (#4):** "supports email, via Postmark if possible" should count for more than "supports Web Push". Web Push support is still nice to have if it uses standard VAPID Web Push. If Web Push ships later, it belongs after the Notification Feed and email, and it needs its own permission-UX decision (see "Not yet specified" in the map).

## 1. Browser and OS support today

| Browser / OS | Web Push | Notes |
| --- | --- | --- |
| Chrome desktop | Yes (since 50; partial 44–49) | Browser must be running to receive messages [caniuse note 2] |
| Edge desktop | Yes (17–18 EdgeHTML, 79+ Chromium) | Browser must be running [caniuse note 2] |
| Firefox desktop | Yes (since 44) | Browser must be running. Off by default on Firefox ESR [caniuse notes 2, 4] |
| Chrome / Firefox / Samsung Internet on Android | Yes | No "must be running" caveat in caniuse |
| Safari on macOS | Yes, since Safari 16.1 on macOS 13 Ventura+ (caniuse marks it full from 18.0) | Uses APNs. Safari does **not** need to be running. No Apple Developer Program membership needed. Allow `*.push.apple.com` endpoints |
| Safari on iOS / iPadOS | Partial, since 16.4 | **Only for web apps added to the Home Screen.** Not in Safari tabs, WKWebView or SFSafariViewController |
| Other browsers on iOS | Same as Safari | They can "Add to Home Screen" since iOS 16.4, and the resulting web app gets Web Push |

Other iOS details:
- iOS 16.4 added Web Push, the Badging API and manifest `id` for Home Screen web apps. Notifications show on the Lock Screen and in Notification Center, and they respect Focus. [WebKit 16.4]
- iOS/iPadOS 18.4 added **Declarative Web Push** for Home Screen web apps. The push payload describes the notification, so no Service Worker is needed to show it. [WebKit 18.4]
- iOS/iPadOS 26: "By default, every website added to the Home Screen opens as a web app… there are now zero requirements for 'installability' in Safari." A manifest is no longer needed for the web-app behaviour, but the person must still add the site to their Home Screen. [WebKit 26.0]

Global usage with full or partial support, per caniuse data: 83.3% full plus 13.6% partial. Most of the "partial" share is iOS Safari, which in practice means "only after Add to Home Screen". [caniuse]

## 2. Permission-prompt rules

- **A user gesture is needed.** On Safari (macOS and iOS), subscribing requires an explicit user gesture, such as tapping a "subscribe" button. [Meet Web Push, WebKit 16.4] Since Firefox 72, a prompt that doesn't follow a click, tap or key press only shows a small icon in the URL bar. [Mozilla 2019] MDN says the request "should be made in response to user interaction". [MDN requestPermission]
- **Chrome may hide the prompt.** Since Chrome 80, Chrome shows a quieter prompt to users who usually block notifications and on sites with very low opt-in rates. Sites are taken out of the quiet UI once their acceptance rate improves. [Chromium blog 2020] Asking on first visit makes things worse for the whole site.
- **A denial is effectively final.** `Notification.requestPermission()` resolves to `granted`, `denied` or `default`, and `default` is treated as denied. [MDN requestPermission] After `denied`, calling it again shows nothing. Only the person can change it in browser or OS settings. Since Firefox 70, the default dismiss option is "Never" rather than "Not Now". [Mozilla 2019]
- **Expect low acceptance.** In Firefox 63 Release, about 1 in 60 prompts was accepted. Prompts shown after a user interaction did much better, with 24–56% of first-time prompts accepted. [Mozilla 2019]
- **Every push must show a notification.** Subscriptions must use `userVisibleOnly: true` and show a notification for each push. On Safari, breaking that rule gets the subscription revoked. [Meet Web Push, W3C Push API]

What this means for Cadence: ask only in context. For example, show an in-page "Notify me when my Refund Request is decided" control and call `requestPermission()` from its click handler. Never ask on page load.

## 3. What a React Router (framework mode, Vite) app needs

- **Secure context.** The Push API and Notifications need HTTPS, but `http://localhost` counts as secure, so `npm run dev` on localhost works without TLS. A LAN IP or tunnel hostname needs HTTPS. Testing on a real iPhone means a public HTTPS URL that has been added to the Home Screen. [MDN Secure Contexts]
- **Service worker.** A Service Worker is needed to subscribe and to receive `push` events. It shows the notification with `registration.showNotification()` and handles `notificationclick`. [MDN Push API] Put it at `public/sw.js`. Vite serves `public/` at `/` unhashed in dev and copies it as-is to the build [Vite assets docs], so register it from the client (for example in `app/root.tsx`) with root scope. Cadence's `public/` currently holds only `favicon.svg` and `images/`.
- **Web app manifest** (`public/manifest.webmanifest`, linked from the root `<head>`). It isn't needed on Chrome or Firefox for push. iOS needs the site added to the Home Screen; since iOS 26 that works without a manifest, but `display: standalone`, icons and `id` still help. [WebKit 16.4, WebKit 26.0]
- **VAPID keys** (RFC 8292). The application server signs a JWT with a P-256 key pair. The public key goes to `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`. The JWT `exp` must be 24 hours or less ahead, and a push service may reject bad tokens with 403. [RFC 8292] The private key is a server secret for `.env`. If a hosted vendor sends the pushes, it usually holds the keys.
- **Storing subscriptions.** Each `PushSubscription` has an endpoint that acts as a secret capability URL, plus encryption keys. Store it against the person, protect the subscribe endpoint against CSRF [MDN Push API], and expect several subscriptions per person, one per browser or device.
- **Sending.** Encrypted HTTP POST to the endpoint (RFC 8030) with `TTL`, `Urgency` and optional `Topic` headers. [RFC 8030, web.dev]

## 4. Reliability limits

- **When the browser is closed.** Safari on macOS gets pushes even when Safari isn't running, because the OS's `webpushd` wakes it. [Meet Web Push] Desktop Chrome, Edge and Firefox need the browser running [caniuse note 2]. On Android and Home Screen iOS apps, the OS push service delivers.
- **Offline devices.** The push service stores a message until the device connects or the TTL runs out. Messages that arrive late can be replaced (`Topic`) or allowed to expire. [RFC 8030 §5.2–5.4, web.dev] There is no guaranteed delivery and no read receipt in the general case.
- **Subscriptions expire.** `PushSubscription.expirationTime` may be set. [W3C Push API] A push service MUST return **404** for an expired subscription, and a revoked or unsubscribed endpoint commonly returns 410. The server must delete these subscriptions. [RFC 8030 §7.3] `pushsubscriptionchange` lets the Service Worker re-subscribe, but it is only in Chrome 138+, Firefox (partial) and Safari 16+ on macOS. **Safari on iOS doesn't support it.** [MDN BCD] So the server has to treat 404/410 as "this device is gone".
- **Throttling.** Firefox limits background pushes that don't show a notification. Pushes that do show one are exempt. [MDN Push API] Safari revokes subscriptions that break `userVisibleOnly`. [Meet Web Push]

## Sources

- [caniuse] Push API: https://caniuse.com/push-api (data read from https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/push-api.json)
- [MDN Push API] https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- [MDN requestPermission] https://developer.mozilla.org/en-US/docs/Web/API/Notification/requestPermission_static
- [MDN Secure Contexts] https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts
- [MDN BCD] `pushsubscriptionchange`: https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/pushsubscriptionchange_event (data: https://github.com/mdn/browser-compat-data/blob/main/api/ServiceWorkerGlobalScope.json)
- [Meet Web Push] WebKit, 2022-06-07: https://webkit.org/blog/12945/meet-web-push/
- [WebKit 16.4] Web Push for Web Apps on iOS and iPadOS, 2023-02-16: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- [WebKit 18.4] WebKit Features in Safari 18.4 (Declarative Web Push): https://webkit.org/blog/16574/webkit-features-in-safari-18-4/
- [WebKit 26.0] WebKit Features in Safari 26.0 ("Every site can be a web app"): https://webkit.org/blog/17333/webkit-features-in-safari-26-0/
- [Chromium blog 2020] Introducing quieter permission UI for notifications: https://blog.chromium.org/2020/01/introducing-quieter-permission-ui-for.html
- [Mozilla 2019] Restricting Notification Permission Prompts in Firefox: https://blog.mozilla.org/futurereleases/2019/11/04/restricting-notification-permission-prompts-in-firefox/
- [W3C Push API] https://www.w3.org/TR/push-api/
- [RFC 8030] Generic Event Delivery Using HTTP Push: https://www.rfc-editor.org/rfc/rfc8030
- [RFC 8292] VAPID for Web Push: https://www.rfc-editor.org/rfc/rfc8292
- [web.dev] Push notifications overview: https://web.dev/articles/push-notifications-overview
- [Vite assets docs] The `public` directory: https://vite.dev/guide/assets#the-public-directory
