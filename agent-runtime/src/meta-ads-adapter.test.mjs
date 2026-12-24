import test from "node:test";
import assert from "node:assert/strict";
import { createMetaAdsHandlers, createMetaAdsHandlersFromEnvironment } from "./meta-ads-adapter.mjs";

const config = {
  accessToken: "mock-meta-access-token-123456789",
  apiVersion: "v27.0",
  allowedAccountIds: ["act_123456789"],
};

function response(body, ok = true) {
  return { ok, text: async () => JSON.stringify(body) };
}

test("reads account metadata and campaign insights using fixed GET requests", async () => {
  const requests = [];
  const handlers = createMetaAdsHandlers({
    ...config,
    fetchImpl: async (url, options) => {
      requests.push({ url: new URL(url), options });
      if (requests.length === 1) return response({ currency: "BRL", timezone_name: "America/Sao_Paulo" });
      return response({ data: [{
        campaign_id: "123",
        campaign_name: "VOEGO Pesquisa",
        spend: "100.50",
        impressions: "10000",
        clicks: "200",
        date_start: "2026-12-01",
        date_stop: "2026-12-07",
        actions: [{ action_type: "purchase", value: "3" }, { action_type: "offsite_conversion.fb_pixel_purchase", value: "3" }],
        action_values: [{ action_type: "purchase", value: "900" }],
      }], paging: { next: "https://graph.facebook.com/next", cursors: { after: "meta_cursor_123" } } });
    },
  });
  const result = await handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8,
  });
  assert.equal(requests.length, 2);
  assert.ok(requests.every((item) => item.options.method === "GET"));
  assert.ok(requests.every((item) => item.options.headers.Authorization.startsWith("Bearer ")));
  assert.equal(result.campaigns[0].metrics.spend, 100.5);
  assert.equal(result.campaigns[0].metrics.conversions, 3);
  assert.equal(result.campaigns[0].metrics.conversionValue, 900);
  assert.equal(result.currency, "BRL");
  assert.equal(result.hasMore, true);
  assert.equal(result.nextCursor, "meta_cursor_123");
  assert.equal(requests[1].url.searchParams.get("limit"), "8");
});

test("rejects accounts outside the explicit allowlist and invalid report windows", async () => {
  const handlers = createMetaAdsHandlers({ ...config, fetchImpl: async () => response({}) });
  await assert.rejects(() => handlers.meta_ads_campaign_insights({
    accountId: "act_999999999", dateStart: "2026-12-01", dateEnd: "2026-12-07",
  }), /not allowlisted/);
  await assert.rejects(() => handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-08", dateEnd: "2026-12-01",
  }), /must not be after/);
  await assert.rejects(() => handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-01-01", dateEnd: "2026-12-01",
  }), /limited to 90 days/);
});

test("rejects invalid account IDs, API versions, token and allowlists", () => {
  assert.throws(() => createMetaAdsHandlers({ ...config, apiVersion: "latest" }), /pinned Meta Graph API version/);
  assert.throws(() => createMetaAdsHandlers({ ...config, allowedAccountIds: [] }), /unique Meta ad account IDs/);
  assert.throws(() => createMetaAdsHandlers({ ...config, accessToken: "short" }), /access token/);
});

test("rejects negative and malformed Meta Ads metrics instead of silently treating them as missing", async () => {
  let calls = 0;
  const handlers = createMetaAdsHandlers({
    ...config,
    fetchImpl: async () => {
      calls += 1;
      return calls === 1
        ? response({ currency: "BRL", timezone_name: "UTC" })
        : response({ data: [{
          campaign_id: "123",
          campaign_name: "VOEGO",
          spend: "-10",
          impressions: "1000",
          clicks: "20",
          date_start: "2026-12-01",
          date_stop: "2026-12-07",
        }], paging: {} });
    },
  });
  await assert.rejects(handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07",
  }), /invalid numeric metric/);
});

test("rejects invalid account metadata and provider errors without exposing details", async () => {
  const handlers = createMetaAdsHandlers({ ...config, fetchImpl: async () => response({ error: { message: "private details" } }) });
  await assert.rejects(() => handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07",
  }), /provider details were omitted/);
  const invalid = createMetaAdsHandlers({ ...config, fetchImpl: async () => response({ currency: "brl", timezone_name: "UTC" }) });
  await assert.rejects(() => invalid.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07",
  }), /valid currency and timezone/);
});

test("propagates cancellation to Meta requests and enforces response size", async () => {
  let signal;
  let requestCount = 0;
  const handlers = createMetaAdsHandlers({
    ...config,
    fetchImpl: async (_url, options) => {
      signal = options.signal;
      requestCount += 1;
      return requestCount === 1
        ? response({ currency: "BRL", timezone_name: "UTC" })
        : response({ data: [], paging: {} });
    },
  });
  const controller = new AbortController();
  await handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07",
  }, { signal: controller.signal });
  assert.ok(signal instanceof AbortSignal);
  requestCount = 0;
  const oversized = createMetaAdsHandlers({
    ...config,
    fetchImpl: async (_url, options) => {
      requestCount += 1;
      return requestCount === 1
        ? response({ currency: "BRL", timezone_name: "UTC" })
        : { ok: true, text: async () => " ".repeat(300_000) };
    },
  });
  await assert.rejects(() => oversized.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07",
  }), /size limit/);
});

test("environment factory stays disabled until all server configuration is valid", () => {
  assert.equal(createMetaAdsHandlersFromEnvironment({}), undefined);
  assert.equal(createMetaAdsHandlersFromEnvironment({
    VOEGO_META_ACCESS_TOKEN: config.accessToken,
    VOEGO_META_GRAPH_API_VERSION: config.apiVersion,
    VOEGO_META_AD_ACCOUNT_IDS_JSON: JSON.stringify(config.allowedAccountIds),
  }) !== undefined, true);
  assert.equal(createMetaAdsHandlersFromEnvironment({
    VOEGO_META_ACCESS_TOKEN: config.accessToken,
    VOEGO_META_GRAPH_API_VERSION: config.apiVersion,
    VOEGO_META_AD_ACCOUNT_IDS_JSON: "not-json",
  }), undefined);
});


test("passes the Meta Insights cursor only to the fixed Insights endpoint", async () => {
  const requests = [];
  const handlers = createMetaAdsHandlers({
    ...config,
    fetchImpl: async (url) => {
      requests.push(new URL(url));
      return requests.length === 1
        ? response({ currency: "BRL", timezone_name: "UTC" })
        : response({ data: [], paging: {} });
    },
  });
  const result = await handlers.meta_ads_campaign_insights({
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07",
    limit: 8, afterCursor: "meta_cursor_123",
  });
  assert.equal(requests[1].searchParams.get("after"), "meta_cursor_123");
  assert.equal(result.hasMore, false);
});
