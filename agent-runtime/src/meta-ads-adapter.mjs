import { normalizeCampaignSnapshot } from "./marketing-data.mjs";

const GRAPH_HOST = "https://graph.facebook.com";
const MAX_RESPONSE_BYTES = 256_000;
const MAX_PERIOD_DAYS = 90;
const MAX_CAMPAIGNS_PER_PAGE = 8;

function validateAccountId(value) {
  if (typeof value !== "string" || !/^act_\d{5,20}$/.test(value)) throw new TypeError("accountId must be a valid allowlisted Meta ad account ID.");
  return value;
}

function validateDate(value, name) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`))) {
    throw new TypeError(`${name} must use YYYY-MM-DD.`);
  }
  return value;
}

function numberOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new TypeError("Meta Ads returned an invalid numeric metric.");
  }
  return parsed;
}

function actionMetric(actions, preferredTypes) {
  if (!Array.isArray(actions)) return null;
  for (const actionType of preferredTypes) {
    const match = actions.find((item) => item?.action_type === actionType);
    if (match) return numberOrNull(match.value);
  }
  return 0;
}

function parseJson(text) {
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
    throw new RangeError("Meta Ads response exceeded the configured size limit.");
  }
  let value;
  try { value = JSON.parse(text); } catch {
    throw new TypeError("Meta Ads returned an invalid JSON response.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value) || value.error) {
    throw new Error("Meta Ads request failed; provider details were omitted.");
  }
  return value;
}

export function createMetaAdsHandlers({
  accessToken,
  apiVersion,
  allowedAccountIds,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8_000,
} = {}) {
  if (typeof accessToken !== "string" || accessToken.length < 20 || accessToken.length > 4096) {
    throw new TypeError("A valid server-side Meta access token is required.");
  }
  if (typeof apiVersion !== "string" || !/^v\d+\.\d+$/.test(apiVersion)) {
    throw new TypeError("A pinned Meta Graph API version is required.");
  }
  if (!Array.isArray(allowedAccountIds) || allowedAccountIds.length < 1 || allowedAccountIds.length > 100 ||
      allowedAccountIds.some((id) => typeof id !== "string" || !/^act_\d{5,20}$/.test(id)) ||
      new Set(allowedAccountIds).size !== allowedAccountIds.length) {
    throw new TypeError("allowedAccountIds must contain 1–100 unique Meta ad account IDs.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) throw new RangeError("timeoutMs must be between 100 and 30000.");
  const allowlist = new Set(allowedAccountIds);

  async function request(path, params, signal) {
    if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
    const url = new URL(`${GRAPH_HOST}/${apiVersion}/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    let response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: requestSignal,
        redirect: "error",
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
      if (timeoutSignal.aborted) throw new Error("Meta Ads request timed out.");
      throw new Error("Meta Ads request failed; network details were omitted.");
    }
    if (!response?.ok || typeof response.text !== "function") throw new Error("Meta Ads returned an unsuccessful response.");
    return parseJson(await response.text());
  }

  return Object.freeze({
    meta_ads_campaign_insights: async (input, context = {}) => {
      const accountId = validateAccountId(input.accountId);
      if (!allowlist.has(accountId)) throw new Error("The requested Meta ad account is not allowlisted.");
      const dateStart = validateDate(input.dateStart, "dateStart");
      const dateEnd = validateDate(input.dateEnd, "dateEnd");
      const startMs = Date.parse(`${dateStart}T00:00:00Z`);
      const endMs = Date.parse(`${dateEnd}T00:00:00Z`);
      if (startMs > endMs) throw new RangeError("dateStart must not be after dateEnd.");
      if ((endMs - startMs) / 86_400_000 > MAX_PERIOD_DAYS) throw new RangeError("Reporting windows are limited to 90 days.");
      const limit = input.limit ?? MAX_CAMPAIGNS_PER_PAGE;
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CAMPAIGNS_PER_PAGE) throw new RangeError("limit must be between 1 and 8.");
      const afterCursor = input.afterCursor;
      if (afterCursor !== undefined && (typeof afterCursor !== "string" || !/^[A-Za-z0-9_+/=-]{1,2048}$/.test(afterCursor))) throw new TypeError("afterCursor must be a valid bounded Meta pagination cursor.");

      const account = await request(accountId, { fields: "currency,timezone_name" }, context.signal);
      if (typeof account.currency !== "string" || !/^[A-Z]{3}$/.test(account.currency) ||
          typeof account.timezone_name !== "string" || !account.timezone_name) {
        throw new TypeError("Meta account metadata did not contain a valid currency and timezone.");
      }
      const insights = await request(`${accountId}/insights`, {
        level: "campaign",
        time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
        fields: "campaign_id,campaign_name,spend,impressions,clicks,actions,action_values,date_start,date_stop",
        limit,
        ...(afterCursor === undefined ? {} : { after: afterCursor }),
      }, context.signal);
      if (!Array.isArray(insights.data)) throw new TypeError("Meta Ads insights response did not contain a data array.");
      const retrievedAt = new Date().toISOString();
      const hasMore = Boolean(insights.paging?.next);
      const snapshots = insights.data.slice(0, limit).map((row) => {
        if (!row || typeof row !== "object" || typeof row.campaign_id !== "string" || !row.campaign_id ||
            typeof row.campaign_name !== "string" || !row.campaign_name) {
          throw new TypeError("Meta Ads returned an invalid campaign row.");
        }
        const snapshot = normalizeCampaignSnapshot({
          provider: "meta_ads",
          accountId,
          campaignId: row.campaign_id,
          campaignName: row.campaign_name,
          periodStart: row.date_start || dateStart,
          periodEnd: row.date_stop || dateEnd,
          accountTimezone: account.timezone_name,
          currency: account.currency,
          retrievedAt,
          sourceApiVersion: apiVersion,
          paginationComplete: !hasMore,
          metrics: {
            spend: numberOrNull(row.spend),
            impressions: numberOrNull(row.impressions),
            clicks: numberOrNull(row.clicks),
            conversions: actionMetric(row.actions, ["purchase", "offsite_conversion.fb_pixel_purchase", "omni_purchase"]),
            conversionValue: actionMetric(row.action_values, ["purchase", "offsite_conversion.fb_pixel_purchase", "omni_purchase"]),
          },
        });
        return {
          campaignId: snapshot.campaignId,
          campaignName: snapshot.campaignName,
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
      return {
        provider: "meta_ads",
        accountId,
        currency: account.currency,
        accountTimezone: account.timezone_name,
        periodStart: dateStart,
        periodEnd: dateEnd,
        sourceApiVersion: apiVersion,
        retrievedAt,
        attributionWindow: null,
        paginationComplete: !hasMore,
        campaigns,
        returned: campaigns.length,
        hasMore,
        ...(typeof insights.paging?.cursors?.after === "string" ? { nextCursor: insights.paging.cursors.after } : {}),
      };
    },
  });
}

export function createMetaAdsHandlersFromEnvironment(environment = process.env, options = {}) {
  const accessToken = environment.VOEGO_META_ACCESS_TOKEN;
  const apiVersion = environment.VOEGO_META_GRAPH_API_VERSION;
  const rawAccounts = environment.VOEGO_META_AD_ACCOUNT_IDS_JSON;
  if (!accessToken || !apiVersion || !rawAccounts || rawAccounts.length > 4_000) return undefined;
  let allowedAccountIds;
  try {
    allowedAccountIds = JSON.parse(rawAccounts);
  } catch {
    return undefined;
  }
  try {
    return createMetaAdsHandlers({ accessToken, apiVersion, allowedAccountIds, ...options });
  } catch {
    return undefined;
  }
}
