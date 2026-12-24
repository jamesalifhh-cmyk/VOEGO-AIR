import test from "node:test";
import assert from "node:assert/strict";
import { buildRevenueReconciliation } from "./marketing-reconciliation.mjs";

const orders = [
  { orderId: "VOEGO-001", occurredAt: "2026-12-02", currency: "BRL", status: "paid", grossRevenue: 1000, upsellRevenue: 100, downsellRevenue: 0, refunds: 0, variableCosts: 250 },
  { orderId: "VOEGO-002", occurredAt: "2026-12-03", currency: "BRL", status: "partially_refunded", grossRevenue: 500, upsellRevenue: 0, downsellRevenue: 50, refunds: 100, variableCosts: 120 },
  { orderId: "VOEGO-003", occurredAt: "2026-12-04", currency: "BRL", status: "cancelled", grossRevenue: 0, upsellRevenue: 0, downsellRevenue: 0, refunds: 0, variableCosts: 0 },
  { orderId: "VOEGO-004", occurredAt: "2026-12-05", currency: "USD", status: "paid", grossRevenue: 200, upsellRevenue: 0, downsellRevenue: 0, refunds: 0, variableCosts: 40 },
];
const platforms = [
  { provider: "meta_ads", accountId: "act_123456", currency: "BRL", attributionWindow: "7d_click_1d_view", spend: 300, conversions: 3, attributedConversionValue: 1800 },
  { provider: "google_ads", accountId: "1234567890", currency: "BRL", attributionWindow: "30d_click", spend: 250, conversions: 2, attributedConversionValue: 1400 },
  { provider: "google_ads", accountId: "1234567891", currency: "EUR", spend: 80, conversions: null, attributedConversionValue: null },
];

test("reconciles first-party net revenue while keeping platform attribution separate", () => {
  const result = buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders, platformScopes: platforms,
  });
  assert.equal(result.status, "reconciled_directionally");
  assert.equal(result.orderCount, 4);
  assert.equal(result.currencies.length, 2);
  const brl = result.currencies.find((item) => item.currency === "BRL");
  assert.equal(brl.grossSales, 1650);
  assert.equal(brl.refunds, 100);
  assert.equal(brl.netRevenue, 1550);
  assert.equal(brl.contributionBeforeAds, 1180);
  assert.equal(brl.cancelledOrderCount, 1);
  assert.equal(result.platformComparisons[0].firstPartyNetRevenue, 1550);
  assert.equal(result.platformComparisons[0].attributedMinusFirstParty, 250);
  assert.equal(result.platformComparisons[1].attributedMinusFirstParty, -150);
  assert.equal(result.platformComparisons[2].comparisonStatus, "no_first_party_currency_match");
  assert.equal(result.platformAttributionCombined, false);
  assert.equal(result.crossCurrencyTotalsCombined, false);
});

test("keeps currencies and platform accounts separate and does not infer FX", () => {
  const result = buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders, platformScopes: platforms,
  });
  assert.deepEqual(result.currencies.map((item) => item.currency), ["BRL", "USD"]);
  assert.equal(result.currencies.find((item) => item.currency === "USD").netRevenue, 200);
  assert.equal(result.platformComparisons.length, 3);
  assert.equal(result.platformComparisons[0].provider, "meta_ads");
  assert.equal(result.platformComparisons[1].provider, "google_ads");
});

test("rejects duplicate orders, out-of-period orders and cancelled orders with recognized amounts", () => {
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [orders[0], orders[0]], platformScopes: [platforms[0]],
  }), /Duplicate order IDs/);
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [{ ...orders[0], occurredAt: "2026-12-08" }], platformScopes: [platforms[0]],
  }), /inside the reconciliation period/);
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07",
    orders: [{ ...orders[2], grossRevenue: 10 }], platformScopes: [platforms[0]],
  }), /Cancelled orders must have zero/);
});

test("rejects malformed currencies, amounts, providers, identifiers and unknown fields", () => {
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [{ ...orders[0], currency: "brl" }], platformScopes: [platforms[0]],
  }), /currency/);
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [{ ...orders[0], refunds: -1 }], platformScopes: [platforms[0]],
  }), /non-negative amount/);
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: orders, platformScopes: [{ ...platforms[0], provider: "unknown" }],
  }), /Unsupported advertising provider/);
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [{ ...orders[0], secret: "x" }], platformScopes: [platforms[0]],
  }), /unsupported fields/);
});

test("requires bounded non-empty inputs and valid date ranges", () => {
  assert.throws(() => buildRevenueReconciliation({ periodStart: "2026-12-08", periodEnd: "2026-12-01", orders, platformScopes: platforms }), /must not be after/);
  assert.throws(() => buildRevenueReconciliation({ periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [], platformScopes: platforms }), /between 1 and 1000/);
  assert.throws(() => buildRevenueReconciliation({ periodStart: "2026-12-01", periodEnd: "2026-12-07", orders, platformScopes: [] }), /between 1 and 12/);
  assert.throws(() => buildRevenueReconciliation({ periodStart: "2026-12-01", periodEnd: "2026-12-07", orders, platformScopes: [{ ...platforms[0], spend: "300" }] }), /non-negative amount/);
});

test("rejects impossible calendar dates and flags refunds above period gross sales", () => {
  assert.throws(() => buildRevenueReconciliation({
    periodStart: "2026-02-30", periodEnd: "2026-03-07", orders, platformScopes: platforms,
  }), /real calendar date/);
  const result = buildRevenueReconciliation({
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    orders: [{ ...orders[0], grossRevenue: 100, upsellRevenue: 0, downsellRevenue: 0, refunds: 150 }],
    platformScopes: [platforms[0]],
  });
  const brl = result.currencies.find((item) => item.currency === "BRL");
  assert.equal(brl.dataQuality, "review_required");
  assert.equal(result.profitabilityAvailable, false);
  assert.equal(result.contributionAvailable, true);
});
