// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";
import { resendMailer, resetEmail } from "../server/mail.mjs";

function memoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null; },
    async setJSON(k, v) { m.set(k, structuredClone(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
  };
}

function client({ mail = true } = {}) {
  let clock = Date.parse("2026-12-21T10:00:00Z");
  const sent = [];
  const app = createApp({
    store: memoryStore(),
    getSecret: async () => "test-secret",
    sendEmail: mail ? async (m) => { sent.push(m); } : null,
    siteUrl: "https://arcasa.test",
    now: () => clock,
  });
  const call = async (method, path, body, { token, ip = "10.0.0.1" } = {}) => {
    const headers = { "x-nf-client-connection-ip": ip };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = "Bearer " + token;
    const res = await app(new Request("http://localhost/api" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };
  const linkToken = () => sent.at(-1).text.match(/\/reset#([\w-]+)/)[1];
  return { call, sent, linkToken, wait: (ms) => (clock += ms) };
}

const MIN = 60_000;
const signup = (c, email = "a@arcasa.test", password = "first password") => c.call("POST", "/auth/signup", { email, password, name: "A" });

test("five wrong passwords pause sign-in for that email, even with the right one", async () => {
  const c = client();
  await signup(c);
  for (let i = 0; i < 5; i++) assert.equal((await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "wrong " + i })).status, 401);
  const blocked = await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "first password" });
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /Wait 15 minutes/);
  c.wait(16 * MIN);
  assert.equal((await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "first password" })).status, 200);
});

test("a correct sign-in clears the count of wrong passwords", async () => {
  const c = client();
  await signup(c);
  for (let i = 0; i < 4; i++) await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "wrong" });
  assert.equal((await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "first password" })).status, 200);
  for (let i = 0; i < 4; i++) assert.equal((await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "wrong" })).status, 401);
});

test("one network address can't try many emails without pausing", async () => {
  const c = client();
  for (let i = 0; i < 30; i++) await c.call("POST", "/auth/login", { email: `x${i}@arcasa.test`, password: "guess" });
  assert.equal((await c.call("POST", "/auth/login", { email: "new@arcasa.test", password: "guess" })).status, 429);
  assert.equal((await c.call("POST", "/auth/login", { email: "new@arcasa.test", password: "guess" }, { ip: "10.0.0.2" })).status, 401);
});

test("deleting an account counts wrong passwords too", async () => {
  const c = client();
  const { body } = await signup(c);
  for (let i = 0; i < 5; i++) assert.equal((await c.call("DELETE", "/me", { password: "wrong" }, { token: body.token })).status, 403);
  assert.equal((await c.call("DELETE", "/me", { password: "first password" }, { token: body.token })).status, 429);
});

test("forgot password answers the same for unknown emails and only mails real accounts", async () => {
  const c = client();
  await signup(c);
  const unknown = await c.call("POST", "/auth/forgot", { email: "nobody@arcasa.test" });
  assert.deepEqual([unknown.status, unknown.body], [200, { sent: true }]);
  assert.equal(c.sent.length, 0);
  const known = await c.call("POST", "/auth/forgot", { email: " A@Arcasa.test ", lang: "ar" });
  assert.deepEqual([known.status, known.body], [200, { sent: true }]);
  assert.equal(c.sent.length, 1);
  assert.equal(c.sent[0].to, "a@arcasa.test");
  assert.match(c.sent[0].text, /^.*https:\/\/arcasa\.test\/reset#[\w-]{32}$/m);
  assert.match(c.sent[0].subject, /أركاسا/);
  assert.equal((await c.call("POST", "/auth/forgot", { email: "not an email" })).status, 400);
});

test("a reset link sets a new password once, signs other devices out, and signs this one in", async () => {
  const c = client();
  const old = (await signup(c)).body.token;
  await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" });
  const token = c.linkToken();
  assert.equal((await c.call("POST", "/auth/reset", { token, password: "short" })).status, 400);
  const r = await c.call("POST", "/auth/reset", { token, password: "second password" });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.email, "a@arcasa.test");
  assert.equal((await c.call("GET", "/me", undefined, { token: r.body.token })).status, 200);
  assert.equal((await c.call("GET", "/me", undefined, { token: old })).status, 401, "the old session ends");
  assert.equal((await c.call("POST", "/auth/reset", { token, password: "third password" })).status, 410, "a link works once");
  assert.equal((await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "first password" })).status, 401);
  assert.equal((await c.call("POST", "/auth/login", { email: "a@arcasa.test", password: "second password" })).status, 200);
});

