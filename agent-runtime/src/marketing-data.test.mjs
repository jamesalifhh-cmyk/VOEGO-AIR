import test from "node:test";
import assert from "node:assert/strict";
import { aggregateCampaignSnapshots, aggregateCampaignSnapshotsByScope, buildMarketingPerformanceReport, buildMarketingPerformanceReportFromReports, calculateSnapshotPerformance, evaluateCampaignOptimization, normalizeCampaignSnapshot } from "./marketing-data.mjs";

const snapshot = (overrides = {}) => ({
  provider: "meta_ads",
  accountId: "act_123",
  campaignId: "campaign_1",
  campaignName: "VOEGO - Pesquisa",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-07",
  accountTimezone: "America/Sao_Paulo",
  currency: "BRL",
  retrievedAt: "2026-12-08T12:00:00Z",
  attributionWindow: "7d_click_1d_view",
  sourceApiVersion: "v27.0",
  paginationComplete: true,
  metrics: { spend: 100, impressions: 10000, clicks: 200, conversions: 5, conversionValue: 700 },
  ...overrides,
});

test("normalizes snapshots while preserving provenance and missing metrics", () => {
  const result = normalizeCampaignSnapshot(snapshot());
  assert.equal(result.provider, "meta_ads");
  assert.equal(result.currency, "BRL");
  assert.equal(result.accountTimezone, "America/Sao_Paulo");
  assert.equal(result.metrics.spend, 100);
  assert.equal(result.metrics.grossRevenue, null);
  assert.equal(result.paginationComplete, true);
});

test("rejects unsupported providers, unknown fields and malformed identifiers", () => {
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ provider: "other" })), /Unsupported advertising/);
  assert.throws(() => normalizeCampaignSnapshot({ ...snapshot(), secret: "not-allowed" }), /Unsupported campaign snapshot field/);
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ campaignId: "../campaign" })), /unsupported characters/);
});

test("rejects invalid date ranges, timezone, currency and metric values", () => {
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ periodStart: "2026-12-08", periodEnd: "2026-12-01" })), /must not be after/);
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ periodStart: "2026-02-30" })), /real calendar date/);
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ retrievedAt: "2026-02-30T12:00:00Z" })), /real calendar date/);
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ accountTimezone: "Mars/Olympus" })), /valid IANA timezone/);
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ currency: "brl" })), /three-letter uppercase/);
  assert.throws(() => normalizeCampaignSnapshot(snapshot({ metrics: { spend: -1 } })), /non-negative/);
});

test("aggregates only snapshots with matching provider, account, period, timezone, currency and attribution", () => {
  const first = snapshot();
  const second = snapshot({ campaignId: "campaign_2", campaignName: "VOEGO - Remarketing", metrics: { spend: 50, impressions: 5000, clicks: 100, conversions: 2, conversionValue: 300 } });
  const result = aggregateCampaignSnapshots([first, second]);
  assert.equal(result.campaignCount, 2);
  assert.equal(result.metrics.spend, 150);
  assert.equal(result.metrics.impressions, 15000);
  assert.equal(result.metrics.conversions, 7);
  assert.equal(result.metrics.conversionValue, 1000);
});

test("does not aggregate across currencies or attribution windows", () => {
  assert.throws(() => aggregateCampaignSnapshots([snapshot(), snapshot({ campaignId: "campaign_2", currency: "USD" })]), /share provider/);
  assert.throws(() => aggregateCampaignSnapshots([snapshot(), snapshot({ campaignId: "campaign_2", attributionWindow: "1d_click" })]), /share provider/);
});

test("propagates incomplete metric and pagination states instead of treating them as zero", () => {
  const first = snapshot();
  const second = snapshot({ campaignId: "campaign_2", metrics: { spend: 20, impressions: null, clicks: 2 } , paginationComplete: false });
  const result = aggregateCampaignSnapshots([first, second]);
  assert.equal(result.metrics.impressions, null);
  assert.equal(result.paginationComplete, false);
});

test("bounds aggregation batch size and rejects empty input", () => {
  assert.throws(() => aggregateCampaignSnapshots([]), /between 1 and 500/);
  assert.throws(() => aggregateCampaignSnapshots(Array.from({ length: 501 }, () => snapshot())), /between 1 and 500/);
});

test("rejects duplicate campaign IDs to prevent double counting", () => {
  assert.throws(() => aggregateCampaignSnapshots([snapshot(), snapshot()]), /Duplicate campaign identifiers/);
});


