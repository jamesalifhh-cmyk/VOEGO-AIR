import { DEPARTMENTS } from "./departments.mjs";
import { buildMarketingPerformanceReportFromReports, evaluateCampaignOptimization } from "./marketing-data.mjs";

const MAX_RESULT_CHARACTERS = 4_000;
const SECRET_KEY = /(?:authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?token|id[_-]?token|client[_-]?secret|password|secret|service[_-]?role|private[_-]?key|credential|cookie|^jwt$|^token$)/i;

const DEFINITIONS = Object.freeze([
  { name: "osm_geocode", connector: "openstreetmap", description: "Resolve a place name into geographic candidates.", departments: ["engineering", "operations", "travel", "research"], input_schema: { type: "object", properties: { query: { type: "string", minLength: 2, maxLength: 200 } }, required: ["query"], additionalProperties: false }, validate(input) { exactKeys(input, ["query"]); requireString(input.query, "query", 2, 200); } },
  { name: "osm_route", connector: "openstreetmap", description: "Calculate a route between coordinate pairs.", departments: ["engineering", "operations", "travel", "research"], input_schema: { type: "object", properties: { start: { type: "object", properties: { lat: { type: "number", minimum: -90, maximum: 90 }, lon: { type: "number", minimum: -180, maximum: 180 } }, required: ["lat", "lon"], additionalProperties: false }, end: { type: "object", properties: { lat: { type: "number", minimum: -90, maximum: 90 }, lon: { type: "number", minimum: -180, maximum: 180 } }, required: ["lat", "lon"], additionalProperties: false }, profile: { type: "string", enum: ["car", "bike", "foot"] } }, required: ["start", "end", "profile"], additionalProperties: false }, validate(input) { exactKeys(input, ["start", "end", "profile"]); validateCoordinates(input.start, "start"); validateCoordinates(input.end, "end"); if (!["car", "bike", "foot"].includes(input.profile)) throw new TypeError("profile must be car, bike or foot."); } },
  { name: "marketing_create_campaign_blueprint", connector: "marketing_local", description: "Create a review-only campaign plan for VOEGO AIR across the six Marketing specialists. Does not publish or spend.", departments: ["marketing"], input_schema: { type: "object", properties: { objective: { type: "string", minLength: 1, maxLength: 1000 }, offer: { type: "string", minLength: 1, maxLength: 1000 }, targetAudience: { type: "string", minLength: 1, maxLength: 1000 }, budgetCap: { type: "number", minimum: 0 }, currency: { type: "string", pattern: "^[A-Z]{3}$" }, conversionEvent: { type: "string", pattern: "^[a-z][a-z0-9_]{1,39}$" } }, required: ["objective", "offer", "targetAudience"], additionalProperties: false }, validate(input) { exactKeys(input, ["objective", "offer", "targetAudience", "budgetCap", "currency", "conversionEvent"], ["budgetCap", "currency", "conversionEvent"]); requireString(input.objective, "objective", 1, 1000); requireString(input.offer, "offer", 1, 1000); requireString(input.targetAudience, "targetAudience", 1, 1000); if (input.budgetCap !== undefined && (typeof input.budgetCap !== "number" || !Number.isFinite(input.budgetCap) || input.budgetCap < 0)) throw new TypeError("budgetCap must be non-negative."); if (input.currency !== undefined && !/^[A-Z]{3}$/.test(input.currency)) throw new TypeError("currency must be an ISO currency code."); if (input.conversionEvent !== undefined && !/^[a-z][a-z0-9_]{1,39}$/.test(input.conversionEvent)) throw new TypeError("conversionEvent must be a safe identifier."); if (input.budgetCap !== undefined && input.currency === undefined) throw new TypeError("currency is required when budgetCap is supplied."); } },
  { name: "marketing_create_creative_brief_batch", connector: "marketing_local", description: "Generate 30–40 reviewable VOEGO AIR creative briefs in pages of up to four. No image/video assets or ads are created.", departments: ["marketing"], input_schema: { type: "object", properties: { objective: { type: "string", minLength: 1, maxLength: 1000 }, offer: { type: "string", minLength: 1, maxLength: 1000 }, targetAudience: { type: "string", minLength: 1, maxLength: 1000 }, targetCount: { type: "integer", minimum: 30, maximum: 40 }, offset: { type: "integer", minimum: 0, maximum: 39 }, pageSize: { type: "integer", minimum: 1, maximum: 4 } }, required: ["objective", "offer", "targetAudience"], additionalProperties: false }, validate(input) { exactKeys(input, ["objective", "offer", "targetAudience", "targetCount", "offset", "pageSize"], ["targetCount", "offset", "pageSize"]); requireString(input.objective, "objective", 1, 1000); requireString(input.offer, "offer", 1, 1000); requireString(input.targetAudience, "targetAudience", 1, 1000); if (input.targetCount !== undefined && (!Number.isInteger(input.targetCount) || input.targetCount < 30 || input.targetCount > 40)) throw new RangeError("targetCount must be between 30 and 40."); if (input.offset !== undefined && (!Number.isInteger(input.offset) || input.offset < 0 || input.offset > 39)) throw new RangeError("offset must be between 0 and 39."); if (input.pageSize !== undefined && (!Number.isInteger(input.pageSize) || input.pageSize < 1 || input.pageSize > 4)) throw new RangeError("pageSize must be between 1 and 4."); } },
  { name: "marketing_calculate_metrics", connector: "marketing_local", description: "Calculate CTR, CPC, CPM, CPA, ROAS, net revenue and contribution from explicitly supplied numbers. Missing values default to zero; zero denominators remain null.", departments: ["marketing", "finance"], input_schema: { type: "object", properties: { spend: { type: "number", minimum: 0 }, impressions: { type: "number", minimum: 0 }, clicks: { type: "number", minimum: 0 }, conversions: { type: "number", minimum: 0 }, grossRevenue: { type: "number", minimum: 0 }, upsellRevenue: { type: "number", minimum: 0 }, downsellRevenue: { type: "number", minimum: 0 }, refunds: { type: "number", minimum: 0 }, variableCosts: { type: "number", minimum: 0 } }, additionalProperties: false }, validate(input) { exactKeys(input, ["spend", "impressions", "clicks", "conversions", "grossRevenue", "upsellRevenue", "downsellRevenue", "refunds", "variableCosts"], ["spend", "impressions", "clicks", "conversions", "grossRevenue", "upsellRevenue", "downsellRevenue", "refunds", "variableCosts"]); for (const [key, value] of Object.entries(input)) if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new TypeError(key + " must be a finite non-negative number."); } },
  { name: "marketing_evaluate_campaign_optimization", connector: "marketing_local", description: "Evaluate one complete campaign snapshot against explicit CPA, ROAS, conversion and minimum-period thresholds. Returns a scale/hold/pause-review recommendation only; never changes budgets or campaigns.", departments: ["marketing", "finance"], input_schema: { type: "object", properties: { snapshot: { type: "object", properties: { provider: { type: "string", enum: ["meta_ads", "google_ads", "manual_import"] }, accountId: { type: "string", minLength: 1, maxLength: 128 }, campaignId: { type: "string", minLength: 1, maxLength: 128 }, campaignName: { type: "string", minLength: 1, maxLength: 256 }, periodStart: { type: "string", minLength: 10, maxLength: 40 }, periodEnd: { type: "string", minLength: 10, maxLength: 40 }, accountTimezone: { type: "string", minLength: 1, maxLength: 80 }, currency: { type: "string", pattern: "^[A-Z]{3}$" }, retrievedAt: { type: "string", minLength: 10, maxLength: 40 }, attributionWindow: { type: ["string", "null"], maxLength: 80 }, sourceApiVersion: { type: ["string", "null"], maxLength: 80 }, paginationComplete: { type: "boolean" }, metrics: { type: "object", properties: { spend: { type: ["number", "null"], minimum: 0 }, impressions: { type: ["number", "null"], minimum: 0 }, clicks: { type: ["number", "null"], minimum: 0 }, conversions: { type: ["number", "null"], minimum: 0 }, conversionValue: { type: ["number", "null"], minimum: 0 }, grossRevenue: { type: ["number", "null"], minimum: 0 }, refunds: { type: ["number", "null"], minimum: 0 }, upsellRevenue: { type: ["number", "null"], minimum: 0 }, downsellRevenue: { type: ["number", "null"], minimum: 0 }, variableCosts: { type: ["number", "null"], minimum: 0 } }, additionalProperties: false } }, required: ["provider", "accountId", "campaignId", "campaignName", "periodStart", "periodEnd", "accountTimezone", "currency", "retrievedAt", "paginationComplete", "metrics"], additionalProperties: false }, policy: { type: "object", properties: { minimumConversions: { type: "integer", minimum: 1, maximum: 10000 }, minimumPeriodDays: { type: "integer", minimum: 1, maximum: 90 }, targetCpa: { type: "number", minimum: 0 }, targetRoas: { type: "number", minimum: 0 }, maxSpendWithoutConversions: { type: "number", minimum: 0 } }, required: ["minimumConversions", "minimumPeriodDays"], additionalProperties: false } }, required: ["snapshot", "policy"], additionalProperties: false }, validate(input) { exactKeys(input, ["snapshot", "policy"]); evaluateCampaignOptimization(input.snapshot, input.policy); } },
  { name: "marketing_build_performance_report", connector: "marketing_local", description: "Build a bounded Meta and Google campaign performance report from collected campaign pages. Keeps providers, accounts, currencies, timezones and attribution scopes separate; incomplete pagination or missing metrics remain partial. No campaign changes.", departments: ["marketing", "finance"], input_schema: { type: "object", properties: { reports: { type: "array", minItems: 1, maxItems: 4, items: { type: "object", properties: { provider: { type: "string", enum: ["meta_ads", "google_ads", "manual_import"] }, accountId: { type: "string", minLength: 1, maxLength: 128 }, currency: { type: "string", pattern: "^[A-Z]{3}$" }, accountTimezone: { type: "string", minLength: 1, maxLength: 80 }, periodStart: { type: "string", minLength: 10, maxLength: 40 }, periodEnd: { type: "string", minLength: 10, maxLength: 40 }, retrievedAt: { type: "string", minLength: 10, maxLength: 40 }, attributionWindow: { type: ["string", "null"], maxLength: 80 }, sourceApiVersion: { type: "string", maxLength: 80 }, paginationComplete: { type: "boolean" }, hasMore: { type: "boolean" }, nextCursor: { type: "string", maxLength: 2048 }, nextAfterCampaignId: { type: "string", pattern: "^[0-9]{1,20}$" }, returned: { type: "integer", minimum: 0, maximum: 40 }, campaigns: { type: "array", minItems: 1, maxItems: 40, items: { type: "object", properties: { campaignId: { type: "string", minLength: 1, maxLength: 128 }, campaignName: { type: "string", minLength: 1, maxLength: 256 }, paginationComplete: { type: "boolean" }, metrics: { type: "object", properties: { spend: { type: ["number", "null"], minimum: 0 }, impressions: { type: ["number", "null"], minimum: 0 }, clicks: { type: ["number", "null"], minimum: 0 }, conversions: { type: ["number", "null"], minimum: 0 }, conversionValue: { type: ["number", "null"], minimum: 0 }, grossRevenue: { type: ["number", "null"], minimum: 0 }, refunds: { type: ["number", "null"], minimum: 0 }, upsellRevenue: { type: ["number", "null"], minimum: 0 }, downsellRevenue: { type: ["number", "null"], minimum: 0 }, variableCosts: { type: ["number", "null"], minimum: 0 } }, additionalProperties: false } }, required: ["campaignId", "campaignName", "metrics"], additionalProperties: false } } }, required: ["provider", "accountId", "currency", "accountTimezone", "periodStart", "periodEnd", "retrievedAt", "paginationComplete", "campaigns"], additionalProperties: false } } }, required: ["reports"], additionalProperties: false }, validate(input) { exactKeys(input, ["reports"]); buildMarketingPerformanceReportFromReports(input.reports); } },
  { name: "google_ads_campaign_insights", connector: "google_ads", description: "Read bounded Google Ads campaign performance for an explicitly allowlisted customer account. Read-only; no campaign changes.", departments: ["marketing", "finance"], input_schema: { type: "object", properties: { customerId: { type: "string", pattern: "^[0-9]{10}$" }, dateStart: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }, dateEnd: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }, limit: { type: "integer", minimum: 1, maximum: 8 }, afterCampaignId: { type: "string", minLength: 1, maxLength: 20, pattern: "^[0-9]{1,20}$" } }, required: ["customerId", "dateStart", "dateEnd", "limit"], additionalProperties: false }, validate(input) { exactKeys(input, ["customerId", "dateStart", "dateEnd", "limit", "afterCampaignId"], ["afterCampaignId"]); if (typeof input.customerId !== "string" || !/^[0-9]{10}$/.test(input.customerId)) throw new TypeError("customerId must be a ten-digit Google Ads customer ID."); requireString(input.dateStart, "dateStart", 10, 10); requireString(input.dateEnd, "dateEnd", 10, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateStart) || !/^\d{4}-\d{2}-\d{2}$/.test(input.dateEnd)) throw new TypeError("Reporting dates must use YYYY-MM-DD."); if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 8) throw new RangeError("limit must be between 1 and 8."); if (input.afterCampaignId !== undefined && (typeof input.afterCampaignId !== "string" || !/^[0-9]{1,20}$/.test(input.afterCampaignId))) throw new TypeError("afterCampaignId must be a numeric campaign cursor."); } },
  { name: "meta_ads_campaign_insights", connector: "meta_ads", description: "Read bounded campaign-level Meta Ads Insights for an explicitly allowlisted ad account. Read-only; no campaign changes.", departments: ["marketing", "finance"], input_schema: { type: "object", properties: { accountId: { type: "string", minLength: 9, maxLength: 24, pattern: "^act_[0-9]{5,20}$" }, dateStart: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }, dateEnd: { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" }, limit: { type: "integer", minimum: 1, maximum: 8 }, afterCursor: { type: "string", minLength: 1, maxLength: 2048, pattern: "^[A-Za-z0-9_+/=-]{1,2048}$" } }, required: ["accountId", "dateStart", "dateEnd", "limit"], additionalProperties: false }, validate(input) { exactKeys(input, ["accountId", "dateStart", "dateEnd", "limit", "afterCursor"], ["afterCursor"]); if (typeof input.accountId !== "string" || !/^act_[0-9]{5,20}$/.test(input.accountId)) throw new TypeError("accountId must be a Meta ad account ID."); requireString(input.dateStart, "dateStart", 10, 10); requireString(input.dateEnd, "dateEnd", 10, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateStart) || !/^\d{4}-\d{2}-\d{2}$/.test(input.dateEnd)) throw new TypeError("Reporting dates must use YYYY-MM-DD."); if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 8) throw new RangeError("limit must be between 1 and 8."); if (input.afterCursor !== undefined && (typeof input.afterCursor !== "string" || !/^[A-Za-z0-9_+/=-]{1,2048}$/.test(input.afterCursor))) throw new TypeError("afterCursor must be a valid Meta cursor."); } },
  { name: "meta_ad_library_search", connector: "meta_ad_library", description: "Search the public Meta Ad Library archive with a bounded keyword and country. Archived creative evidence only; it does not reveal spend or performance.", departments: ["marketing", "research"], input_schema: { type: "object", properties: { searchTerms: { type: "string", minLength: 1, maxLength: 100 }, country: { type: "string", pattern: "^[A-Z]{2}$" }, adType: { type: "string", enum: ["ALL", "EMPLOYMENT_ADS", "FINANCIAL_PRODUCTS_AND_SERVICES_ADS", "HOUSING_ADS", "POLITICAL_AND_ISSUE_ADS"] }, mediaType: { type: "string", enum: ["ALL", "IMAGE", "MEME", "VIDEO", "NONE"] }, limit: { type: "integer", minimum: 1, maximum: 4 }, afterCursor: { type: "string", minLength: 1, maxLength: 2048, pattern: "^[A-Za-z0-9_+/=-]{1,2048}$" } }, required: ["searchTerms", "country", "adType", "mediaType", "limit"], additionalProperties: false }, validate(input) { exactKeys(input, ["searchTerms", "country", "adType", "mediaType", "limit", "afterCursor"], ["afterCursor"]); requireString(input.searchTerms, "searchTerms", 1, 100); if (typeof input.country !== "string" || !/^[A-Z]{2}$/.test(input.country)) throw new TypeError("country must be a two-letter uppercase code."); if (!["ALL", "EMPLOYMENT_ADS", "FINANCIAL_PRODUCTS_AND_SERVICES_ADS", "HOUSING_ADS", "POLITICAL_AND_ISSUE_ADS"].includes(input.adType)) throw new TypeError("Unsupported Ad Library adType."); if (!["ALL", "IMAGE", "MEME", "VIDEO", "NONE"].includes(input.mediaType)) throw new TypeError("Unsupported Ad Library mediaType."); if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 4) throw new RangeError("limit must be between 1 and 4."); if (input.afterCursor !== undefined && (typeof input.afterCursor !== "string" || !/^[A-Za-z0-9_+/=-]{1,2048}$/.test(input.afterCursor))) throw new TypeError("afterCursor must be a valid Meta cursor."); } },
  { name: "openseo_site_overview", connector: "openseo", description: "Read a configured site's SEO overview.", departments: ["engineering", "marketing", "operations", "research"], input_schema: { type: "object", properties: {}, additionalProperties: false }, validate(input) { exactKeys(input, []); } },
  { name: "openseo_keyword_research", connector: "openseo", description: "Research search intent and keyword opportunities for a topic.", departments: ["marketing", "operations", "research"], input_schema: { type: "object", properties: { topic: { type: "string", minLength: 2, maxLength: 120 } }, required: ["topic"], additionalProperties: false }, validate(input) { exactKeys(input, ["topic"]); requireString(input.topic, "topic", 2, 120); } },
  { name: "supabase_list_allowed_tables", connector: "supabase", description: "List only table names explicitly allowlisted by the operator.", departments: ["engineering", "operations"], input_schema: { type: "object", properties: {}, additionalProperties: false }, validate(input) { exactKeys(input, []); } },
  { name: "supabase_read_table", connector: "supabase", description: "Read bounded allowlisted columns from an allowlisted table; arbitrary SQL is not supported.", departments: ["engineering", "operations"], input_schema: { type: "object", properties: { table: { type: "string", minLength: 1, maxLength: 63 }, columns: { type: "array", minItems: 1, maxItems: 12, items: { type: "string", minLength: 1, maxLength: 63, pattern: "^[a-zA-Z_][a-zA-Z0-9_]{0,62}$" } }, limit: { type: "integer", minimum: 1, maximum: 20 } }, required: ["table", "columns", "limit"], additionalProperties: false }, validate(input, config) { exactKeys(input, ["table", "columns", "limit"]); requireString(input.table, "table", 1, 63); if (!Array.isArray(input.columns) || input.columns.length < 1 || input.columns.length > 12 || input.columns.some((c) => typeof c !== "string" || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(c)) || new Set(input.columns).size !== input.columns.length) throw new TypeError("columns must contain 1–12 unique safe column names."); if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 20) throw new RangeError("limit must be between 1 and 20."); const allowed = config.supabaseTables?.[input.table]; if (!Array.isArray(allowed)) throw new Error("The requested Supabase table is not allowlisted."); if (input.columns.some((c) => !allowed.includes(c))) throw new Error("One or more Supabase columns are not allowlisted."); } },
]);

