import test from "node:test";
import assert from "node:assert/strict";
import { createConnectorRegistry, connectorCatalog } from "./connector-catalog.mjs";

function makeHandlers(overrides = {}) {
  return {
    openstreetmap: { osm_geocode: async ({ query }) => [{ displayName: query }], osm_route: async ({ profile }) => ({ profile, distanceMeters: 1200 }) },
    openseo: { openseo_site_overview: async () => ({ clicks: 12 }), openseo_keyword_research: async ({ topic }) => ({ topic, opportunities: 3 }) },
    supabase: { supabase_list_allowed_tables: async () => ["safe_table"], supabase_read_table: async ({ table, columns, limit }) => ({ table, columns, limit, rows: [] }) },
    travel_local: { skyscanner_connector_status: async () => ({ status: "connector_approval_required", credentialConfigured: false, providerAccessVerified: false }), travel_prepare_search: async (input) => ({ status: "search_link_prepared", type: input.type, bookingCreated: false, paymentTaken: false }), skyscanner_autosuggest_places: async (input) => ({ status: "suggestions_ready", suggestions: [{ entityId: "27544008", name: input.searchTerm }] }), skyscanner_flights_search: async (input) => ({ status: "inventory_normalized", origin: input.originIata || input.originEntityId, liveAvailabilityVerified: false, bookingCreated: false, paymentTaken: false }), skyscanner_refresh_prices: async (input) => ({ status: "complete", searchRef: input.searchRef, itineraryId: input.itineraryId, bookingCreated: false, paymentTaken: false }) },
    marketing_local: { marketing_reconcile_revenue: async (input) => {
      const { buildRevenueReconciliation } = await import("./marketing-reconciliation.mjs");
      return buildRevenueReconciliation(input);
    } },
    ...overrides,
  };
}

test("catalog contains only bounded read capabilities", () => {
  assert.deepEqual(connectorCatalog.map((x) => x.name), ["osm_geocode", "osm_route", "skyscanner_connector_status", "skyscanner_autosuggest_places", "skyscanner_flights_search", "skyscanner_refresh_prices", "travel_prepare_search", "marketing_create_campaign_blueprint", "marketing_create_creative_brief_batch", "marketing_calculate_metrics", "marketing_evaluate_campaign_optimization", "marketing_build_performance_report", "marketing_reconcile_revenue", "google_ads_campaign_insights", "meta_ads_campaign_insights", "meta_ad_library_search", "openseo_site_overview", "openseo_keyword_research", "supabase_list_allowed_tables", "supabase_read_table"]);
  assert.equal(connectorCatalog.some((x) => /write|delete|update|execute_sql/i.test(x.name)), false);
});
test("travel search preparation is local, Travel-only and never books or pays", async () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(registry.listTools("travel").some((tool) => tool.name === "travel_prepare_search"));
  assert.equal(registry.listTools("finance").some((tool) => tool.name === "travel_prepare_search"), false);
  const result = await registry.execute("travel_prepare_search", { type: "flights", origin: "GRU", destination: "LIS", departureDate: "2027-05-10" }, "travel");
  assert.equal(result.connector, "travel_local");
  assert.equal(result.data.status, "search_link_prepared");
  assert.equal(result.data.bookingCreated, false);
  assert.equal(result.data.paymentTaken, false);
  await assert.rejects(registry.execute("travel_prepare_search", { type: "flights", origin: "GRU", destination: "LIS", departureDate: "2027-05-10", payment: true }, "travel"), /unsupported fields/);
});

