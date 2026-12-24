import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleAdsHandlers, createGoogleAdsHandlersFromEnvironment } from "./google-ads-adapter.mjs";

const config = {
  clientId: "google-oauth-client-id.apps.googleusercontent.com",
  clientSecret: "google-oauth-client-secret",
  refreshToken: "google-refresh-token-value",
  apiVersion: "v26",
  allowedCustomerIds: ["1234567890"],
  loginCustomerId: "0987654321",
};

function jsonResponse(value, status = 200) {
  return { ok: status >= 200 && status < 300, text: async () => JSON.stringify(value) };
}

function makeFetch({ rows = [], customer = { currencyCode: "BRL", timeZone: "America/Sao_Paulo" } } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url) === "https://oauth2.googleapis.com/token") {
      assert.equal(options.method, "POST");
      const form = new URLSearchParams(options.body);
      assert.equal(form.get("grant_type"), "refresh_token");
      assert.equal(form.get("client_id"), config.clientId);
      assert.equal(form.get("client_secret"), config.clientSecret);
      assert.equal(form.get("refresh_token"), config.refreshToken);
      return jsonResponse({ access_token: "mock-google-access-token-123456789", expires_in: 3600 });
    }
    const body = JSON.parse(options.body);
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, "Bearer mock-google-access-token-123456789");
    assert.equal(options.headers["login-customer-id"], config.loginCustomerId);
    assert.equal("developer-token" in options.headers, false);
    if (body.query.includes("FROM customer")) {
      return jsonResponse({ results: [{ customer }] });
    }
    return jsonResponse({ results: rows });
  };
  return { fetchImpl, calls };
}

test("reads Google Ads campaign performance with OAuth refresh and normalized currency values", async () => {
  const { fetchImpl, calls } = makeFetch({
    rows: [{
      campaign: { id: "77", name: "VOEGO Search", status: "ENABLED" },
      metrics: {
        impressions: "1200", clicks: "84", costMicros: "1234567",
        conversions: "4.5", conversionsValue: "900.25",
      },
    }],
  });
  const handlers = createGoogleAdsHandlers({ ...config, fetchImpl });
  const result = await handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8,
  });
  assert.equal(calls.length, 3);
  assert.equal(result.provider, "google_ads");
  assert.equal(result.currency, "BRL");
  assert.equal(result.accountTimezone, "America/Sao_Paulo");
  assert.equal(result.paginationComplete, true);
  assert.equal(result.campaigns.length, 1);
  assert.equal(result.campaigns[0].campaignId, "77");
  assert.equal(result.campaigns[0].metrics.spend, 1.234567);
  assert.equal(result.campaigns[0].metrics.impressions, 1200);
  assert.equal(result.campaigns[0].metrics.clicks, 84);
  assert.equal(result.campaigns[0].metrics.conversions, 4.5);
  assert.equal(result.campaigns[0].metrics.conversionValue, 900.25);
  assert.match(JSON.parse(calls[2].options.body).query, /segments\.date BETWEEN '2026-12-01' AND '2026-12-07'/);
  assert.match(JSON.parse(calls[2].options.body).query, /LIMIT 9$/);
});

test("enforces customer allowlist and validates bounded reporting windows before OAuth", async () => {
  let calls = 0;
  const handlers = createGoogleAdsHandlers({ ...config, fetchImpl: async () => { calls += 1; return jsonResponse({}); } });
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1111111111", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8,
  }), /not allowlisted/);
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-01' OR 1=1", limit: 8,
  }), /real calendar date/);
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8, afterCampaignId: "1 OR 1=1",
  }), /numeric Google Ads campaign ID cursor/);
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-01-01", dateEnd: "2026-04-10", limit: 8,
  }), /90 days/);
  assert.equal(calls, 0);
});

test("bounds campaign count and marks capped results incomplete", async () => {
  const { fetchImpl } = makeFetch({
    rows: [
      { campaign: { id: "1", name: "Campaign 1" }, metrics: { impressions: "10", clicks: "1", costMicros: "0" } },
      { campaign: { id: "2", name: "Campaign 2" }, metrics: { impressions: "20", clicks: "2", costMicros: "0" } },
    ],
  });
  const handlers = createGoogleAdsHandlers({ ...config, fetchImpl });
  const result = await handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-02", limit: 1,
  });
  assert.equal(result.returned, 1);
  assert.equal(result.hasMore, true);
  assert.equal(result.nextAfterCampaignId, "1");
  assert.equal(result.paginationComplete, false);
  assert.equal(result.campaigns[0].paginationComplete, false);
});

