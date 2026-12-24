import test from "node:test";
import assert from "node:assert/strict";
import { createSkyscannerFlightsClient, SkyscannerApiError } from "./skyscanner-flights-adapter.mjs";

const query = {
  originIata: "GRU",
  destinationIata: "LIS",
  outboundDate: "2027-03-10",
  inboundDate: "2027-03-20",
  adults: 2,
};

function response(payload, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name.toLowerCase()] || null },
    text: async () => JSON.stringify(payload),
  };
}

const payload = (status = "RESULT_STATUS_COMPLETE") => ({
  sessionToken: "session-token-123",
  status,
  content: { results: {
    itineraries: {
      itinerary1: {
        legIds: ["out", "in"],
        pricingOptions: [
          { price: { amount: "1500.50", unit: "PRICE_UNIT_PER_ADULT" }, items: [{ deepLink: "https://www.skyscanner.net/transport/flights/gru/lis/" }] },
          { price: { amount: "1600.00" }, items: [{ deepLink: "https://www.skyscanner.net/transport/flights/gru/lis/agent/" }] },
        ],
      },
    },
    legs: {
      out: { originPlaceId: "p1", destinationPlaceId: "p2", departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 }, arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 }, durationInMinutes: 710, stopCount: 0, segmentIds: ["s1"], marketingCarrierIds: ["c1"] },
      in: { originPlaceId: "p2", destinationPlaceId: "p1", departureDateTime: { year: 2027, month: 3, day: 20, hour: 12, minute: 0, second: 0 }, arrivalDateTime: { year: 2027, month: 3, day: 20, hour: 22, minute: 0, second: 0 }, durationInMinutes: 600, stopCount: 0, segmentIds: ["s2"], marketingCarrierIds: ["c1"] },
    },
    places: { p1: { iata: "GRU" }, p2: { iata: "LIS" } },
    segments: {
      s1: { originPlaceId: "p1", destinationPlaceId: "p2", departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 }, arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 }, durationInMinutes: 710, marketingFlightNumber: "TP84", marketingCarrierId: "c1" },
      s2: { originPlaceId: "p2", destinationPlaceId: "p1", departureDateTime: { year: 2027, month: 3, day: 20, hour: 12, minute: 0, second: 0 }, arrivalDateTime: { year: 2027, month: 3, day: 20, hour: 22, minute: 0, second: 0 }, durationInMinutes: 600, marketingFlightNumber: "TP85", marketingCarrierId: "c1" },
    },
    carriers: { c1: { name: "TAP Air Portugal" } },
  } },
});

test("creates a live search with the documented v3 request and API key header", async () => {
  let request;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    now: () => Date.parse("2027-01-01T10:00:00.000Z"),
    fetchImpl: async (url, options) => { request = { url, options }; return response(payload()); },
  });
  const result = await client.createSearch(query);
  assert.equal(request.url, "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search/create");
  assert.equal(request.options.headers["x-api-key"], "test-key");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.query.queryLegs, [
    { originPlaceId: { iata: "GRU" }, destinationPlaceId: { iata: "LIS" }, date: { year: 2027, month: 3, day: 10 } },
    { originPlaceId: { iata: "LIS" }, destinationPlaceId: { iata: "GRU" }, date: { year: 2027, month: 3, day: 20 } },
  ]);
  assert.equal(body.query.market, "BR");
  assert.equal(body.query.locale, "pt-BR");
  assert.equal(body.query.currency, "BRL");
  assert.equal(result.status, "complete");
  assert.equal(result.sessionToken, "session-token-123");
  assert.equal(result.snapshot.source.providerId, "skyscanner");
  assert.equal(result.snapshot.items[0].price.amount, 1500.5);
  assert.equal(result.snapshot.items[0].availability, "available");
  assert.equal(result.snapshot.items[0].title, "GRU → LIS · TAP Air Portugal · ida e volta");
  assert.equal(result.snapshot.items[0].flightDetails.legs[0].departureLocal, "2027-03-10T22:15:00");
  assert.equal(result.snapshot.items[0].flightDetails.legs[0].segments[0].flightNumber, "TP84");
  assert.equal(result.snapshot.items[0].flightDetails.legs[1].origin, "LIS");
  assert.equal(result.snapshot.liveAvailabilityVerified, false);
  assert.equal(result.snapshot.pricesVerified, false);
});

test("polls a session without sending a request body", async () => {
  let request;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async (url, options) => { request = { url, options }; return response(payload("RESULT_STATUS_INCOMPLETE")); },
  });
  const result = await client.pollSearch("session-token-123", query);
  assert.equal(request.url, "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search/poll/session-token-123");
  assert.equal(request.options.body, undefined);
  assert.equal(result.status, "running");
});