test("OSM is available to travel/research but not finance", () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(r.listTools("travel").some((x) => x.name === "osm_geocode"));
  assert.ok(r.listTools("research").some((x) => x.name === "osm_route"));
  assert.equal(r.listTools("finance").some((x) => x.name.startsWith("osm_")), false);
});
test("OpenSEO is restricted to relevant departments", () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(r.listTools("marketing").some((x) => x.name === "openseo_keyword_research"));
  assert.equal(r.listTools("legal").length, 0);
});
test("Supabase tools are restricted to engineering and operations", () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  assert.equal(r.listTools("research").some((x) => x.name.startsWith("supabase_")), false);
  assert.equal(r.listTools("engineering").some((x) => x.name === "supabase_read_table"), true);
});
test("executes validated OSM requests", async () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  const result = await r.execute("osm_geocode", { query: "Guarulhos" }, "travel");
  assert.equal(result.data[0].displayName, "Guarulhos");
  assert.equal(result.connector, "openstreetmap");
});
test("rejects unexpected fields, invalid coordinates and cross-department calls", async () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  await assert.rejects(r.execute("osm_geocode", { query: "Paris", token: "x" }, "travel"), /unsupported fields/);
  await assert.rejects(r.execute("osm_route", { start: { lat: 100, lon: 0 }, end: { lat: 0, lon: 0 }, profile: "car" }, "travel"), /valid latitude/);
  await assert.rejects(r.execute("osm_geocode", { query: "Paris" }, "finance"), /not available/);
});
test("Supabase requires explicit table and column allowlists", async () => {
  const r = createConnectorRegistry({ handlers: makeHandlers(), supabaseTables: { safe_table: ["id", "status"] } });
  const result = await r.execute("supabase_read_table", { table: "safe_table", columns: ["id"], limit: 10 }, "engineering");
  assert.equal(result.data.limit, 10);
  await assert.rejects(r.execute("supabase_read_table", { table: "users", columns: ["email"], limit: 10 }, "engineering"), /not allowlisted/);
  await assert.rejects(r.execute("supabase_read_table", { table: "safe_table", columns: ["password"], limit: 10 }, "engineering"), /not allowlisted/);
});
test("redacts secret-like result keys and credential patterns embedded in strings", async () => {
  const r = createConnectorRegistry({ handlers: makeHandlers({ openstreetmap: { osm_geocode: async () => ({
    api_key: "hidden",
    nested: [{ token: "nested-secret-token", client_secret: "nested-client-secret", session_token: "nested-session-token" }],
    identity: { id_token: "identity-token-value", jwt: "jwt-value", cookie: "session-cookie-value" },
    label: "safe",
    debug: "Authorization: Bearer abc.def.ghi",
    providerMessage: "request failed: sk-ant-1234567890abcdefghijkl",
    config: "access_token=private-token-value",
    clientConfig: "client_secret=client-secret-value-123456",
    sessionConfig: "session_token=session-secret-value-123456",
    serviceConfig: "service_role_key=service-role-value-123456",
    credentials: "password: \"private value with spaces\"",
    jwt: "eyJabcdefghijk.abcdefghijk.abcdefghijk",
    openaiProject: "sk-proj-12345678901234567890123456789012",
    openaiService: "sk-svcacct-12345678901234567890123456789012",
    openaiLegacy: "sk-12345678901234567890123456789012",
    aws: "AKIA1234567890ABCDEF",
    google: "AIza1234567890abcdefghijklmnopqrstuv",
    slack: "xoxb-12345678901234567890-abcdefghijkl",
    privateKey: "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END PRIVATE KEY-----",
  }) } }) });
  const result = await r.execute("osm_geocode", { query: "Lisbon" }, "travel");
  assert.equal(result.data.api_key, "[REDACTED]");
  assert.deepEqual(result.data.nested, [{ token: "[REDACTED]", client_secret: "[REDACTED]", session_token: "[REDACTED]" }]);
  assert.deepEqual(result.data.identity, { id_token: "[REDACTED]", jwt: "[REDACTED]", cookie: "[REDACTED]" });
  assert.equal(result.data.label, "safe");
  assert.doesNotMatch(JSON.stringify(result.data), /abc\.def\.ghi|sk-ant-1234567890abcdefghijkl|private-token-value|client-secret-value-123456|service-role-value-123456|session-secret-value-123456|eyJabcdefghijk|sk-proj-12345678901234567890123456789012|sk-svcacct-12345678901234567890123456789012|sk-12345678901234567890123456789012|AKIA1234567890ABCDEF|AIza1234567890abcdefghijklmnopqrstuv|xoxb-12345678901234567890-abcdefghijkl|BEGIN PRIVATE KEY|MIIEvQIBADANBgkqhkiG9w0BAQEFAASC/);
  assert.equal(result.data.debug, "Authorization: [REDACTED]");
  assert.match(result.data.config, /access_token=\[REDACTED\]/);
  assert.equal(result.data.credentials, "[REDACTED]");
  const huge = createConnectorRegistry({ handlers: makeHandlers({ openstreetmap: { osm_geocode: async () => ({ text: "x".repeat(5000) }) } }) });
  await assert.rejects(huge.execute("osm_geocode", { query: "Lisbon" }, "travel"), /4000-character limit/);
});
test("enforces handler timeout, aborts the handler and validates timeout configuration", async () => {
  let signal;
  const r = createConnectorRegistry({
    handlers: makeHandlers({
      openstreetmap: {
        osm_geocode: (_input, context) => {
          signal = context.signal;
          return new Promise((resolve, reject) => {
            context.signal.addEventListener("abort", () => reject(context.signal.reason), { once: true });
          });
        },
      },
    }),
    timeoutMs: 100,
  });
  await assert.rejects(r.execute("osm_geocode", { query: "Tokyo" }, "travel"), /timed out/);
  assert.equal(signal.aborted, true);
  assert.throws(() => createConnectorRegistry({ timeoutMs: 50 }), /between 100 and 30000/);
});
test("exposes no tools until server-side handlers are injected", () => {
  const r = createConnectorRegistry();
  assert.equal(r.listTools("engineering").length, 0);
  assert.equal(r.listTools("travel").length, 0);
});
test("rejects unknown departments", () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  assert.throws(() => r.listTools("sales"), /Unknown department/);
});

