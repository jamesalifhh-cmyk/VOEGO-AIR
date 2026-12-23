import test from "node:test";
import assert from "node:assert/strict";
import { createSupabaseHandlers, createSupabaseHandlersFromEnvironment, validateSupabaseTableAllowlist } from "./supabase-adapter.mjs";

const readOnlyUserId = "00000000-0000-4000-8000-000000000001";
function makeJwt(claims = {}) {
  const payload = Buffer.from(JSON.stringify({
    sub: readOnlyUserId,
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  })).toString("base64url");
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.mock-signature`;
}
const config = {
  supabaseUrl: "https://project-ref.supabase.co",
  publishableKey: "sb_publishable_mock_key",
  readOnlyAccessToken: makeJwt(),
  readOnlyUserId,
  tables: { destinations: ["id", "name", "country"] },
};

function response(payload, status = 200) {
  const body = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-length": String(Buffer.byteLength(body, "utf8")) }),
    text: async () => body,
  };
}

test("lists only explicitly allowlisted tables", async () => {
  const handlers = createSupabaseHandlers({ ...config, fetchImpl: async () => response([]) });
  assert.deepEqual(await handlers.supabase_list_allowed_tables(), ["destinations"]);
});

test("reads only allowlisted columns using GET and a bounded limit", async () => {
  let requestedUrl;
  let requestedOptions;
  const handlers = createSupabaseHandlers({
    ...config,
    fetchImpl: async (url, options) => {
      requestedUrl = new URL(url);
      requestedOptions = options;
      return response([{ id: 1, name: "Guarulhos" }]);
    },
  });
  const result = await handlers.supabase_read_table({ table: "destinations", columns: ["id", "name"], limit: 5 });
  assert.equal(requestedOptions.method, "GET");
  assert.equal(requestedOptions.redirect, "error");
  assert.equal(requestedOptions.headers.get("apikey"), config.publishableKey);
  assert.equal(requestedOptions.headers.get("Authorization"), `Bearer ${config.readOnlyAccessToken}`);
  assert.equal(requestedUrl.pathname, "/rest/v1/destinations");
  assert.equal(requestedUrl.searchParams.get("select"), "id,name");
  assert.equal(requestedUrl.searchParams.get("limit"), "5");
  assert.deepEqual(result.rows, [{ id: 1, name: "Guarulhos" }]);
});

test("passes cancellation to fetch and rejects non-success responses", async () => {
  let signal;
  const handlers = createSupabaseHandlers({
    ...config,
    fetchImpl: async (_url, options) => { signal = options.signal; return response({}, 403); },
  });
  const controller = new AbortController();
  await assert.rejects(handlers.supabase_read_table({ table: "destinations", columns: ["id"], limit: 1 }, { signal: controller.signal }), /HTTP 403/);
  assert.equal(signal, controller.signal);
});

test("rejects non-HTTPS project URLs and missing or oversized credentials", () => {
  assert.throws(() => createSupabaseHandlers({ ...config, supabaseUrl: "http://project-ref.supabase.co" }), /HTTPS project root/);
  assert.throws(() => createSupabaseHandlers({ ...config, publishableKey: "short" }), /publishableKey/);
  assert.throws(() => createSupabaseHandlers({ ...config, readOnlyAccessToken: "short" }), /signed Supabase user JWT/);
  assert.throws(() => createSupabaseHandlers({ ...config, readOnlyAccessToken: makeJwt({ role: "service_role" }) }), /dedicated read-only user/);
  assert.throws(() => createSupabaseHandlers({ ...config, readOnlyAccessToken: makeJwt({ sub: "00000000-0000-4000-8000-000000000099" }) }), /dedicated read-only user/);
  assert.throws(() => createSupabaseHandlers({ ...config, readOnlyAccessToken: makeJwt({ exp: 1 }) }), /dedicated read-only user/);
});

test("validates table and column allowlists against safe identifiers", () => {
  assert.deepEqual(validateSupabaseTableAllowlist(config.tables), config.tables);
  assert.throws(() => validateSupabaseTableAllowlist({ "users;drop table": ["id"] }), /valid Postgres identifier/);
  assert.throws(() => validateSupabaseTableAllowlist({ users: ["id", "id"] }), /unique safe columns/);
  assert.throws(() => validateSupabaseTableAllowlist({ users: ["email.address"] }), /unique safe columns/);
});

test("refuses tables and columns outside the allowlist", async () => {
  const handlers = createSupabaseHandlers({ ...config, fetchImpl: async () => response([]) });
  await assert.rejects(handlers.supabase_read_table({ table: "users", columns: ["id"], limit: 5 }), /not allowlisted/);
  await assert.rejects(handlers.supabase_read_table({ table: "destinations", columns: ["email"], limit: 5 }), /not allowlisted/);
});

test("rejects invalid JSON responses and row counts over the requested limit", async () => {
  const invalid = createSupabaseHandlers({ ...config, fetchImpl: async () => ({ ok: true, text: async () => "not-json" }) });
  await assert.rejects(invalid.supabase_read_table({ table: "destinations", columns: ["id"], limit: 1 }), /invalid JSON/);
  const oversized = createSupabaseHandlers({ ...config, fetchImpl: async () => response([{ id: 1 }, { id: 2 }]) });
  await assert.rejects(oversized.supabase_read_table({ table: "destinations", columns: ["id"], limit: 1 }), /unexpected row set/);
  const huge = createSupabaseHandlers({ ...config, fetchImpl: async () => ({ ok: true, headers: new Headers(), text: async () => "x".repeat(65_537) }) });
  await assert.rejects(huge.supabase_read_table({ table: "destinations", columns: ["id"], limit: 1 }), /64 KiB limit/);
});

test("environment factory stays disabled unless all server settings and allowlist are present", () => {
  assert.equal(createSupabaseHandlersFromEnvironment({}), undefined);
  assert.throws(() => createSupabaseHandlersFromEnvironment({ VOEGO_SUPABASE_URL: config.supabaseUrl }), /configure .* together/);
  const handlers = createSupabaseHandlersFromEnvironment({
    VOEGO_SUPABASE_URL: config.supabaseUrl,
    VOEGO_SUPABASE_PUBLISHABLE_KEY: config.publishableKey,
    VOEGO_SUPABASE_READONLY_JWT: config.readOnlyAccessToken,
    VOEGO_SUPABASE_READONLY_USER_ID: config.readOnlyUserId,
    VOEGO_SUPABASE_TABLES_JSON: JSON.stringify(config.tables),
  }, { fetchImpl: async () => response([]) });
  assert.equal(typeof handlers.supabase_read_table, "function");
});
