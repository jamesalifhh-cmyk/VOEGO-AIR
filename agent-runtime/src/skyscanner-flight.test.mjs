import test from "node:test";
import assert from "node:assert/strict";
import { createSkyscannerFlightClient, createSkyscannerFlightClientFromEnvironment, validateSkyscannerQuery } from "./skyscanner-flight.mjs";

const query = {
  market: "BR",
  locale: "pt-BR",
  currency: "BRL",
  queryLegs: [{
    originPlaceId: { iata: "GRU" },
    destinationPlaceId: { iata: "LIS" },
    date: { year: 2027, month: 4, day: 12 },
  }],
  adults: 1,
  cabinClass: "CABIN_CLASS_ECONOMY",
};
function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => "corr_test_123" }, text: async () => JSON.stringify(payload) };
}

test("external Skyscanner calls are disabled by default", async () => {
  let calls = 0;
  const client = createSkyscannerFlightClient({ apiKey: "test-api-key", fetchImpl: async () => { calls += 1; return response({}); } });
  await assert.rejects(client.createSearch(query), /External Skyscanner calls are disabled/);
  assert.equal(calls, 0);
});

test("creates a live search using the documented server-side API key header", async () => {
  let request;
  const client = createSkyscannerFlightClient({
    apiKey: "test-api-key",
    allowExternalCalls: true,
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return response({ sessionToken: "session_12345678", status: "RESULT_STATUS_INCOMPLETE", itineraries: [] });
    },
  });
  const result = await client.createSearch(query);
  assert.equal(request.url, "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search/create");
  assert.equal(request.options.headers["x-api-key"], "test-api-key");
  assert.equal(request.body.query.market, "BR");
  assert.equal(request.body.query.queryLegs[0].originPlaceId.iata, "GRU");
  assert.equal(result.sessionToken, "session_12345678");
  assert.equal(result.provider, "skyscanner");
});

test("polls an existing search session without retry loops", async () => {
  let request;
  const client = createSkyscannerFlightClient({
    apiKey: "test-api-key",
    allowExternalCalls: true,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({ status: "RESULT_STATUS_COMPLETE", itineraries: [] });
    },
  });
  const result = await client.pollSearch("session_12345678");
  assert.equal(request.url, "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search/poll/session_12345678");
  assert.equal(request.options.body, undefined);
  assert.equal(result.status, "RESULT_STATUS_COMPLETE");
});

test("validates query fields and real dates before making network requests", () => {
  assert.equal(validateSkyscannerQuery(query).cabinClass, "CABIN_CLASS_ECONOMY");
  assert.throws(() => validateSkyscannerQuery({ ...query, currency: "brl" }), /currency/);
  assert.throws(() => validateSkyscannerQuery({ ...query, adults: 0 }), /adults/);
  assert.throws(() => validateSkyscannerQuery({ ...query, queryLegs: [] }), /between 1 and 6/);
  assert.throws(() => validateSkyscannerQuery({ ...query, queryLegs: [{ ...query.queryLegs[0], date: { year: 2027, month: 2, day: 30 } }] }), /real calendar date/);
  assert.throws(() => validateSkyscannerQuery({ ...query, unexpected: true }), /unsupported fields/);
});

test("rejects invalid session tokens and sanitizes provider errors", async () => {
  const client = createSkyscannerFlightClient({
    apiKey: "test-secret-value",
    allowExternalCalls: true,
    fetchImpl: async () => response({ error: { message: "leaked test-secret-value" } }, 429),
  });
  await assert.rejects(client.pollSearch("bad token"), /invalid format/);
  await assert.rejects(client.createSearch(query), (error) => {
    assert.match(error.message, /HTTP 429/);
    assert.doesNotMatch(error.message, /leaked|test-secret-value/);
    return true;
  });
});

test("requires partner credentials and returns null when the secret is absent", () => {
  assert.equal(createSkyscannerFlightClientFromEnvironment({}), null);
  assert.throws(() => createSkyscannerFlightClient({ apiKey: "short" }), /invalid/);
});

test("rejects oversized or malformed JSON responses", async () => {
  const oversized = createSkyscannerFlightClient({
    apiKey: "test-api-key",
    allowExternalCalls: true,
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "x".repeat(2_000_001) }),
  });
  await assert.rejects(oversized.createSearch(query), /2 MB safety limit/);
  const malformed = createSkyscannerFlightClient({
    apiKey: "test-api-key",
    allowExternalCalls: true,
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "not-json" }),
  });
  await assert.rejects(malformed.createSearch(query), /invalid JSON/);
});