test("rejects invalid account metadata and provider errors without exposing details", async () => {
  const badMetadata = makeFetch({ customer: { currencyCode: "BRL", timeZone: "" } });
  const handlerA = createGoogleAdsHandlers({ ...config, fetchImpl: badMetadata.fetchImpl });
  await assert.rejects(handlerA.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-02", limit: 8,
  }), /valid currency and timezone/);

  const failed = createGoogleAdsHandlers({
    ...config,
    fetchImpl: async (url) => String(url) === "https://oauth2.googleapis.com/token"
      ? jsonResponse({ access_token: "mock-google-access-token-123456789", expires_in: 3600 })
      : jsonResponse({ error: { message: "private customer data" } }),
  });
  await assert.rejects(failed.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-02", limit: 8,
  }), /Google Ads query failed/);
});

test("rejects negative and malformed Google Ads metrics instead of silently treating them as missing", async () => {
  const { fetchImpl } = makeFetch({
    rows: [{
      campaign: { id: "77", name: "VOEGO Search" },
      metrics: { impressions: "100", clicks: "-1", costMicros: "1000000" },
    }],
  });
  const handlers = createGoogleAdsHandlers({ ...config, fetchImpl });
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8,
  }), /invalid numeric metric/);
});

test("rejects malformed rows, missing OAuth configuration and invalid constructor settings", async () => {
  const { fetchImpl } = makeFetch({ rows: [{ campaign: { id: "", name: "Campaign" }, metrics: {} }] });
  const handlers = createGoogleAdsHandlers({ ...config, fetchImpl });
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-02", limit: 8,
  }), /invalid campaign row/);
  assert.equal(createGoogleAdsHandlersFromEnvironment({}), undefined);
  assert.throws(() => createGoogleAdsHandlers({ ...config, allowedCustomerIds: ["123"] }), /ten-digit/);
  assert.throws(() => createGoogleAdsHandlers({ ...config, apiVersion: "v26.3" }), /major version/);
  assert.throws(() => createGoogleAdsHandlers({ ...config, timeoutMs: 31_000 }), /between 100 and 30000/);
});

test("propagates caller cancellation to OAuth and Google Ads requests", async () => {
  const controller = new AbortController();
  let signal;
  const handlers = createGoogleAdsHandlers({
    ...config,
    fetchImpl: async (_url, options) => {
      signal = options.signal;
      controller.abort(new Error("Google Ads cancelled."));
      throw options.signal.reason;
    },
  });
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-02", limit: 8,
  }, { signal: controller.signal }), /Google Ads cancelled/);
  assert.equal(signal.aborted, true);
});

test("rejects unsuccessful OAuth responses without exposing provider details", async () => {
  const handlers = createGoogleAdsHandlers({
    ...config,
    fetchImpl: async () => ({ ok: false, text: async () => JSON.stringify({ error: "private token failure" }) }),
  });
  await assert.rejects(handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-02", limit: 8,
  }), /Google OAuth returned an unsuccessful response/);
});


test("uses a numeric keyset cursor to fetch the next bounded campaign page", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url) === "https://oauth2.googleapis.com/token") {
      return jsonResponse({ access_token: "mock-google-access-token-123456789", expires_in: 3600 });
    }
    const query = JSON.parse(options.body).query;
    if (query.includes("FROM customer")) return jsonResponse({ results: [{ customer: { currencyCode: "BRL", timeZone: "America/Sao_Paulo" } }] });
    assert.match(query, /campaign\.id > 123/);
    return jsonResponse({ results: [{ campaign: { id: "124", name: "Campaign 124" }, metrics: { impressions: "20", clicks: "2", costMicros: "1000000" } }] });
  };
  const handlers = createGoogleAdsHandlers({ ...config, fetchImpl });
  const result = await handlers.google_ads_campaign_insights({
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-07",
    limit: 8, afterCampaignId: "123",
  });
  assert.equal(result.campaigns[0].campaignId, "124");
  assert.equal(result.hasMore, false);
  assert.equal(calls.length, 3);
});