test("aggregates Meta and Google snapshots into separate source and currency scopes", () => {
  const meta = snapshot();
  const google = snapshot({
    provider: "google_ads",
    accountId: "1234567890",
    campaignId: "google_1",
    campaignName: "VOEGO Google Search",
    sourceApiVersion: "v26",
  });
  const usd = snapshot({
    provider: "google_ads",
    accountId: "9876543210",
    campaignId: "google_2",
    currency: "USD",
    sourceApiVersion: "v26",
  });
  const groups = aggregateCampaignSnapshotsByScope([meta, google, usd]);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map((group) => group.provider), ["meta_ads", "google_ads", "google_ads"]);
  assert.deepEqual(groups.map((group) => group.currency), ["BRL", "BRL", "USD"]);
  assert.equal(groups[0].metrics.spend, 100);
  assert.equal(groups[1].metrics.spend, 100);
});

test("aggregates same-source pages but never combines attribution or API-version scopes", () => {
  const first = snapshot();
  const second = snapshot({ campaignId: "campaign_2", paginationComplete: false });
  const otherAttribution = snapshot({ campaignId: "campaign_3", attributionWindow: "1d_click" });
  const otherVersion = snapshot({ campaignId: "campaign_4", sourceApiVersion: "v28.0" });
  const groups = aggregateCampaignSnapshotsByScope([first, second, otherAttribution, otherVersion]);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].campaignCount, 2);
  assert.equal(groups[0].paginationComplete, false);
  assert.equal(groups[1].attributionWindow, "1d_click");
  assert.equal(groups[2].campaignCount, 1);
});

test("scope aggregation rejects invalid or duplicate snapshots and remains bounded", () => {
  assert.throws(() => aggregateCampaignSnapshotsByScope([]), /between 1 and 500/);
  assert.throws(() => aggregateCampaignSnapshotsByScope([snapshot(), snapshot()]), /Duplicate campaign identifiers/);
  assert.throws(() => aggregateCampaignSnapshotsByScope(Array.from({ length: 501 }, () => snapshot())), /between 1 and 500/);
});


test("calculates null-safe CTR CPC CPM CPA and attributed ROAS from normalized snapshots", () => {
  const result = calculateSnapshotPerformance(snapshot());
  assert.equal(result.calculated.ctrPercent, 2);
  assert.equal(result.calculated.cpc, 0.5);
  assert.equal(result.calculated.cpm, 10);
  assert.equal(result.calculated.cpa, 20);
  assert.equal(result.calculated.roas, 7);
  assert.equal(result.revenueBasis, "platform_attributed_conversion_value");
  assert.equal(result.profitabilityAvailable, false);
  assert.equal(result.currency, "BRL");
});

test("keeps missing and zero-denominator campaign metrics null", () => {
  const result = calculateSnapshotPerformance(snapshot({
    metrics: { spend: 0, impressions: null, clicks: 0, conversions: null, conversionValue: null },
  }));
  assert.equal(result.calculated.ctrPercent, null);
  assert.equal(result.calculated.cpc, null);
  assert.equal(result.calculated.cpm, null);
  assert.equal(result.calculated.cpa, null);
  assert.equal(result.calculated.roas, null);
  assert.equal(result.dataQuality, "partial");
  assert.deepEqual(result.missingMetrics, ["impressions", "conversions", "conversionValue"]);
});

test("rejects malformed performance snapshot metrics", () => {
  assert.throws(() => calculateSnapshotPerformance({ paginationComplete: true, metrics: { spend: -1 } }), /finite non-negative/);
  assert.throws(() => calculateSnapshotPerformance({ metrics: { spend: 10 } }), /paginationComplete must be a boolean/);
  assert.throws(() => calculateSnapshotPerformance(null), /normalized campaign snapshot/);
});


test("builds a cross-platform report without combining unrelated currencies or providers", () => {
  const meta = snapshot();
  const google = snapshot({
    provider: "google_ads", accountId: "1234567890", campaignId: "google_1",
    campaignName: "VOEGO Google Search", sourceApiVersion: "v26",
  });
  const usd = snapshot({
    provider: "google_ads", accountId: "9876543210", campaignId: "google_2",
    currency: "USD", sourceApiVersion: "v26",
  });
  const report = buildMarketingPerformanceReport([meta, google, usd]);
  assert.equal(report.status, "complete");
  assert.equal(report.campaignScopes, 3);
  assert.equal(report.campaignCount, 3);
  assert.equal(report.crossScopeTotalsCombined, false);
  assert.equal(report.scopes.length, 3);
  assert.deepEqual(report.scopes.map((scope) => scope.currency), ["BRL", "BRL", "USD"]);
  assert.ok(report.scopes.every((scope) => scope.profitabilityAvailable === false));
});

