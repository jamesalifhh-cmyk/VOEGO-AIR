import { normalizeCampaignSnapshot } from "./marketing-data.mjs";

const API_HOST = "https://googleads.googleapis.com";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const MAX_RESPONSE_BYTES = 512_000;
const MAX_PERIOD_DAYS = 90;
const MAX_CAMPAIGNS = 8;

function validateCustomerId(value) {
  if (typeof value !== "string" || !/^\d{10}$/.test(value)) {
    throw new TypeError("customerId must be a ten-digit Google Ads customer ID without hyphens.");
  }
  return value;
}

function validateDate(value, name) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
      new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value) {
    throw new TypeError(name + " must be a real calendar date in YYYY-MM-DD format.");
  }
  return value;
}

function parseJson(text, label) {
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
    throw new RangeError(label + " response exceeded the configured size limit.");
  }
  let value;
  try { value = JSON.parse(text); } catch {
    throw new TypeError(label + " returned invalid JSON.");
  }
  if (!value || typeof value !== "object") throw new TypeError(label + " returned an invalid response.");
  return value;
}

function numberOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new TypeError("Google Ads returned an invalid numeric metric.");
  }
  return parsed;
}

export function createGoogleAdsHandlers({
  clientId,
  clientSecret,
  refreshToken,
  apiVersion = "v26",
  allowedCustomerIds,
  loginCustomerId,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8_000,
} = {}) {
  for (const [name, value] of [["clientId", clientId], ["clientSecret", clientSecret], ["refreshToken", refreshToken]]) {
    if (typeof value !== "string" || value.length < 8 || value.length > 4096) {
      throw new TypeError("Valid server-side Google OAuth " + name + " is required.");
    }
  }
  if (typeof apiVersion !== "string" || !/^v\d{1,3}$/.test(apiVersion)) {
    throw new TypeError("A pinned Google Ads API major version such as v26 is required.");
  }
  if (!Array.isArray(allowedCustomerIds) || allowedCustomerIds.length < 1 || allowedCustomerIds.length > 100 ||
      allowedCustomerIds.some((id) => typeof id !== "string" || !/^\d{10}$/.test(id)) ||
      new Set(allowedCustomerIds).size !== allowedCustomerIds.length) {
    throw new TypeError("allowedCustomerIds must contain 1–100 unique ten-digit Google Ads customer IDs.");
  }
  if (loginCustomerId !== undefined && loginCustomerId !== null && !/^\d{10}$/.test(loginCustomerId)) {
    throw new TypeError("loginCustomerId must be a ten-digit Google Ads manager customer ID.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) {
    throw new RangeError("timeoutMs must be between 100 and 30000.");
  }
  const allowlist = new Set(allowedCustomerIds);

  async function fetchText(url, options, signal, label) {
    if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    let response;
    try {
      response = await fetchImpl(url, {
        ...options,
        signal: requestSignal,
        redirect: "error",
      });
    } catch {
      if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
      if (timeoutSignal.aborted) throw new Error(label + " request timed out.");
      throw new Error(label + " request failed; network details were omitted.");
    }
    if (!response?.ok || typeof response.text !== "function") {
      throw new Error(label + " returned an unsuccessful response.");
    }
    return response.text();
  }

  async function getAccessToken(signal) {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    });
    const text = await fetchText(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString(),
    }, signal, "Google OAuth");
    const token = parseJson(text, "Google OAuth");
    if (typeof token.access_token !== "string" || token.access_token.length < 20 ||
        token.access_token.length > 8192 || !Number.isFinite(Number(token.expires_in)) ||
        Number(token.expires_in) <= 0) {
      throw new TypeError("Google OAuth did not return a valid short-lived access token.");
    }
    return token.access_token;
  }

  async function search(customerId, query, accessToken, signal) {
    const url = API_HOST + "/" + apiVersion + "/customers/" + customerId + "/googleAds:search";
    const headers = {
      Authorization: "Bearer " + accessToken,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (loginCustomerId) headers["login-customer-id"] = loginCustomerId;
    const text = await fetchText(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ query }),
    }, signal, "Google Ads");
    const response = parseJson(text, "Google Ads");
    if (response.error) throw new Error("Google Ads query failed; provider details were omitted.");
    if (!Array.isArray(response.results)) throw new TypeError("Google Ads query did not return a results array.");
    return response;
  }

  return Object.freeze({
    google_ads_campaign_insights: async (input, context = {}) => {
      const customerId = validateCustomerId(input.customerId);
      if (!allowlist.has(customerId)) throw new Error("The requested Google Ads customer is not allowlisted.");
      const dateStart = validateDate(input.dateStart, "dateStart");
      const dateEnd = validateDate(input.dateEnd, "dateEnd");
      const startMs = Date.parse(dateStart + "T00:00:00Z");
      const endMs = Date.parse(dateEnd + "T00:00:00Z");
      if (startMs > endMs) throw new RangeError("dateStart must not be after dateEnd.");
      if ((endMs - startMs) / 86_400_000 > MAX_PERIOD_DAYS) {
        throw new RangeError("Reporting windows are limited to 90 days.");
      }
      const limit = input.limit ?? MAX_CAMPAIGNS;
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CAMPAIGNS) {
        throw new RangeError("limit must be between 1 and 8.");
      }
      const afterCampaignId = input.afterCampaignId;
      if (afterCampaignId !== undefined && (typeof afterCampaignId !== "string" || !/^\d{1,20}$/.test(afterCampaignId))) {
        throw new TypeError("afterCampaignId must be a numeric Google Ads campaign ID cursor.");
      }

      const accessToken = await getAccessToken(context.signal);
      const customerResponse = await search(
        customerId,
        "SELECT customer.currency_code, customer.time_zone FROM customer LIMIT 1",
        accessToken,
        context.signal,
      );
      const customer = customerResponse.results[0]?.customer;
      if (!customer || typeof customer.currencyCode !== "string" ||
          !/^[A-Z]{3}$/.test(customer.currencyCode) ||
          typeof customer.timeZone !== "string" || !customer.timeZone) {
        throw new TypeError("Google Ads customer metadata did not contain a valid currency and timezone.");
      }

      const reportQuery = [
        "SELECT campaign.id, campaign.name, campaign.status,",
        "metrics.impressions, metrics.clicks, metrics.cost_micros,",
        "metrics.conversions, metrics.conversions_value",
        "FROM campaign",
        "WHERE segments.date BETWEEN '" + dateStart + "' AND '" + dateEnd + "'" +
          (afterCampaignId === undefined ? "" : " AND campaign.id > " + afterCampaignId),
        "ORDER BY campaign.id",
        "LIMIT " + (limit + 1),
      ].join(" ");
      const report = await search(customerId, reportQuery, accessToken, context.signal);
      const hasMore = report.results.length > limit;
      const retrievedAt = new Date().toISOString();
      const snapshots = report.results.slice(0, limit).map((row) => {
        const campaign = row?.campaign;
        const metrics = row?.metrics;
        if (!campaign || (typeof campaign.id !== "string" && typeof campaign.id !== "number") ||
            !String(campaign.id) || typeof campaign.name !== "string" || !campaign.name) {
          throw new TypeError("Google Ads returned an invalid campaign row.");
        }
        const costMicros = numberOrNull(metrics?.costMicros);
        const snapshot = normalizeCampaignSnapshot({
          provider: "google_ads",
          accountId: customerId,
          campaignId: String(campaign.id),
          campaignName: campaign.name,
          periodStart: dateStart,
          periodEnd: dateEnd,
          accountTimezone: customer.timeZone,
          currency: customer.currencyCode,
          retrievedAt,
          sourceApiVersion: apiVersion,
          paginationComplete: !hasMore,
          metrics: {
            spend: costMicros === null ? null : costMicros / 1_000_000,
            impressions: numberOrNull(metrics?.impressions),
            clicks: numberOrNull(metrics?.clicks),
            conversions: numberOrNull(metrics?.conversions),
            conversionValue: numberOrNull(metrics?.conversionsValue),
          },
        });
        return {
          campaignId: snapshot.campaignId,
          campaignName: snapshot.campaignName,
          paginationComplete: snapshot.paginationComplete,
          metrics: {
            spend: snapshot.metrics.spend,
            impressions: snapshot.metrics.impressions,
            clicks: snapshot.metrics.clicks,
            conversions: snapshot.metrics.conversions,
            conversionValue: snapshot.metrics.conversionValue,
          },
        };
      });
      const campaigns = snapshots;
      const nextAfterCampaignId = hasMore && campaigns.length ? campaigns[campaigns.length - 1].campaignId : undefined;
      return {
        provider: "google_ads",
        accountId: customerId,
        currency: customer.currencyCode,
        accountTimezone: customer.timeZone,
        periodStart: dateStart,
        periodEnd: dateEnd,
        sourceApiVersion: apiVersion,
        retrievedAt,
        attributionWindow: null,
        paginationComplete: !hasMore,
        campaigns,
        returned: campaigns.length,
        hasMore,
        ...(nextAfterCampaignId ? { nextAfterCampaignId } : {}),
      };
    },
  });
}

