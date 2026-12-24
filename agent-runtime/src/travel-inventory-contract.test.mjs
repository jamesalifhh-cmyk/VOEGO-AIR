import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTravelInventorySnapshot } from "./travel-inventory-contract.mjs";
const now = Date.parse("2027-01-10T12:00:00.000Z");
const item = { id: "hotel-1", title: "Hotel", price: { amount: 850, currency: "BRL" }, availability: "available", deepLink: "https://supplier.example.test/hotel/1" };
const base = { searchType: "stays", currency: "BRL", source: { kind: "supplier_api", providerId: "sample_supplier", providerName: "Supplier", retrievedAt: "2027-01-10T11:55:00.000Z", sourceUrl: "https://supplier.example.test/search" }, items: [item] };
test("normalizes provider data and preserves safety flags", () => {
 const r = normalizeTravelInventorySnapshot(base, { now });
 assert.equal(r.status, "inventory_normalized"); assert.equal(r.freshness, "fresh"); assert.equal(r.providerReported, true);
 assert.equal(r.items[0].price.amount, 850); assert.equal(r.liveAvailabilityVerified, false); assert.equal(r.pricesVerified, false);
 assert.equal(r.bookingCreated, false); assert.equal(r.paymentTaken, false); assert.equal(r.requiresRevalidationBeforeCheckout, true);
});
test("marks stale snapshots", () => assert.equal(normalizeTravelInventorySnapshot(base, { now, staleAfterMs: 60000 }).freshness, "stale"));
test("preserves unknown prices without fabricating values", () => {
 const r = normalizeTravelInventorySnapshot({ ...base, items: [{ ...item, price: { amount: null, currency: "BRL" }, availability: "unknown" }] }, { now });
 assert.equal(r.items[0].price.amount, null); assert.equal(r.items[0].availability, "unknown");
});
test("rejects currency mismatch, negative prices and unknown fields", () => {
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, items: [{ ...item, price: { amount: 2, currency: "USD" } }] }, { now }), /match snapshot currency/);
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, items: [{ ...item, price: { amount: -1, currency: "BRL" } }] }, { now }), /non-negative/);
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, surprise: true }, { now }), /unsupported fields/);
});
test("rejects duplicate IDs, unsafe URLs and missing supplier provenance", () => {
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, items: [item, item] }, { now }), /unique/);
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, items: [{ ...item, deepLink: "http://supplier.example.test" }] }, { now }), /HTTPS/);
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, source: { ...base.source, sourceUrl: undefined } }, { now }), /requires sourceUrl/);
});
test("rejects availability without a quoted price", () => assert.throws(() => normalizeTravelInventorySnapshot({ ...base, items: [{ ...item, price: { amount: null, currency: "BRL" } }] }, { now }), /without a quoted price/));
test("manual imports are not represented as supplier API reports", () => {
 const source = { kind: "manual_import", providerId: "manual_upload", providerName: "Manual", retrievedAt: "2027-01-10T11:59:00.000Z" };
 assert.equal(normalizeTravelInventorySnapshot({ ...base, source }, { now }).providerReported, false);
});

test("normalizes bounded flight details while preserving airport-local wall-clock times", () => {
 const flight = {
  ...item,
  id: "flight-1",
  flightDetails: { legs: [{
   origin: "GRU", destination: "LIS",
   departureLocal: "2027-03-10T22:15:00",
   arrivalLocal: "2027-03-11T10:05:00",
   durationMinutes: 710, stopCount: 0,
   carriers: ["TAP Air Portugal"],
   segments: [{
    flightNumber: "TP84", carrier: "TAP Air Portugal",
    origin: "GRU", destination: "LIS",
    departureLocal: "2027-03-10T22:15:00",
    arrivalLocal: "2027-03-11T10:05:00",
    durationMinutes: 710,
   }],
  }] },
 };
 const result = normalizeTravelInventorySnapshot({ ...base, searchType: "flights", items: [flight] }, { now });
 assert.equal(result.items[0].flightDetails.legs[0].origin, "GRU");
 assert.equal(result.items[0].flightDetails.legs[0].segments[0].flightNumber, "TP84");
 assert.equal(result.items[0].flightDetails.legs[0].departureLocal, "2027-03-10T22:15:00");
});

test("rejects malformed flight detail times, segment limits and details on non-flight inventory", () => {
 const details = { legs: [{
  origin: "GRU", destination: "LIS",
  departureLocal: "2027-03-10T22:15:00Z", arrivalLocal: null,
  durationMinutes: 710, stopCount: 0, carriers: [], segments: [],
 }] };
 const flight = { ...item, id: "flight-2", flightDetails: details };
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, searchType: "flights", items: [flight] }, { now }), /without a timezone suffix/);
 assert.throws(() => normalizeTravelInventorySnapshot({ ...base, items: [{ ...item, flightDetails: { legs: [] } }] }, { now }), /only valid for flights/);
});