test("publishes strict nested JSON schemas for coordinates and Supabase columns", () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers(), supabaseTables: { safe_table: ["id"] } });
  const route = registry.listTools("travel").find((tool) => tool.name === "osm_route");
  assert.deepEqual(route.input_schema.properties.start.required, ["lat", "lon"]);
  assert.equal(route.input_schema.properties.start.additionalProperties, false);
  assert.equal(route.input_schema.properties.start.properties.lat.minimum, -90);
  const supabase = registry.listTools("engineering").find((tool) => tool.name === "supabase_read_table");
  assert.equal(supabase.input_schema.properties.columns.items.pattern, "^[a-zA-Z_][a-zA-Z0-9_]{0,62}$");
});

test("propagates caller cancellation into a connector handler and settles immediately", async () => {
  const controller = new AbortController();
  let handlerSignal;
  const registry = createConnectorRegistry({
    timeoutMs: 10_000,
    handlers: makeHandlers({
      openstreetmap: {
        osm_geocode: (_input, context) => {
          handlerSignal = context.signal;
          return new Promise((_, reject) => {
            context.signal.addEventListener("abort", () => reject(context.signal.reason), { once: true });
          });
        },
      },
    }),
  });
  const pending = registry.execute("osm_geocode", { query: "Guarulhos" }, "travel", { signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort(new Error("Workflow cancelled."));
  await assert.rejects(pending, /Workflow cancelled/);
  assert.equal(handlerSignal.aborted, true);
});

test("does not start a connector handler when cancellation precedes its invocation", async () => {
  const controller = new AbortController();
  controller.abort(new Error("Already cancelled."));
  let calls = 0;
  const registry = createConnectorRegistry({
    handlers: makeHandlers({
      openstreetmap: {
        osm_geocode: async () => { calls += 1; return []; },
      },
    }),
  });
  await assert.rejects(
    registry.execute("osm_geocode", { query: "Guarulhos" }, "travel", { signal: controller.signal }),
    /Already cancelled/,
  );
  assert.equal(calls, 0);
});


test("Meta Ads Insights is available only to Marketing and Finance and remains read-only", async () => {
  const handlers = makeHandlers({
    meta_ads: {
      meta_ads_campaign_insights: async ({ accountId }) => ({ accountId, campaigns: [] }),
    },
  });
  const registry = createConnectorRegistry({ handlers });
  assert.ok(registry.listTools("marketing").some((tool) => tool.name === "meta_ads_campaign_insights"));
  assert.ok(registry.listTools("finance").some((tool) => tool.name === "meta_ads_campaign_insights"));
  assert.equal(registry.listTools("engineering").some((tool) => tool.name === "meta_ads_campaign_insights"), false);
  const result = await registry.execute("meta_ads_campaign_insights", {
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8, afterCursor: "meta_cursor_123",
  }, "marketing");
  assert.equal(result.connector, "meta_ads");
  assert.equal(result.data.accountId, "act_123456789");
  await assert.rejects(registry.execute("meta_ads_campaign_insights", {
    accountId: "act_123456789", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8, write: true,
  }, "marketing"), /unsupported fields/);
});


test("Meta Ad Library search is limited to Marketing and Research", async () => {
  const registry = createConnectorRegistry({
    handlers: makeHandlers({
      meta_ad_library: {
        meta_ad_library_search: async ({ searchTerms, country }) => ({ searchTerms, country, ads: [] }),
      },
    }),
  });
  assert.ok(registry.listTools("marketing").some((tool) => tool.name === "meta_ad_library_search"));
  assert.ok(registry.listTools("research").some((tool) => tool.name === "meta_ad_library_search"));
  assert.equal(registry.listTools("finance").some((tool) => tool.name === "meta_ad_library_search"), false);
  const result = await registry.execute("meta_ad_library_search", {
    searchTerms: "viagem internacional", country: "BR", adType: "ALL", mediaType: "VIDEO", limit: 4, afterCursor: "cursor_123",
  }, "research");
  assert.equal(result.connector, "meta_ad_library");
  await assert.rejects(registry.execute("meta_ad_library_search", {
    searchTerms: "viagem", country: "BR", adType: "ALL", mediaType: "VIDEO", limit: 4, token: "x",
  }, "research"), /unsupported fields/);
});


test("Google Ads reporting is restricted to Marketing and Finance and rejects write fields", async () => {
  const registry = createConnectorRegistry({
    handlers: {
      google_ads: {
        google_ads_campaign_insights: async ({ customerId }) => ({ customerId, campaigns: [] }),
      },
    },
  });
  assert.ok(registry.listTools("marketing").some((tool) => tool.name === "google_ads_campaign_insights"));
  assert.ok(registry.listTools("finance").some((tool) => tool.name === "google_ads_campaign_insights"));
  assert.equal(registry.listTools("engineering").some((tool) => tool.name === "google_ads_campaign_insights"), false);
  const result = await registry.execute("google_ads_campaign_insights", {
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8, afterCampaignId: "123",
  }, "marketing");
  assert.equal(result.connector, "google_ads");
  await assert.rejects(registry.execute("google_ads_campaign_insights", {
    customerId: "1234567890", dateStart: "2026-12-01", dateEnd: "2026-12-07", limit: 8, budget: 500,
  }, "marketing"), /unsupported fields/);
});


test("local Marketing tools create safe plans, paginate creative briefs and calculate metrics", async () => {
  const registry = createConnectorRegistry({
    handlers: {
      marketing_local: {
        marketing_create_campaign_blueprint: async (input) => ({ status: "blueprint_only", objective: input.objective, spendAuthorized: false }),
        marketing_create_creative_brief_batch: async (input) => ({
          status: "brief_batch_ready_for_review",
          targetCount: 36,
          briefs: Array.from({ length: input.pageSize }, (_, index) => ({ id: "VOEGO-CRE-" + String(input.offset + index + 1).padStart(2, "0") })),
        }),
        marketing_calculate_metrics: async () => ({ ctrPercent: 2, cpc: 0.5 }),
        marketing_build_performance_report: async ({ reports }) => ({ status: "complete", campaignScopes: reports.length, campaignCount: reports.reduce((sum, report) => sum + report.campaigns.length, 0) }),
      },
    },
  });
  const marketingTools = registry.listTools("marketing").map((tool) => tool.name);
  assert.ok(marketingTools.includes("marketing_create_campaign_blueprint"));
  assert.ok(marketingTools.includes("marketing_create_creative_brief_batch"));
  assert.ok(marketingTools.includes("marketing_calculate_metrics"));
  assert.equal(registry.listTools("finance").some((tool) => tool.name === "marketing_create_creative_brief_batch"), false);
  const page = await registry.execute("marketing_create_creative_brief_batch", {
    objective: "Reservas qualificadas", offer: "Planejamento de viagens", targetAudience: "Viajantes",
    targetCount: 36, offset: 4, pageSize: 4,
  }, "marketing");
  assert.equal(page.data.briefs.length, 4);
  await assert.rejects(registry.execute("marketing_create_creative_brief_batch", {
    objective: "Teste", offer: "Oferta", targetAudience: "Público", targetCount: 29, offset: 0, pageSize: 4,
  }, "marketing"), /between 30 and 40/);
  await assert.rejects(registry.execute("marketing_create_campaign_blueprint", {
    objective: "Teste", offer: "Oferta", targetAudience: "Público", budgetCap: 100,
  }, "marketing"), /currency/);
  await assert.rejects(registry.execute("marketing_create_campaign_blueprint", {
    objective: "Teste", offer: "Oferta", targetAudience: "Público",
  }, "finance"), /not available/);
  const metrics = await registry.execute("marketing_calculate_metrics", { spend: 100, clicks: 20 }, "finance");
  assert.equal(metrics.data.cpc, 0.5);
});


test("cross-platform performance report is available to Marketing and Finance with strict bounded input", async () => {
  const registry = createConnectorRegistry({
    handlers: {
      marketing_local: {
        marketing_build_performance_report: async ({ reports }) => ({
          status: "complete",
          campaignScopes: reports.length,
          campaignCount: reports.reduce((sum, report) => sum + report.campaigns.length, 0),
        }),
      },
    },
  });
  assert.ok(registry.listTools("marketing").some((tool) => tool.name === "marketing_build_performance_report"));
  assert.ok(registry.listTools("finance").some((tool) => tool.name === "marketing_build_performance_report"));
  assert.equal(registry.listTools("engineering").some((tool) => tool.name === "marketing_build_performance_report"), false);
  const report = {
    provider: "google_ads",
    accountId: "1234567890",
    currency: "BRL",
    accountTimezone: "America/Sao_Paulo",
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    retrievedAt: "2026-12-23T10:00:00.000Z",
    attributionWindow: null,
    sourceApiVersion: "v26",
    paginationComplete: true,
    hasMore: false,
    returned: 1,
    campaigns: [{ campaignId: "1", campaignName: "VOEGO", paginationComplete: true, metrics: { spend: 100, clicks: 20 } }],
  };
  const result = await registry.execute("marketing_build_performance_report", { reports: [report] }, "finance");
  assert.equal(result.data.campaignCount, 1);
  await assert.rejects(registry.execute("marketing_build_performance_report", {
    reports: [{ ...report, unexpected: true }],
  }, "marketing"), /unsupported fields/);
  await assert.rejects(registry.execute("marketing_build_performance_report", {
    reports: [report], write: true,
  }, "marketing"), /unsupported fields/);
});


test("campaign optimization analysis is restricted to Marketing and Finance and never executes changes", async () => {
  const registry = createConnectorRegistry({
    handlers: {
      marketing_local: {
        marketing_evaluate_campaign_optimization: async ({ snapshot, policy }) => ({
          status: "scale_candidate",
          recommendation: "Human review required.",
          actionsExecuted: false,
          budgetChangeAuthorized: false,
          campaignMutationAuthorized: false,
          campaignId: snapshot.campaignId,
          policy,
        }),
      },
    },
  });
  assert.ok(registry.listTools("marketing").some((tool) => tool.name === "marketing_evaluate_campaign_optimization"));
  assert.ok(registry.listTools("finance").some((tool) => tool.name === "marketing_evaluate_campaign_optimization"));
  assert.equal(registry.listTools("engineering").some((tool) => tool.name === "marketing_evaluate_campaign_optimization"), false);
  const result = await registry.execute("marketing_evaluate_campaign_optimization", {
    snapshot: {
      provider: "google_ads",
      accountId: "1234567890",
      campaignId: "77",
      campaignName: "VOEGO Search",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      accountTimezone: "America/Sao_Paulo",
      currency: "BRL",
      retrievedAt: "2026-12-23T10:00:00.000Z",
      sourceApiVersion: "v26",
      paginationComplete: true,
      metrics: { spend: 100, impressions: 10000, clicks: 200, conversions: 5, conversionValue: 700 },
    },
    policy: { minimumConversions: 5, minimumPeriodDays: 7, targetCpa: 25, targetRoas: 6 },
  }, "marketing");
  assert.equal(result.data.actionsExecuted, false);
  assert.equal(result.data.budgetChangeAuthorized, false);
  await assert.rejects(registry.execute("marketing_evaluate_campaign_optimization", {
    snapshot: {}, policy: { minimumConversions: 5, minimumPeriodDays: 7, targetCpa: 25, targetRoas: 6 }, mutate: true,
  }, "marketing"), /unsupported fields/);
});

test("revenue reconciliation is available only to Marketing and Finance and executes locally", async () => {
  const r = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(r.listTools("marketing").some((tool) => tool.name === "marketing_reconcile_revenue"));
  assert.ok(r.listTools("finance").some((tool) => tool.name === "marketing_reconcile_revenue"));
  assert.equal(r.listTools("engineering").some((tool) => tool.name === "marketing_reconcile_revenue"), false);
  const result = await r.execute("marketing_reconcile_revenue", {
    periodStart: "2026-12-01",
    periodEnd: "2026-12-07",
    orders: [{ orderId: "order-1", occurredAt: "2026-12-02", currency: "BRL", status: "paid", grossRevenue: 100, upsellRevenue: 0, downsellRevenue: 0, refunds: 0, variableCosts: 20 }],
    platformScopes: [{ provider: "meta_ads", accountId: "act_123", currency: "BRL", spend: 10, conversions: 1, attributedConversionValue: 100 }],
  }, "finance");
  assert.equal(result.data.currencies[0].netRevenue, 100);
  assert.equal(result.data.platformAttributionCombined, false);
  await assert.rejects(r.execute("marketing_reconcile_revenue", {
    periodStart: "2026-12-01", periodEnd: "2026-12-07", orders: [], platformScopes: [],
  }, "engineering"), /not available/);
});

test("Skyscanner live flight search is restricted to Travel and validates bounded inputs", async () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(registry.listTools("travel").some((tool) => tool.name === "skyscanner_flights_search"));
  assert.equal(registry.listTools("finance").some((tool) => tool.name === "skyscanner_flights_search"), false);
  const result = await registry.execute("skyscanner_flights_search", {
    originIata: "GRU",
    destinationIata: "LIS",
    outboundDate: "2027-05-10",
    adults: 1,
  }, "travel");
  assert.equal(result.connector, "travel_local");
  assert.equal(result.data.liveAvailabilityVerified, false);
  assert.equal(result.data.bookingCreated, false);
  await assert.rejects(registry.execute("skyscanner_flights_search", {
    originIata: "GRUU",
    destinationIata: "LIS",
    outboundDate: "2027-05-10",
  }, "travel"), /exactly one IATA code or entity ID/);
  await assert.rejects(registry.execute("skyscanner_flights_search", {
    originIata: "GRU",
    destinationIata: "LIS",
    outboundDate: "2027-05-10",
    payment: true,
  }, "travel"), /unsupported fields/);
});

test("Skyscanner autosuggest is Travel-only and returns place suggestions", async () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(registry.listTools("travel").some((tool) => tool.name === "skyscanner_autosuggest_places"));
  assert.equal(registry.listTools("research").some((tool) => tool.name === "skyscanner_autosuggest_places"), false);
  const result = await registry.execute("skyscanner_autosuggest_places", { searchTerm: "Lisboa", market: "BR", locale: "pt-BR" }, "travel");
  assert.equal(result.connector, "travel_local");
  assert.equal(result.data.status, "suggestions_ready");
  await assert.rejects(registry.execute("skyscanner_autosuggest_places", { searchTerm: "x" }, "travel"), /between 2 and 100/);
  await assert.rejects(registry.execute("skyscanner_autosuggest_places", { searchTerm: "Lisboa", limit: 100 }, "travel"), /between 1 and 20/);
});