test("polls only up to the configured bounded attempt count", async () => {
  let calls = 0;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async () => { calls += 1; return response({ ...payload("RESULT_STATUS_INCOMPLETE"), sessionToken: "session-token-123" }); },
  });
  const result = await client.searchUntilComplete(query, { maxPolls: 2, pollIntervalMs: 0 });
  assert.equal(calls, 3);
  assert.equal(result.pollLimitReached, true);
  assert.equal(result.pollingComplete, false);
});

test("rejects invalid routes, dates, passenger counts and session tokens", async () => {
  const client = createSkyscannerFlightsClient({ apiKey: "test-key", fetchImpl: async () => response(payload()) });
  await assert.rejects(client.createSearch({ ...query, originIata: "GRUU" }), /originIata/);
  await assert.rejects(client.createSearch({ ...query, outboundDate: "2027-02-30" }), /real calendar date/);
  await assert.rejects(client.createSearch({ ...query, adults: 0 }), /adults/);
  await assert.rejects(client.pollSearch("../bad", query), /sessionToken/);
});

test("does not leak API response bodies or credentials in errors", async () => {
  const client = createSkyscannerFlightsClient({
    apiKey: "private-key",
    fetchImpl: async () => response({ error: "private-key must not leak" }, 401, { "x-request-id": "request-1" }),
  });
  await assert.rejects(client.createSearch(query), (error) => {
    assert.ok(error instanceof SkyscannerApiError);
    assert.equal(error.status, 401);
    assert.equal(error.requestId, "request-1");
    assert.doesNotMatch(error.message, /private-key/);
    return true;
  });
});

test("rejects missing credentials and oversized responses", async () => {
  assert.throws(() => createSkyscannerFlightsClient({ apiKey: "" }), /SKYSCANNER_API_KEY/);
  const client = createSkyscannerFlightsClient({ apiKey: "test-key", fetchImpl: async () => ({
    ok: true, status: 200, headers: { get: () => null }, text: async () => "x".repeat(2_000_001),
  }) });
  await assert.rejects(client.createSearch(query), /oversized response/);
});

test("uses Skyscanner entity IDs for city-level searches", async () => {
  let request;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async (url, options) => { request = { url, options }; return response(payload()); },
  });
  await client.createSearch({
    originEntityId: "27544008",
    destinationEntityId: "95565050",
    outboundDate: "2027-03-10",
    inboundDate: "2027-03-20",
  });
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.query.queryLegs, [
    { originPlaceId: { entityId: "27544008" }, destinationPlaceId: { entityId: "95565050" }, date: { year: 2027, month: 3, day: 10 } },
    { originPlaceId: { entityId: "95565050" }, destinationPlaceId: { entityId: "27544008" }, date: { year: 2027, month: 3, day: 20 } },
  ]);
});

test("rejects missing, ambiguous and malformed Skyscanner place identifiers", async () => {
  const client = createSkyscannerFlightsClient({ apiKey: "test-key", fetchImpl: async () => response(payload()) });
  await assert.rejects(client.createSearch({ outboundDate: "2027-03-10", destinationIata: "LIS" }), /exactly one IATA code or Skyscanner entity ID/);
  await assert.rejects(client.createSearch({ originIata: "GRU", originEntityId: "27544008", destinationIata: "LIS", outboundDate: "2027-03-10" }), /exactly one IATA code or Skyscanner entity ID/);
  await assert.rejects(client.createSearch({ originEntityId: "city-identifier", destinationIata: "LIS", outboundDate: "2027-03-10" }), /only digits/);
});

test("autosuggest returns bounded city and airport IDs using the official endpoint", async () => {
  let request;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    now: () => Date.parse("2027-01-01T10:00:00.000Z"),
    fetchImpl: async (url, options) => {
      request = { url, options };
      return response({ places: [
        { entityId: "27544008", iataCode: "LON", name: "London", cityName: "London", countryName: "United Kingdom", hierarchy: "London|England|United Kingdom", type: "PLACE_TYPE_CITY" },
        { entityId: "95673331", iataCode: "LHR", name: "Heathrow", cityName: "London", countryName: "United Kingdom", hierarchy: "Heathrow|London|England", type: "PLACE_TYPE_AIRPORT" },
        { entityId: "29475437", iataCode: "GB", name: "United Kingdom", type: "PLACE_TYPE_COUNTRY" },
        { entityId: "unsafe/id", name: "Invalid", type: "PLACE_TYPE_AIRPORT" },
      ] });
    },
  });
  const result = await client.suggestPlaces({ searchTerm: "London", market: "BR", locale: "pt-BR", limit: 5 });
  assert.equal(request.url, "https://partners.api.skyscanner.net/apiservices/v3/autosuggest/flights");
  assert.equal(request.options.headers["x-api-key"], "test-key");
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.query.includedEntityTypes, ["PLACE_TYPE_CITY", "PLACE_TYPE_AIRPORT"]);
  assert.equal(body.isDestination, true);
  assert.equal(result.suggestions.length, 2);
  assert.equal(result.suggestions[0].entityId, "27544008");
  assert.equal(result.suggestions[0].iataCode, "LON");
  assert.equal(result.suggestions[1].type, "PLACE_TYPE_AIRPORT");
});

