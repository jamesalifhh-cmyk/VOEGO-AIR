import test from "node:test";
import assert from "node:assert/strict";
import { createTravelSearchRequest, travelSearchTypes } from "./travel-search.mjs";

test("supports only the four bounded travel search categories", () => {
  assert.deepEqual(travelSearchTypes, ["flights", "stays", "experiences", "cars"]);
});

test("prepares a flight search without claiming availability or creating a booking", () => {
  const result = createTravelSearchRequest({
    type: "flights", origin: "São Paulo (GRU)", destination: "Lisboa", departureDate: "2027-03-10",
    returnDate: "2027-03-22", adults: 2,
  });
  assert.equal(result.status, "search_link_prepared");
  assert.equal(new URL(result.searchUrl).hostname, "www.google.com");
  assert.equal(new URL(result.searchUrl).pathname, "/travel/flights");
  assert.ok(result.query.includes("São Paulo (GRU) to Lisboa"));
  assert.equal(result.liveAvailabilityVerified, false);
  assert.equal(result.pricesVerified, false);
  assert.equal(result.bookingCreated, false);
  assert.equal(result.paymentTaken, false);
});

test("prepares accommodation and vehicle searches with validated date ranges", () => {
  const stay = createTravelSearchRequest({
    type: "stays", destination: "Rio de Janeiro", checkIn: "2027-04-01", checkOut: "2027-04-05", adults: 2, rooms: 1,
  });
  const car = createTravelSearchRequest({
    type: "cars", destination: "Rio de Janeiro", checkIn: "2027-04-01", checkOut: "2027-04-05",
  });
  assert.equal(new URL(stay.searchUrl).pathname, "/travel/hotels");
  assert.equal(new URL(car.searchUrl).pathname, "/search");
  assert.ok(stay.query.includes("1 room"));
  assert.ok(car.query.includes("pick-up 2027-04-01"));
});

test("prepares experience search without requiring travel dates", () => {
  const result = createTravelSearchRequest({ type: "experiences", destination: "Foz do Iguaçu" });
  assert.ok(result.query.includes("Things to do"));
  assert.equal(new URL(result.searchUrl).pathname, "/search");
});

test("rejects invalid types, unknown fields and missing route endpoints", () => {
  assert.throws(() => createTravelSearchRequest({ type: "cruise", destination: "Lisboa" }), /type must be/);
  assert.throws(() => createTravelSearchRequest({ type: "flights", destination: "Lisboa", departureDate: "2027-01-01" }), /origin/);
  assert.throws(() => createTravelSearchRequest({ type: "experiences", destination: "Paris", apiKey: "secret" }), /unsupported fields/);
});

test("rejects impossible dates, reversed ranges and invalid passenger counts", () => {
  assert.throws(() => createTravelSearchRequest({
    type: "flights", origin: "GRU", destination: "LIS", departureDate: "2027-02-29",
  }), /real calendar date/);
  assert.throws(() => createTravelSearchRequest({
    type: "flights", origin: "GRU", destination: "LIS", departureDate: "2027-03-10", returnDate: "2027-03-09",
  }), /before departureDate/);
  assert.throws(() => createTravelSearchRequest({
    type: "stays", destination: "Paris", checkIn: "2027-05-10", checkOut: "2027-05-09",
  }), /must be after/);
  assert.throws(() => createTravelSearchRequest({ type: "experiences", destination: "Paris", adults: 0 }), /between 1 and 9/);
});

test("encodes query parameters and rejects control characters", () => {
  const result = createTravelSearchRequest({
    type: "flights", origin: "São Paulo", destination: "Nova York & arredores", departureDate: "2027-06-01",
  });
  assert.ok(result.searchUrl.includes("%C3%A3o"));
  assert.throws(() => createTravelSearchRequest({ type: "experiences", destination: "Paris\nhttps://evil.example" }), /non-empty string/);
});