test("Skyscanner flight tool accepts one entity ID per endpoint and rejects ambiguous identifiers", async () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers() });
  const result = await registry.execute("skyscanner_flights_search", {
    originEntityId: "27544008",
    destinationEntityId: "95565050",
    outboundDate: "2027-05-10",
  }, "travel");
  assert.equal(result.data.origin, "27544008");
  await assert.rejects(registry.execute("skyscanner_flights_search", {
    originIata: "GRU",
    originEntityId: "27544008",
    destinationIata: "LIS",
    outboundDate: "2027-05-10",
  }, "travel"), /exactly one IATA code or entity ID/);
});

test("Skyscanner price refresh is Travel-only and bound to a search reference", async () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(registry.listTools("travel").some((tool) => tool.name === "skyscanner_refresh_prices"));
  assert.equal(registry.listTools("finance").some((tool) => tool.name === "skyscanner_refresh_prices"), false);
  const result = await registry.execute("skyscanner_refresh_prices", {
    searchRef: "00000000-0000-4000-8000-000000000000",
    itineraryId: "skyscanner-itinerary1",
  }, "travel");
  assert.equal(result.data.status, "complete");
  await assert.rejects(registry.execute("skyscanner_refresh_prices", {
    searchRef: "00000000-0000-4000-8000-000000000000",
    itineraryId: "skyscanner-itinerary1",
    sessionToken: "arbitrary",
  }, "travel"), /unsupported fields/);
});

test("Skyscanner readiness is Travel-only, local and credential-safe", async () => {
  const registry = createConnectorRegistry({ handlers: makeHandlers() });
  assert.ok(registry.listTools("travel").some((tool) => tool.name === "skyscanner_connector_status"));
  assert.equal(registry.listTools("finance").some((tool) => tool.name === "skyscanner_connector_status"), false);
  const result = await registry.execute("skyscanner_connector_status", {}, "travel");
  assert.equal(result.data.providerAccessVerified, false);
  await assert.rejects(registry.execute("skyscanner_connector_status", { apiKey: "not-allowed" }, "travel"), /unsupported fields/);
});