test("marks a performance report partial when a source metric or pagination is incomplete", () => {
  const report = buildMarketingPerformanceReport([
    snapshot({ paginationComplete: false, metrics: { spend: 100, impressions: null, clicks: 10, conversions: 2, conversionValue: 200 } }),
  ]);
  assert.equal(report.status, "partial_data");
  assert.equal(report.scopes[0].dataQuality, "partial");
  assert.equal(report.scopes[0].paginationComplete, false);
  assert.equal(report.scopes[0].calculated.ctrPercent, null);
});


test("marks a campaign as a scale candidate only when explicit CPA, ROAS and sample thresholds pass", () => {
  const result = evaluateCampaignOptimization(snapshot(), {
    minimumConversions: 5,
    minimumPeriodDays: 7,
    targetCpa: 25,
    targetRoas: 6,
  });
  assert.equal(result.status, "scale_candidate");
  assert.equal(result.observed.cpa, 20);
  assert.equal(result.observed.roas, 7);
  assert.equal(result.actionsExecuted, false);
  assert.equal(result.budgetChangeAuthorized, false);
});

test("routes spend beyond an explicit no-conversion threshold to human pause review", () => {
  const result = evaluateCampaignOptimization(snapshot({
    metrics: { spend: 300, impressions: 10000, clicks: 100, conversions: 0, conversionValue: 0 },
  }), {
    minimumConversions: 3,
    minimumPeriodDays: 7,
    maxSpendWithoutConversions: 200,
  });
  assert.equal(result.status, "pause_review");
  assert.match(result.recommendation, /nenhuma pausa foi executada/);
});

test("refuses optimization decisions when data, pagination or minimum window is incomplete", () => {
  const partial = evaluateCampaignOptimization(snapshot({
    paginationComplete: false,
    metrics: { spend: 100, impressions: null, clicks: 20, conversions: 5, conversionValue: 700 },
  }), {
    minimumConversions: 5, minimumPeriodDays: 7, targetCpa: 25, targetRoas: 6,
  });
  assert.equal(partial.status, "insufficient_data");
  const shortWindow = evaluateCampaignOptimization(snapshot({
    periodStart: "2026-12-07", periodEnd: "2026-12-07",
  }), {
    minimumConversions: 5, minimumPeriodDays: 7, targetCpa: 25, targetRoas: 6,
  });
  assert.equal(shortWindow.status, "insufficient_data");
});

test("holds campaigns that miss configured targets and requires both targets for scale", () => {
  const hold = evaluateCampaignOptimization(snapshot(), {
    minimumConversions: 5, minimumPeriodDays: 7, targetCpa: 10, targetRoas: 8,
  });
  assert.equal(hold.status, "hold");
  const review = evaluateCampaignOptimization(snapshot(), {
    minimumConversions: 5, minimumPeriodDays: 7, targetCpa: 25,
  });
  assert.equal(review.status, "review_required");
});

test("rejects optimization policies with missing, unsafe or incomplete thresholds", () => {
  assert.throws(() => evaluateCampaignOptimization(snapshot(), {}), /minimumConversions/);
  assert.throws(() => evaluateCampaignOptimization(snapshot(), {
    minimumConversions: 5, minimumPeriodDays: 7,
  }), /At least one explicit/);
  assert.throws(() => evaluateCampaignOptimization(snapshot(), {
    minimumConversions: 5, minimumPeriodDays: 7, targetCpa: -1,
  }), /non-negative/);
  assert.throws(() => evaluateCampaignOptimization(snapshot(), {
    minimumConversions: 5, minimumPeriodDays: 7, targetRoas: 4, surprise: true,
  }), /unsupported fields/);
});


