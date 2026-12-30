# PROTOTYPE — Knock headless feed spike (throwaway, never merge)

Answers [Does the vendor's headless API carry a Cadence Notification end to end?](https://github.com/simotae14/cohort-005-project-software-factories/issues/6).

- `server.mjs`: no-dependency Node server: signs RS256 user tokens with `node:crypto`, identifies users, triggers workflows over REST. `node prototypes/knock-feed-spike/server.mjs` → http://localhost:4545
- `index.html`: hand-built feed on `@knocklabs/client@0.23.1` (via esm.sh): fetch, realtime, mark read / mark all read, 30s-token refresh.
- `e2e-node.mjs`: the same loop run headless from Node. Needs `@knocklabs/client@0.23.1` and `ws` installed in `/tmp/knockclient`. The client only opens its socket when `window` exists, so the script shims it.

Needs `.env` with the Development keys (see "Sign up for the chosen vendor"), and `refund-request-decided` and `discussion-reply` committed in Development.

The findings are in the ticket's resolution comment.