function exactKeys(input, allowed, optional = []) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Tool input must be a JSON object.");
  if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("Tool input contains unsupported fields.");
  if (allowed.some((key) => !optional.includes(key) && !Object.hasOwn(input, key))) throw new TypeError("Tool input is missing required fields.");
}
function requireString(value, name, min, max) {
  if (typeof value !== "string" || value.trim().length < min || value.length > max) throw new TypeError(`${name} must contain between ${min} and ${max} characters.`);
}
function validateCoordinates(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2 || !Number.isFinite(value.lat) || !Number.isFinite(value.lon) || value.lat < -90 || value.lat > 90 || value.lon < -180 || value.lon > 180) throw new TypeError(`${name} must contain valid latitude and longitude coordinates.`);
}
const SECRET_VALUE_PATTERNS = [
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/gi,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  /\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi,
  /\bsk-(?:proj|svcacct)-[A-Za-z0-9_-]{20,}\b/gi,
  /\bsk-[A-Za-z0-9]{32,}\b/gi,
  /\bsk-ant-[A-Za-z0-9_-]{10,}/gi,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/gi,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/gi,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?token|id[_-]?token|client[_-]?secret|service[_-]?role[_-]?key|password|secret|credential|jwt|cookie|token)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,"'}]+)/gi,
];