export function createGoogleAdsHandlersFromEnvironment(environment = process.env, options = {}) {
  const clientId = environment.VOEGO_GOOGLE_ADS_CLIENT_ID;
  const clientSecret = environment.VOEGO_GOOGLE_ADS_CLIENT_SECRET;
  const refreshToken = environment.VOEGO_GOOGLE_ADS_REFRESH_TOKEN;
  const apiVersion = environment.VOEGO_GOOGLE_ADS_API_VERSION;
  const rawAccounts = environment.VOEGO_GOOGLE_ADS_CUSTOMER_IDS_JSON;
  const loginCustomerId = environment.VOEGO_GOOGLE_ADS_LOGIN_CUSTOMER_ID;
  if (!clientId || !clientSecret || !refreshToken || !apiVersion || !rawAccounts || rawAccounts.length > 4_000) {
    return undefined;
  }
  let allowedCustomerIds;
  try { allowedCustomerIds = JSON.parse(rawAccounts); } catch { return undefined; }
  try {
    return createGoogleAdsHandlers({
      clientId,
      clientSecret,
      refreshToken,
      apiVersion,
      allowedCustomerIds,
      ...(loginCustomerId ? { loginCustomerId } : {}),
      ...options,
    });
  } catch {
    return undefined;
  }
}