test("autosuggest validates search terms and bounded result limits", async () => {
  const client = createSkyscannerFlightsClient({ apiKey: "test-key", fetchImpl: async () => response({ places: [] }) });
  await assert.rejects(client.suggestPlaces({ searchTerm: "x" }), /at least two characters/);
  await assert.rejects(client.suggestPlaces({ searchTerm: "London", limit: 50 }), /between 1 and 20/);
  await assert.rejects(client.suggestPlaces({ searchTerm: "London", unexpected: true }), /unsupported fields/);
});


test("refreshes only an itinerary from its search and polls with GET", async () => {
  const calls = [];
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    now: () => Date.parse("2027-01-01T10:00:00.000Z"),
    fetchImpl: async (url, options) => {
      calls.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : undefined });
      if (url.endsWith("/search/create")) return response(payload());
      if (url.endsWith("/itineraryrefresh/create/session-token-123")) {
        return response({ refreshSessionToken: "refresh-session-456", status: "RESULT_STATUS_INCOMPLETE" });
      }
      if (url.endsWith("/itineraryrefresh/poll/refresh-session-456")) {
        return response({
          refreshSessionToken: "refresh-session-456",
          status: "RESULT_STATUS_COMPLETE",
          content: { results: { itineraries: {
            itinerary1: { pricingOptions: [
              { price: { amount: "1499.90", unit: "PRICE_UNIT_PER_ADULT", updateStatus: "PRICE_UPDATE_STATUS_UPDATED" }, items: [{ deepLink: "https://www.skyscanner.net/transport/flights/gru/lis/updated/" }] },
              { price: { amount: "1550.00" }, items: [{ deepLink: "http://unsafe.example/booking" }] },
            ] },
          } } },
        });
      }
      throw new Error("Unexpected Skyscanner endpoint.");
    },
  });
  const search = await client.createSearch(query);
  assert.match(search.searchRef, /^[0-9a-f-]{36}$/i);
  const refreshed = await client.refreshItinerary({ searchRef: search.searchRef, itineraryId: "skyscanner-itinerary1" }, { pollIntervalMs: 0 });
  assert.equal(refreshed.status, "complete");
  assert.equal(refreshed.refreshComplete, true);
  assert.equal(refreshed.prices.length, 1);
  assert.equal(refreshed.prices[0].amount, 1499.9);
  assert.equal(refreshed.prices[0].currency, "BRL");
  assert.equal(refreshed.liveAvailabilityVerified, false);
  assert.deepEqual(calls.map((call) => call.method), ["POST", "POST", "GET"]);
  assert.deepEqual(calls[1].body, { itineraryId: "itinerary1" });
});

test("does not refresh an itinerary outside the server-held search session", async () => {
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async () => response(payload()),
  });
  const search = await client.createSearch(query);
  await assert.rejects(
    client.refreshItinerary({ searchRef: search.searchRef, itineraryId: "skyscanner-another-search" }),
    /does not belong to this search session/,
  );
  await assert.rejects(
    client.refreshItinerary({ searchRef: "00000000-0000-4000-8000-000000000000", itineraryId: "skyscanner-itinerary1" }),
    /unknown or expired/,
  );
});