function redactSensitiveString(value) {
  return SECRET_VALUE_PATTERNS.reduce(
    (text, pattern) => text.replace(pattern, (match, key) => typeof key === "string" ? `${key}=[REDACTED]` : "[REDACTED]"),
    value,
  );
}

function redactSensitiveKeys(value) {
  if (typeof value === "string") return redactSensitiveString(value);
  if (Array.isArray(value)) return value.map(redactSensitiveKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, SECRET_KEY.test(key) ? "[REDACTED]" : redactSensitiveKeys(item)]));
}
function boundedResult(value) {
  let serialized;
  try { serialized = JSON.stringify(redactSensitiveKeys(value)); } catch { throw new TypeError("Connector returned a non-serializable result."); }
  if (serialized === undefined || serialized.length > MAX_RESULT_CHARACTERS) throw new RangeError("Connector result exceeds the 4000-character limit.");
  return JSON.parse(serialized);
}
async function withTimeout(handler, input, timeoutMs, parentSignal) {
  if (parentSignal?.aborted) throw parentSignal.reason ?? new Error("Operation aborted.");
  const controller = new AbortController();
  let rejectAbort;
  const aborted = new Promise((_, reject) => { rejectAbort = reject; });
  const onAbort = () => {
    const reason = parentSignal.reason ?? new Error("Operation aborted.");
    controller.abort(reason);
    rejectAbort(reason);
  };
  parentSignal?.addEventListener("abort", onAbort, { once: true });
  let timer;
  let timedOut = false;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      const error = new Error("Connector request timed out.");
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      Promise.resolve().then(() => {
        if (controller.signal.aborted) throw controller.signal.reason ?? new Error("Operation aborted.");
        return handler(input, { timeoutMs, signal: controller.signal });
      }),
      timeout,
      aborted,
    ]);
  } catch (error) {
    if (parentSignal?.aborted) throw parentSignal.reason ?? new Error("Operation aborted.");
    if (timedOut) throw new Error("Connector request timed out.");
    throw error;
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener("abort", onAbort);
  }
}

