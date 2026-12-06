import assert from "node:assert/strict";
import test from "node:test";
import { assertSameOrigin, securityHeaders } from "../lib/server/security.ts";
import { enforceRateLimit, consumeRateLimit, limitFailures } from "../lib/server/rate-limit.ts";
import { HttpError, routeResponse } from "../lib/server/http.ts";
import { readFileSync } from "node:fs";

test("security headers prevent framing, MIME sniffing, and referrer leakage", () => {
  const { "Content-Security-Policy": _csp, ...rest } = securityHeaders();
  assert.deepEqual(rest, {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security": "max-age=31536000",
  });
});

test("CSP locks down sources but keeps what the app needs", () => {
  const csp = securityHeaders({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co/" })["Content-Security-Policy"];
  const directive = (name: string) => csp.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `));
  assert.equal(directive("default-src"), "default-src 'self'");
  assert.equal(directive("object-src"), "object-src 'none'");
  assert.equal(directive("base-uri"), "base-uri 'self'");
  assert.equal(directive("frame-ancestors"), "frame-ancestors 'none'");
  assert.equal(directive("form-action"), "form-action 'self'");
  assert.match(directive("connect-src")!, /https:\/\/abc\.supabase\.co wss:\/\/abc\.supabase\.co/);
  assert.match(directive("connect-src")!, /https:\/\/unpkg\.com/);
  assert.match(directive("connect-src")!, / blob: /);
  assert.match(directive("script-src")!, /'wasm-unsafe-eval'/);
  assert.doesNotMatch(directive("script-src")!, /'unsafe-eval'/);
  assert.match(securityHeaders({ NODE_ENV: "development" })["Content-Security-Policy"], /'unsafe-eval'/);
});

test("failure limiter blocks a full bucket and only counts rejected attempts", async () => {
  const consumed: unknown[] = [];
  const client = (row: unknown) => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }),
    rpc: async (...args: unknown[]) => { consumed.push(args); return { data: true, error: null }; },
  }) as never;
  const fresh = { count: 20, window_started: new Date().toISOString() };
  let attempted = false;
  await assert.rejects(
    () => limitFailures(client(fresh), "k", 20, 600, async () => { attempted = true; }),
    (error: unknown) => error instanceof HttpError && error.status === 429 && (error.headers as Record<string, string>)["Retry-After"] === "600",
  );
  assert.equal(attempted, false);

  const expired = { count: 99, window_started: new Date(Date.now() - 601_000).toISOString() };
  assert.equal(await limitFailures(client(expired), "k", 20, 600, async () => "ok"), "ok");
  assert.equal(await limitFailures(client(null), "k", 20, 600, async () => "ok"), "ok");
  assert.equal(consumed.length, 0);

  await assert.rejects(() => limitFailures(client(null), "k", 20, 600, async () => { throw new HttpError(403, "x"); }), /x/);
  await assert.rejects(() => limitFailures(client(null), "k", 20, 600, async () => { throw new HttpError(500, "y"); }), /y/);
  assert.deepEqual(consumed, [["consume_rate_limit", { p_key: "k", p_limit: 20, p_window_seconds: 600 }]]);
});

test("edit-key and claim routes limit guessing", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("lib/server/invitation-request.ts"), /limitFailures\(admin, `edit-key-fail:\$\{requestFingerprint\(request\.headers\)\}`, 20, 600/);
  assert.match(read("app/api/account/invitations/claim/route.ts"), /`claim:\$\{user\.id\}`, 10, 600/);
});

test("security headers are fresh objects for each response", () => {
  const first = securityHeaders();
  first["X-Frame-Options"] = "bad";
  assert.equal(securityHeaders()["X-Frame-Options"], "DENY");
});

test("same-origin guard accepts the canonical origin and rejects missing or foreign origins", () => {
  const canonical = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  assert.doesNotThrow(() => assertSameOrigin(new Request(`${canonical}/api/auth/logout`, { headers: { origin: canonical } })));
  assert.throws(() => assertSameOrigin(new Request(`${canonical}/api/auth/logout`)), /Nguồn yêu cầu không hợp lệ/);
  assert.throws(
    () => assertSameOrigin(new Request(`${canonical}/api/auth/logout`, { headers: { origin: "https://evil.example" } })),
    /Nguồn yêu cầu không hợp lệ/,
  );
});

test("cookie and owner mutation routes call the same-origin guard", () => {
  const expected: Record<string, number> = {
    "app/api/auth/forgot-password/route.ts": 1,
    "app/api/auth/login/route.ts": 1,
    "app/api/auth/logout/route.ts": 1,
    "app/api/auth/register/route.ts": 1,
    "app/api/auth/resend-verification/route.ts": 1,
    "app/api/auth/reset-password/route.ts": 1,
    "app/api/account/invitations/claim/route.ts": 1,
    "app/api/invitations/route.ts": 1,
    "app/api/invitations/[id]/route.ts": 2,
    "app/api/invitations/[id]/guests/route.ts": 1,
    "app/api/invitations/[id]/guests/import/route.ts": 1,
    "app/api/invitations/[id]/guests/[guestId]/route.ts": 2,
    "app/api/invitations/[id]/media/route.ts": 1,
    "app/api/invitations/[id]/wishes/[wishId]/route.ts": 1,
  };
  for (const [path, count] of Object.entries(expected)) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    assert.equal(source.match(/assertSameOrigin\(request\)/g)?.length, count, path);
  }
});

test("rate limit denies only after the database says the window is exhausted", async () => {
  const calls: unknown[] = [];
  const client = { rpc: async (...args: unknown[]) => { calls.push(args); return { data: false, error: null }; } };
  assert.equal(await consumeRateLimit(client as never, "create:abc", 3, 3600), false);
  assert.deepEqual(calls, [["consume_rate_limit", { p_key: "create:abc", p_limit: 3, p_window_seconds: 3600 }]]);
});

test("rate-limit enforcement returns 429 with Retry-After", async () => {
  const client = { rpc: async () => ({ data: false, error: null }) };
  const response = await routeResponse(() => enforceRateLimit(client as never, "create:abc", 3, 90).then(() => new Response(null)));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "90");
});

test("abuse-prone routes enforce their documented buckets", () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("app/api/public/invitations/[slug]/view/route.ts"), /`view:\$\{requestFingerprint\(request\.headers\)\}:\$\{slug\}`\s*,\s*30,\s*60/);
  assert.match(read("app/api/public/invitations/[slug]/guests/[token]/route.ts"), /`guest-token:\$\{requestFingerprint\(request\.headers\)\}:\$\{slug\}`\s*,\s*30,\s*60/);
  assert.match(read("app/api/webhooks/[provider]/route.ts"), /`webhook:\$\{requestFingerprint\(request\.headers\)\}:\$\{provider\}`\s*,\s*20,\s*60/);
  assert.match(read("app/api/invitations/[id]/media/route.ts"), /`upload-ip:\$\{requestFingerprint\(request\.headers\)\}`\s*,\s*60,\s*3600/);
  assert.match(read("app/api/invitations/route.ts"), /`create:\$\{requestFingerprint\(request\.headers\)\}`\s*,\s*10,\s*3600/);
});

test("owner write buckets include both actor and invitation", () => {
  const routes = [
    "app/api/invitations/[id]/route.ts",
    "app/api/invitations/[id]/guests/route.ts",
    "app/api/invitations/[id]/guests/import/route.ts",
    "app/api/invitations/[id]/guests/[guestId]/route.ts",
    "app/api/invitations/[id]/wishes/[wishId]/route.ts",
  ];
  for (const path of routes) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(source, /`owner-write:\$\{auth\.actorKey\}:\$\{id\}`\s*,\s*120,\s*60/, path);
  }
  const invitationRoute = readFileSync(new URL("../app/api/invitations/[id]/route.ts", import.meta.url), "utf8");
  assert.equal(invitationRoute.match(/owner-write:/g)?.length, 2, "PATCH and DELETE must both be limited");
});