test("reset links expire after an hour, and an earlier link stops working once a newer one is used", async () => {
  const c = client();
  await signup(c);
  await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" });
  const first = c.linkToken();
  c.wait(61 * MIN);
  assert.equal((await c.call("POST", "/auth/reset", { token: first, password: "second password" })).status, 410);
  await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" });
  const a = c.linkToken();
  await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" });
  const b = c.linkToken();
  assert.equal((await c.call("POST", "/auth/reset", { token: b, password: "second password" })).status, 200);
  assert.equal((await c.call("POST", "/auth/reset", { token: a, password: "third password" })).status, 410);
  assert.equal((await c.call("POST", "/auth/reset", { token: "made-up-token-made-up-token", password: "third password" })).status, 410);
});

test("reset emails are limited per account and per network address", async () => {
  const c = client();
  await signup(c);
  for (let i = 0; i < 5; i++) assert.equal((await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" })).status, 200);
  assert.equal(c.sent.length, 3, "only three emails an hour to one account");
  for (let i = 0; i < 5; i++) await c.call("POST", "/auth/forgot", { email: `n${i}@arcasa.test` });
  assert.equal((await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" })).status, 429);
  c.wait(61 * MIN);
  assert.equal((await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" })).status, 200);
  assert.equal(c.sent.length, 4);
});

test("without email set up, forgot password says so instead of pretending", async () => {
  const c = client({ mail: false });
  await signup(c);
  const r = await c.call("POST", "/auth/forgot", { email: "a@arcasa.test" });
  assert.equal(r.status, 503);
  assert.match(r.body.error, /isn't set up yet/);
});

test("sessions from before this change keep working", async () => {
  const c = client();
  const { body } = await signup(c);
  const [payload, sig] = body.token.split(".");
  const p = JSON.parse(Buffer.from(payload, "base64url").toString());
  assert.equal(p.pv, 0);
  // An older token has no pv at all; it must still be accepted for an account that never reset its password.
  const { signToken } = await import("../server/auth.mjs");
  const legacy = signToken({ sub: p.sub, ek: p.ek }, "test-secret");
  assert.ok(sig);
  assert.equal((await c.call("GET", "/me", undefined, { token: legacy })).status, 200);
});

test("the Resend mailer sends the right request and reports refusals", async () => {
  const calls = [];
  const ok = resendMailer({ apiKey: "re_test", from: "Arcasa <hi@arcasa.test>", fetchImpl: async (url, init) => { calls.push([url, init]); return new Response("{}", { status: 200 }); } });
  await ok({ to: "a@arcasa.test", ...resetEmail("https://arcasa.test/reset#abc") });
  assert.equal(calls[0][0], "https://api.resend.com/emails");
  assert.equal(calls[0][1].headers.authorization, "Bearer re_test");
  const sentBody = JSON.parse(calls[0][1].body);
  assert.deepEqual(sentBody.to, ["a@arcasa.test"]);
  assert.match(sentBody.html, /href="https:\/\/arcasa\.test\/reset#abc"/);
  const refused = resendMailer({ apiKey: "x", from: "y", fetchImpl: async () => new Response("domain not verified", { status: 403 }) });
  await assert.rejects(refused({ to: "a@b.co", subject: "s", text: "t", html: "h" }), /403/);
});
