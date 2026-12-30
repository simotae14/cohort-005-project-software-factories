// PROTOTYPE — throwaway Knock spike. Not production code; never import from app/.
// Question: does Knock's headless API carry a Cadence Notification end to end?
// Run: node prototypes/knock-feed-spike/server.mjs   then open http://localhost:4545
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";

process.loadEnvFile(new URL("../../.env", import.meta.url));
const {
  KNOCK_SECRET_API_KEY: SK,
  KNOCK_SIGNING_KEY,
  KNOCK_PUBLIC_API_KEY: PK,
  KNOCK_FEED_CHANNEL_ID: FEED,
  KNOCK_API_URL: API,
} = process.env;
const PORT = 4545;
const signingKey = Buffer.from(KNOCK_SIGNING_KEY, "base64").toString("utf8");

// --- Signed recipient identity: RS256 JWT, sub = Cadence user id. No library. ---
function b64url(x) {
  return Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
}
function signUserToken(userId, ttlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url({ alg: "RS256", typ: "JWT" });
  const body = b64url({ sub: userId, iat: now, exp: now + ttlSeconds });
  const sig = crypto.sign("RSA-SHA256", Buffer.from(`${head}.${body}`), signingKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}

async function knock(method, path, body) {
  const t0 = performance.now();
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${SK}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, ms: Math.round(performance.now() - t0), json };
}

const SAMPLE_DATA = {
  "refund-request-decided": { course_title: "Spike Course", decision: "approved", admin_note: "Prototype run" },
  "discussion-reply": {
    replier_name: "Ada Instructor", lesson_title: "Lesson 1", reply_excerpt: "Here's the answer…",
    course_slug: "spike-course", lesson_id: "1", reply_from_staff: "true",
  },
};

function readBody(req) {
  return new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d ? JSON.parse(d) : {})); });
}
function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj, null, 2));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(fs.readFileSync(new URL("./index.html", import.meta.url)));
    }
    // In Cadence the user id would come from the session, never a query param.
    if (url.pathname === "/token") {
      const user = url.searchParams.get("user");
      const ttl = Number(url.searchParams.get("ttl") ?? 3600);
      // Identify: example.com address, so Knock's built-in email channel (members only) can never deliver.
      const identify = await knock("PUT", `/v1/users/${encodeURIComponent(user)}`, {
        name: `Spike ${user}`, email: `${user}@example.com`,
      });
      return send(res, 200, { token: signUserToken(user, ttl), pk: PK, feed: FEED, api: API, identify: { status: identify.status, ms: identify.ms } });
    }
    if (url.pathname === "/trigger" && req.method === "POST") {
      const { workflow, user, data } = await readBody(req);
      const triggeredAt = Date.now();
      const r = await knock("POST", `/v1/workflows/${workflow}/trigger`, {
        recipients: [user],
        data: data ?? SAMPLE_DATA[workflow],
      });
      return send(res, 200, { triggeredAt, ...r });
    }
    // Every message Knock made for the user, newest first: shows which channel steps ran.
    if (url.pathname === "/messages") {
      const user = url.searchParams.get("user");
      const r = await knock("GET", `/v1/users/${encodeURIComponent(user)}/messages?page_size=20`);
      const items = (r.json.items ?? []).map((m) => ({
        workflow: m.source?.key, channel_id: m.channel_id, status: m.status,
        engagement: m.engagement_statuses, reply_from_staff: m.data?.reply_from_staff,
        typeof_reply_from_staff: typeof m.data?.reply_from_staff, inserted_at: m.inserted_at,
      }));
      return send(res, r.status, { ms: r.ms, items });
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: String(e?.stack ?? e) });
  }
}).listen(PORT, () => console.log(`PROTOTYPE knock spike on http://localhost:${PORT}`));