export function createConnectorRegistry({ handlers = {}, supabaseTables = {}, timeoutMs = 8_000 } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) throw new RangeError("timeoutMs must be between 100 and 30000.");
  const config = { supabaseTables };
  const available = DEFINITIONS.filter((definition) => typeof handlers[definition.connector]?.[definition.name] === "function");
  return Object.freeze({
    listTools(department) {
      if (!DEPARTMENTS.includes(department)) throw new RangeError("Unknown department.");
      return available.filter((d) => d.departments.includes(department)).map(({ name, description, input_schema }) => ({ name, description, input_schema }));
    },
    async execute(name, input = {}, department, context = {}) {
      if (!DEPARTMENTS.includes(department)) throw new RangeError("Unknown department.");
      const definition = DEFINITIONS.find((d) => d.name === name);
      if (!definition || !definition.departments.includes(department)) throw new Error("Connector tool is not available to this department.");
      const handler = handlers[definition.connector]?.[name];
      if (typeof handler !== "function") throw new Error("Connector is not configured for this runtime.");
      definition.validate(input, config);
      const result = await withTimeout(handler, input, timeoutMs, context.signal);
      return Object.freeze({ status: "success", connector: definition.connector, data: boundedResult(result) });
    },
  });
}

export const connectorCatalog = Object.freeze(DEFINITIONS.map(({ name, connector, departments }) => Object.freeze({ name, connector, departments: [...departments] })));
