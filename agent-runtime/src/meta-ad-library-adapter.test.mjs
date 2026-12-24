import test from "node:test";
import assert from "node:assert/strict";
import { createMetaAdLibraryHandlers, createMetaAdLibraryHandlersFromEnvironment } from "./meta-ad-library-adapter.mjs";

const config = {
  accessToken: "mock-ad-library-token-123456789",
  apiVersion: "v27.0",
  allowedCountries: ["BR"],
};

function response(body) {
  return { ok: true, text: async () => JSON.stringify(body) };
}

test("searches the official archive with bounded fields and a dedicated token", async () => {
  let request;
  const handlers = createMetaAdLibraryHandlers({
    ...config,
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return response({ data: [{
        id: "ad_1",
        page_name: "Travel Example",
        ad_creative_bodies: ["Viaje com planejamento"],
        ad_creative_link_titles: ["Planeje sua viagem"],
        ad_snapshot_url: "https://www.facebook.com/ads/library/?id=ad_1",
        publisher_platforms: ["facebook", "instagram"],
      }], paging: { next: "https://graph.facebook.com/next", cursors: { after: "cursor_next_123" } } });
    },
  });
  const result = await handlers.meta_ad_library_search({
    searchTerms: "viagem internacional", country: "BR", adType: "ALL", mediaType: "VIDEO", limit: 4,
  });
  assert.equal(request.options.method, "GET");
  assert.ok(request.options.headers.Authorization.startsWith("Bearer "));
  assert.equal(request.url.pathname, "/v27.0/ads_archive");
  assert.equal(request.url.searchParams.get("ad_active_status"), "ALL");
  assert.equal(request.url.searchParams.get("search_terms"), "viagem internacional");
  assert.equal(request.url.searchParams.get("limit"), "4");
  assert.equal(result.ads[0].pageName, "Travel Example");
  assert.equal(result.nextCursor, "cursor_next_123");
  assert.equal(result.evidenceNote.includes("não comprovam gasto"), true);
});

test("enforces country allowlists, query limits and bounded enums", async () => {
  const handlers = createMetaAdLibraryHandlers({ ...config, fetchImpl: async () => response({ data: [] }) });
  await assert.rejects(() => handlers.meta_ad_library_search({ searchTerms: "tourism", country: "US" }), /not allowlisted/);
  await assert.rejects(() => handlers.meta_ad_library_search({ searchTerms: "x".repeat(101), country: "BR" }), /1–100 characters/);
  await assert.rejects(() => handlers.meta_ad_library_search({ searchTerms: "tourism", country: "BR", mediaType: "UNKNOWN" }), /Unsupported Ad Library mediaType/);
  await assert.rejects(() => handlers.meta_ad_library_search({ searchTerms: "tourism", country: "BR", limit: 5 }), /between 1 and 4/);
  await assert.rejects(() => handlers.meta_ad_library_search({ searchTerms: "tourism", country: "BR", afterCursor: "x&limit=500" }), /valid bounded Meta pagination cursor/);
});

test("rejects invalid configuration and does not activate without all settings", () => {
  assert.throws(() => createMetaAdLibraryHandlers({ ...config, allowedCountries: [] }), /ISO country codes/);
  assert.equal(createMetaAdLibraryHandlersFromEnvironment({}), undefined);
  assert.equal(createMetaAdLibraryHandlersFromEnvironment({
    VOEGO_META_AD_LIBRARY_ACCESS_TOKEN: config.accessToken,
    VOEGO_META_GRAPH_API_VERSION: config.apiVersion,
    VOEGO_META_AD_LIBRARY_COUNTRIES_JSON: JSON.stringify(config.allowedCountries),
  }) !== undefined, true);
});

test("redacts provider errors and respects cancellation", async () => {
  const failing = createMetaAdLibraryHandlers({
    ...config,
    fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ error: { message: "private token details" } }) }),
  });
  await assert.rejects(() => failing.meta_ad_library_search({ searchTerms: "travel", country: "BR" }), /provider details were omitted/);
  const controller = new AbortController();
  controller.abort(new Error("cancelled"));
  const handlers = createMetaAdLibraryHandlers({ ...config, fetchImpl: async () => response({ data: [] }) });
  await assert.rejects(() => handlers.meta_ad_library_search({ searchTerms: "travel", country: "BR" }, { signal: controller.signal }), /cancelled/);
});


test("uses a bounded cursor to fetch the next Ad Library page", async () => {
  let request;
  const handlers = createMetaAdLibraryHandlers({
    ...config,
    fetchImpl: async (url) => {
      request = new URL(url);
      return response({ data: [{ id: "ad_2", page_name: "Example" }], paging: {} });
    },
  });
  const result = await handlers.meta_ad_library_search({
    searchTerms: "travel", country: "BR", adType: "ALL", mediaType: "ALL", limit: 4, afterCursor: "cursor_123",
  });
  assert.equal(request.searchParams.get("after"), "cursor_123");
  assert.equal(result.ads[0].id, "ad_2");
  assert.equal(result.hasMore, false);
});
