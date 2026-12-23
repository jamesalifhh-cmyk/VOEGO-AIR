import test from "node:test";
import assert from "node:assert/strict";
import { createOpenSEOHandlers, createOpenSEOHandlersFromEnvironment } from "./openseo-adapter.mjs";

const config = {
  bridgeUrl: "https://agent-bridge.example.com",
  bearerToken: "mock-bridge-token-with-at-least-thirty-two-characters",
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

test("sends the fixed site overview operation to the configured bridge", async () => {
  let url;
  let options;
  const handlers = createOpenSEOHandlers({
    ...config,
    fetchImpl: async (requestUrl, requestOptions) => {
      url = new URL(requestUrl);
      options = requestOptions;
      return response({ data: { domain: "voegoair.com", indexedPages: 12 } });
    },
  });
  const result = await handlers.openseo_site_overview({});
  assert.equal(url.pathname, "/v1/agent-tools/openseo_site_overview");
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.get("Authorization"), `Bearer ${config.bearerToken}`);
  assert.deepEqual(JSON.parse(options.body), {});
  assert.deepEqual(result, { domain: "voegoair.com", indexedPages: 12 });
});

test("sends only the validated keyword topic and propagates AbortSignal", async () => {
  let received;
  const controller = new AbortController();
  const handlers = createOpenSEOHandlers({
    ...config,
    fetchImpl: async (_url, options) => {
      received = options;
      return response({ data: { keywords: ["passagens aéreas"] } });
    },
  });
  const result = await handlers.openseo_keyword_research({ topic: "passagens aéreas" }, { signal: controller.signal });
  assert.equal(received.signal, controller.signal);
  assert.deepEqual(JSON.parse(received.body), { topic: "passagens aéreas" });
  assert.deepEqual(result, { keywords: ["passagens aéreas"] });
});

test("rejects unsafe endpoints and weak bridge tokens", () => {
  assert.throws(() => createOpenSEOHandlers({ ...config, bridgeUrl: "http://bridge.example.com" }), /HTTPS origin/);
  assert.throws(() => createOpenSEOHandlers({ ...config, bridgeUrl: "https://localhost" }), /publicly resolvable/);
  assert.throws(() => createOpenSEOHandlers({ ...config, bearerToken: "weak" }), /at least 32 characters/);
});

test("bounds and validates bridge responses", async () => {
  const invalid = createOpenSEOHandlers({ ...config, fetchImpl: async () => ({ ok: true, text: async () => "not-json" }) });
  await assert.rejects(invalid.openseo_site_overview({}), /invalid JSON/);
  const huge = createOpenSEOHandlers({ ...config, fetchImpl: async () => ({ ok: true, headers: new Headers(), text: async () => "x".repeat(65_537) }) });
  await assert.rejects(huge.openseo_site_overview({}), /64 KiB limit/);
  const failed = createOpenSEOHandlers({ ...config, fetchImpl: async () => response({ status: "error" }) });
  await assert.rejects(failed.openseo_site_overview({}), /operation failed/);
});

test("environment factory remains disabled until both bridge settings exist", () => {
  assert.equal(createOpenSEOHandlersFromEnvironment({}), undefined);
  assert.throws(() => createOpenSEOHandlersFromEnvironment({ VOEGO_OPENSEO_BRIDGE_URL: config.bridgeUrl }), /configure .* together/);
  const handlers = createOpenSEOHandlersFromEnvironment({
    VOEGO_OPENSEO_BRIDGE_URL: config.bridgeUrl,
    VOEGO_OPENSEO_BRIDGE_TOKEN: config.bearerToken,
  }, { fetchImpl: async () => response({ data: {} }) });
  assert.equal(typeof handlers.openseo_keyword_research, "function");
});