test("builds a bounded Meta and Google performance report without mixing incompatible scopes", () => {
  const meta = {
    provider: "meta_ads",
    accountId: "act_123",
    currency: "BRL",
    accountTimezone: "America/Sao_Paulo",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    retrievedAt: "2026-12-23T10:00:00.000Z",
    sourceApiVersion: "v27.0",
    paginationComplete: true,
    campaigns: [{
      campaignId: "meta_1",
      campaignName: "VOEGO Meta",
      metrics: { spend: 100, impressions: 10000, clicks: 200, conversions: 5, conversionValue: 700 },
    }],
  };
  const google = {
    ...meta,
    provider: "google_ads",
    accountId: "1234567890",
    sourceApiVersion: "v26",
    campaigns: [{
      campaignId: "google_1",
      campaignName: "VOEGO Google",
      metrics: { spend: 200, impressions: 20000, clicks: 300, conversions: 10, conversionValue: 1000 },
    }],
  };
  const report = buildMarketingPerformanceReportFromReports([meta, google]);
  assert.equal(report.status, "complete");
  assert.equal(report.campaignScopes, 2);
  assert.equal(report.campaignCount, 2);
  assert.equal(report.crossScopeTotalsCombined, false);
  assert.deepEqual(report.scopes.map((scope) => scope.provider), ["meta_ads", "google_ads"]);
  assert.deepEqual(report.scopes.map((scope) => scope.calculated.roas), [7, 5]);
  assert.equal(report.scopes[0].currency, "BRL");
  assert.equal(report.scopes[0].profitabilityAvailable, false);
});

test("marks cross-platform reports partial when any source page or metric is incomplete", () => {
  const report = buildMarketingPerformanceReportFromReports([{
    provider: "google_ads",
    accountId: "1234567890",
    currency: "BRL",
    accountTimezone: "America/Sao_Paulo",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    retrievedAt: "2026-12-23T10:00:00.000Z",
    sourceApiVersion: "v26",
    paginationComplete: false,
    campaigns: [{
      campaignId: "google_1",
      campaignName: "VOEGO Google",
      metrics: { spend: 100, impressions: 1000, clicks: 20, conversions: null, conversionValue: 500 },
    }],
  }]);
  assert.equal(report.status, "partial_data");
  assert.equal(report.scopes[0].dataQuality, "partial");
  assert.equal(report.scopes[0].calculated.cpa, null);
  assert.deepEqual(report.scopes[0].missingMetrics, ["conversions"]);
});

test("accepts connector-native null attribution and cursors while preserving incomplete pagination", () => {
  const result = buildMarketingPerformanceReportFromReports([{
    provider: "meta_ads",
    accountId: "act_123",
    currency: "BRL",
    accountTimezone: "America/Sao_Paulo",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    retrievedAt: "2026-12-23T10:00:00.000Z",
    attributionWindow: null,
    sourceApiVersion: "v27.0",
    paginationComplete: true,
    hasMore: true,
    nextCursor: "opaque-cursor",
    campaigns: [{
      campaignId: "meta_1",
      campaignName: "VOEGO Meta",
      paginationComplete: false,
      metrics: { spend: 100, impressions: 1000, clicks: 20, conversions: 2, conversionValue: 300 },
    }],
  }]);
  assert.equal(result.status, "partial_data");
  assert.equal(result.scopes[0].paginationComplete, false);
  assert.equal(result.scopes[0].attributionWindow, null);
});

test("rejects malformed report scopes, duplicate campaigns and oversized report batches", () => {
  const report = {
    provider: "meta_ads",
    accountId: "act_123",
    currency: "BRL",
    accountTimezone: "America/Sao_Paulo",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    retrievedAt: "2026-12-23T10:00:00.000Z",
    paginationComplete: true,
    campaigns: [{ campaignId: "same", campaignName: "One", metrics: { spend: 1 } }],
  };
  assert.throws(() => buildMarketingPerformanceReportFromReports([]), /between 1 and 4/);
  assert.throws(() => buildMarketingPerformanceReportFromReports([{ ...report, unexpected: true }]), /unsupported fields/);
  assert.throws(() => buildMarketingPerformanceReportFromReports([{ ...report, campaigns: [report.campaigns[0], report.campaigns[0]] }]), /Duplicate campaign identifiers/);
  assert.throws(() => buildMarketingPerformanceReportFromReports([{ ...report, campaigns: [] }]), /between 1 and 40/);
  assert.throws(() => buildMarketingPerformanceReportFromReports([report, ...Array.from({ length: 4 }, () => report)]), /between 1 and 4/);
});


test("rejects direct aggregation across different source API versions", () => {
  assert.throws(() => aggregateCampaignSnapshots([
    snapshot(),
    snapshot({ campaignId: "campaign_2", sourceApiVersion: "v28.0" }),
  ]), /API version/);
});
