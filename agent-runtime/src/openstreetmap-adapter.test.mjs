import test from "node:test";
import assert from "node:assert/strict";
import { createOpenStreetMapHandlers, createOpenStreetMapHandlersFromEnvironment } from "./openstreetmap-adapter.mjs";

const config = {
  geocodingUrl: "https://geo.example.test/search",
  routingUrl: "https://route.example.test",
  userAgent: "VOEGO-AIR-Agent/2.0 contact: ops@example.test",
  minRequestIntervalMs: 0,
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

test("geocodes place candidates, normalizes coordinates and caches results", async () => {
  let calls = 0;
  const handlers = createOpenStreetMapHandlers({
    ...config,
    fetchImpl: async (url, options) => {
      calls += 1;
      assert.equal(options.headers.get("User-Agent"), config.userAgent);
      assert.equal(options.redirect, "error");
      assert.match(String(url), /format=jsonv2/);
      return response([{ lat: "-23.45", lon: "-46.53", display_name: "Guarulhos, São Paulo", type: "city" }]);
    },
  });
  const first = await handlers.osm_geocode({ query: "Guarulhos" });
  const second = await handlers.osm_geocode({ query: "Guarulhos" });
  assert.equal(first[0].lat, -23.45);
  assert.equal(first[0].lon, -46.53);
  assert.equal(second[0].displayName, "Guarulhos, São Paulo");
  assert.equal(calls, 1);
});

test("calculates route summaries without exposing raw provider payloads", async () => {
  let requestedUrl;
  const handlers = createOpenStreetMapHandlers({
    ...config,
    fetchImpl: async (url) => {
      requestedUrl = String(url);
      return response({ code: "Ok", routes: [{ distance: 12500, duration: 1800, geometry: "private-large-geometry" }] });
    },
  });
  const result = await handlers.osm_route({
    start: { lat: -23.5, lon: -46.6 },
    end: { lat: -23.4, lon: -46.5 },
    profile: "car",
  });
  assert.equal(result.distanceMeters, 12500);
  assert.equal(result.durationSeconds, 1800);
  assert.equal("geometry" in result, false);
  assert.match(requestedUrl, /route\/v1\/car/);
});

test("rejects insecure endpoints, query strings, missing contact identity and invalid options", () => {
  assert.throws(() => createOpenStreetMapHandlers({ ...config, geocodingUrl: "http://geo.example.test" }), /HTTPS/);
  assert.throws(() => createOpenStreetMapHandlers({ ...config, geocodingUrl: "https://geo.example.test/search?token=secret" }), /query parameters/);
  assert.throws(() => createOpenStreetMapHandlers({ ...config, userAgent: "VOEGO-AIR-Agent/2.0" }), /contact email or URL/);
  assert.throws(() => createOpenStreetMapHandlers({ ...config, userAgent: "VOEGO-AIR-Agent/2.0\nX-Injected: yes ops@example.test" }), /contact email or URL/);
  assert.throws(() => createOpenStreetMapHandlers({ ...config, minRequestIntervalMs: -1 }), /minRequestIntervalMs/);
});

test("rejects invalid provider responses and HTTP failures", async () => {
  const invalid = createOpenStreetMapHandlers({ ...config, fetchImpl: async () => response([{ lat: "999", lon: "0", display_name: "Bad" }]) });
  await assert.rejects(invalid.osm_geocode({ query: "Somewhere" }), /invalid place candidate/);
  const unavailable = createOpenStreetMapHandlers({ ...config, fetchImpl: async () => response({}, 503) });
  await assert.rejects(unavailable.osm_route({ start: { lat: 0, lon: 0 }, end: { lat: 1, lon: 1 }, profile: "car" }), /HTTP 503/);
  const invalidJson = createOpenStreetMapHandlers({ ...config, fetchImpl: async () => ({ ok: true, text: async () => "not-json" }) });
  await assert.rejects(invalidJson.osm_geocode({ query: "Nowhere" }), /invalid JSON/);
  const huge = createOpenStreetMapHandlers({ ...config, fetchImpl: async () => ({ ok: true, headers: new Headers(), text: async () => "x".repeat(65_537) }) });
  await assert.rejects(huge.osm_geocode({ query: "Nowhere" }), /64 KiB limit/);
});

test("honors AbortSignal while waiting for the provider rate limit", async () => {
  const handlers = createOpenStreetMapHandlers({
    ...config,
    minRequestIntervalMs: 1000,
    now: () => 1000,
    fetchImpl: async () => response([]),
  });
  await handlers.osm_geocode({ query: "First request" });
  const controller = new AbortController();
  const pending = handlers.osm_geocode({ query: "Second request" }, { signal: controller.signal });
  controller.abort(new Error("cancelled"));
  await assert.rejects(pending, /cancelled/);
});

test("environment factory remains disabled unless all explicit settings exist", () => {
  assert.equal(createOpenStreetMapHandlersFromEnvironment({}), undefined);
  assert.throws(() => createOpenStreetMapHandlersFromEnvironment({ VOEGO_OSM_NOMINATIM_URL: config.geocodingUrl }), /configure .* together/);
  const handlers = createOpenStreetMapHandlersFromEnvironment({
    VOEGO_OSM_NOMINATIM_URL: config.geocodingUrl,
    VOEGO_OSM_ROUTING_URL: config.routingUrl,
    VOEGO_OSM_USER_AGENT: config.userAgent,
  }, { fetchImpl: async () => response([]), minRequestIntervalMs: 0 });
  assert.equal(typeof handlers.osm_geocode, "function");
});

test("rejects unsafe direct routing profiles and invalid direct coordinates", async () => {
  const handlers = createOpenStreetMapHandlers({
    ...config,
    fetchImpl: async () => {
      throw new Error("fetch must not run for invalid input");
    },
  });
  await assert.rejects(handlers.osm_route({
    start: { lat: 0, lon: 0 },
    end: { lat: 1, lon: 1 },
    profile: "car/../../admin",
  }), /profile must be car, bike or foot/);
  await assert.rejects(handlers.osm_route({
    start: { lat: 91, lon: 0 },
    end: { lat: 1, lon: 1 },
    profile: "car",
  }), /start must contain valid latitude and longitude/);
  await assert.rejects(handlers.osm_route({
    start: { lat: 0, lon: 0 },
    end: { lat: 1, lon: 181 },
    profile: "car",
  }), /end must contain valid latitude and longitude/);
  await assert.rejects(handlers.osm_geocode({ query: " " }), /query must contain between 2 and 200 characters/);
});