test("ranks flight itineraries by cheapest price, then fewer stops, then duration", async () => {
  const searchPayload = payload();
  searchPayload.content.results.itineraries.flight2 = {
    legIds: ["direct"],
    pricingOptions: [{ price: { amount: "1200.00" }, items: [{ deepLink: "https://www.skyscanner.net/flight/direct" }] }],
  };
  searchPayload.content.results.itineraries.flight3 = {
    legIds: ["stops"],
    pricingOptions: [{ price: { amount: "1200.00" }, items: [{ deepLink: "https://www.skyscanner.net/flight/stops" }] }],
  };
  searchPayload.content.results.itineraries.flight4 = {
    legIds: ["fastest"],
    pricingOptions: [{ price: { amount: "1200.00" }, items: [{ deepLink: "https://www.skyscanner.net/flight/fastest" }] }],
  };
  searchPayload.content.results.itineraries.flight5 = {
    legIds: [],
    pricingOptions: [{ price: { amount: "1200.00" }, items: [{ deepLink: "https://www.skyscanner.net/flight/missing-metrics" }] }],
  };
  searchPayload.content.results.legs.direct = {
    originPlaceId: "p1", destinationPlaceId: "p2",
    departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 },
    arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 },
    durationInMinutes: 650, stopCount: 0, segmentIds: ["direct-segment"], marketingCarrierIds: ["c1"],
  };
  searchPayload.content.results.legs.stops = {
    originPlaceId: "p1", destinationPlaceId: "p2",
    departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 },
    arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 },
    durationInMinutes: 500, stopCount: 1, segmentIds: ["stop-segment"], marketingCarrierIds: ["c1"],
  };
  searchPayload.content.results.legs.fastest = {
    originPlaceId: "p1", destinationPlaceId: "p2",
    departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 },
    arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 },
    durationInMinutes: 600, stopCount: 0, segmentIds: ["fastest-segment"], marketingCarrierIds: ["c1"],
  };
  searchPayload.content.results.segments.direct = {
    originPlaceId: "p1", destinationPlaceId: "p2",
    departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 },
    arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 },
    durationInMinutes: 650, marketingFlightNumber: "TP84", marketingCarrierId: "c1",
  };
  searchPayload.content.results.segments.stops = {
    originPlaceId: "p1", destinationPlaceId: "p2",
    departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 },
    arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 },
    durationInMinutes: 500, marketingFlightNumber: "TP86", marketingCarrierId: "c1",
  };
  searchPayload.content.results.segments.fastest = {
    originPlaceId: "p1", destinationPlaceId: "p2",
    departureDateTime: { year: 2027, month: 3, day: 10, hour: 22, minute: 15, second: 0 },
    arrivalDateTime: { year: 2027, month: 3, day: 11, hour: 10, minute: 5, second: 0 },
    durationInMinutes: 600, marketingFlightNumber: "TP87", marketingCarrierId: "c1",
  };
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async () => response(searchPayload),
  });
  const result = await client.createSearch(query);
  assert.deepEqual(result.snapshot.items.map((item) => item.id), [
    "skyscanner-flight4",
    "skyscanner-flight2",
    "skyscanner-flight3",
    "skyscanner-flight5",
    "skyscanner-itinerary1",
  ]);
});


test("keeps unknown-price itineraries last with a stable ID tie-break", async () => {
  const searchPayload = payload();
  searchPayload.content.results.itineraries = {
    unknownB: { legIds: [], pricingOptions: [{ price: { amount: null }, items: [{ deepLink: "https://www.skyscanner.net/flight/unknown-b" }] }] },
    unknownA: { legIds: [], pricingOptions: [{ price: { amount: null }, items: [{ deepLink: "https://www.skyscanner.net/flight/unknown-a" }] }] },
  };
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async () => response(searchPayload),
  });
  const result = await client.createSearch(query);
  assert.deepEqual(result.snapshot.items.map((item) => item.id), [
    "skyscanner-unknownA",
    "skyscanner-unknownB",
  ]);
  assert.ok(result.snapshot.items.every((item) => item.price.amount === null && item.availability === "unknown"));
});



test("bounds provider HTTP requests with a timeout", async () => {
  let requestSignal;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    timeoutMs: 1_000,
    fetchImpl: async (_url, options) => {
      requestSignal = options.signal;
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      });
    },
  });
  await assert.rejects(client.createSearch(query), (error) => error?.name === "TimeoutError");
  assert.equal(requestSignal.aborted, true);
});

test("combines caller cancellation with the provider request timeout", async () => {
  const controller = new AbortController();
  let requestSignal;
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    timeoutMs: 5_000,
    fetchImpl: async (_url, options) => {
      requestSignal = options.signal;
      return new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      });
    },
  });
  const pending = client.createSearch(query, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error) => error?.name === "AbortError");
  assert.equal(requestSignal.aborted, true);
});

test("rejects invalid timeout settings", () => {
  assert.throws(() => createSkyscannerFlightsClient({ apiKey: "test-key", timeoutMs: 999 }), /timeoutMs/);
  assert.throws(() => createSkyscannerFlightsClient({ apiKey: "test-key", timeoutMs: 120_001 }), /timeoutMs/);
});

test("does not return supplier links with credentials, local hosts or non-HTTPS schemes", async () => {
  const unsafePayload = payload();
  unsafePayload.content.results.itineraries.itinerary1.pricingOptions = [
    { price: { amount: "100.00" }, items: [{ deepLink: "https://user:pass@provider.example/checkout" }] },
    { price: { amount: "110.00" }, items: [{ deepLink: "http://provider.example/checkout" }] },
    { price: { amount: "120.00" }, items: [{ deepLink: "https://localhost/checkout" }] },
    { price: { amount: "130.00" }, items: [{ deepLink: "https://192.168.1.10/checkout" }] },
  ];
  const client = createSkyscannerFlightsClient({
    apiKey: "test-key",
    fetchImpl: async () => response(unsafePayload),
  });
  const result = await client.createSearch(query);
  assert.equal(result.snapshot.items.length, 0);
});

