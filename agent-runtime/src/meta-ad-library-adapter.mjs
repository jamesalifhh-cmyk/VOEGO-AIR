const GRAPH_HOST = "https://graph.facebook.com";
const MAX_RESPONSE_BYTES = 256_000;
const ALLOWED_AD_TYPES = new Set(["ALL", "EMPLOYMENT_ADS", "FINANCIAL_PRODUCTS_AND_SERVICES_ADS", "HOUSING_ADS", "POLITICAL_AND_ISSUE_ADS"]);
const ALLOWED_MEDIA_TYPES = new Set(["ALL", "IMAGE", "MEME", "VIDEO", "NONE"]);
const MAX_ADS_PER_PAGE = 4;

function parseResponse(text) {
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) throw new RangeError("Meta Ad Library response exceeded the size limit.");
  let result;
  try { result = JSON.parse(text); } catch { throw new TypeError("Meta Ad Library returned invalid JSON."); }
  if (!result || typeof result !== "object" || Array.isArray(result) || result.error) throw new Error("Meta Ad Library request failed; provider details were omitted.");
  if (!Array.isArray(result.data)) throw new TypeError("Meta Ad Library response did not contain a data array.");
  return result;
}

export function createMetaAdLibraryHandlers({
  accessToken,
  apiVersion,
  allowedCountries,
  fetchImpl = globalThis.fetch,
  timeoutMs = 8_000,
} = {}) {
  if (typeof accessToken !== "string" || accessToken.length < 20 || accessToken.length > 4096) throw new TypeError("A dedicated Meta Ad Library access token is required.");
  if (typeof apiVersion !== "string" || !/^v\d+\.\d+$/.test(apiVersion)) throw new TypeError("A pinned Meta Graph API version is required.");
  if (!Array.isArray(allowedCountries) || allowedCountries.length < 1 || allowedCountries.length > 20 ||
      allowedCountries.some((country) => typeof country !== "string" || !/^[A-Z]{2}$/.test(country)) ||
      new Set(allowedCountries).size !== allowedCountries.length) throw new TypeError("allowedCountries must contain 1–20 unique ISO country codes.");
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30_000) throw new RangeError("timeoutMs must be between 100 and 30000.");
  const countryAllowlist = new Set(allowedCountries);

  return Object.freeze({
    meta_ad_library_search: async (input, context = {}) => {
      if (typeof input.searchTerms !== "string" || !input.searchTerms.trim() || input.searchTerms.length > 100) throw new TypeError("searchTerms must contain 1–100 characters.");
      if (typeof input.country !== "string" || !countryAllowlist.has(input.country)) throw new Error("The requested country is not allowlisted.");
      const adType = input.adType ?? "ALL";
      const mediaType = input.mediaType ?? "ALL";
      const limit = input.limit ?? MAX_ADS_PER_PAGE;
      if (!ALLOWED_AD_TYPES.has(adType)) throw new TypeError("Unsupported Ad Library adType.");
      if (!ALLOWED_MEDIA_TYPES.has(mediaType)) throw new TypeError("Unsupported Ad Library mediaType.");
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ADS_PER_PAGE) throw new RangeError("limit must be between 1 and 4.");
      const afterCursor = input.afterCursor;
      if (afterCursor !== undefined && (typeof afterCursor !== "string" || !/^[A-Za-z0-9_+/=-]{1,2048}$/.test(afterCursor))) throw new TypeError("afterCursor must be a valid bounded Meta pagination cursor.");
      if (context.signal?.aborted) throw context.signal.reason ?? new Error("Operation aborted.");
      const url = new URL(`${GRAPH_HOST}/${apiVersion}/ads_archive`);
      url.searchParams.set("search_terms", input.searchTerms.trim());
      url.searchParams.set("ad_reached_countries", JSON.stringify([input.country]));
      url.searchParams.set("ad_type", adType);
      url.searchParams.set("ad_active_status", "ALL");
      url.searchParams.set("media_type", mediaType);
      url.searchParams.set("limit", String(limit));
      if (afterCursor !== undefined) url.searchParams.set("after", afterCursor);
      url.searchParams.set("fields", "id,page_name,ad_creative_bodies,ad_creative_link_titles,ad_creative_link_descriptions,ad_snapshot_url,ad_delivery_start_time,ad_delivery_stop_time,publisher_platforms");
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      const signal = context.signal ? AbortSignal.any([context.signal, timeoutSignal]) : timeoutSignal;
      let response;
      try {
        response = await fetchImpl(url, {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
          signal,
          redirect: "error",
        });
      } catch {
        if (context.signal?.aborted) throw context.signal.reason ?? new Error("Operation aborted.");
        if (timeoutSignal.aborted) throw new Error("Meta Ad Library request timed out.");
        throw new Error("Meta Ad Library request failed; network details were omitted.");
      }
      if (!response?.ok || typeof response.text !== "function") throw new Error("Meta Ad Library returned an unsuccessful response.");
      const payload = parseResponse(await response.text());
      const ads = payload.data.slice(0, limit).map((ad) => ({
        id: typeof ad.id === "string" ? ad.id : null,
        pageName: typeof ad.page_name === "string" ? ad.page_name.slice(0, 120) : null,
        creativeBodies: Array.isArray(ad.ad_creative_bodies) ? ad.ad_creative_bodies.filter((v) => typeof v === "string").slice(0, 1).map((v) => v.slice(0, 120)) : [],
        creativeTitles: Array.isArray(ad.ad_creative_link_titles) ? ad.ad_creative_link_titles.filter((v) => typeof v === "string").slice(0, 1).map((v) => v.slice(0, 120)) : [],
        creativeDescriptions: Array.isArray(ad.ad_creative_link_descriptions) ? ad.ad_creative_link_descriptions.filter((v) => typeof v === "string").slice(0, 1).map((v) => v.slice(0, 120)) : [],
        snapshotUrl: typeof ad.ad_snapshot_url === "string" ? ad.ad_snapshot_url.slice(0, 240) : null,
        deliveryStart: typeof ad.ad_delivery_start_time === "string" ? ad.ad_delivery_start_time : null,
        deliveryStop: typeof ad.ad_delivery_stop_time === "string" ? ad.ad_delivery_stop_time : null,
        publisherPlatforms: Array.isArray(ad.publisher_platforms) ? ad.publisher_platforms.filter((v) => typeof v === "string").slice(0, 8) : [],
      }));
      return {
        source: "meta_ad_library",
        apiVersion,
        searchTerms: input.searchTerms.trim(),
        country: input.country,
        adType,
        mediaType,
        retrievedAt: new Date().toISOString(),
        ads,
        returned: ads.length,
        hasMore: Boolean(payload.paging?.next),
        ...(typeof payload.paging?.cursors?.after === "string" ? { nextCursor: payload.paging.cursors.after } : {}),
        evidenceNote: "Arquivo público de anúncios; presença, duração e conteúdo não comprovam gasto, conversões ou rentabilidade.",
      };
    },
  });
}

export function createMetaAdLibraryHandlersFromEnvironment(environment = process.env, options = {}) {
  const accessToken = environment.VOEGO_META_AD_LIBRARY_ACCESS_TOKEN;
  const apiVersion = environment.VOEGO_META_GRAPH_API_VERSION;
  const rawCountries = environment.VOEGO_META_AD_LIBRARY_COUNTRIES_JSON;
  if (!accessToken || !apiVersion || !rawCountries || rawCountries.length > 1_000) return undefined;
  let allowedCountries;
  try { allowedCountries = JSON.parse(rawCountries); } catch { return undefined; }
  try { return createMetaAdLibraryHandlers({ accessToken, apiVersion, allowedCountries, ...options }); } catch { return undefined; }
}
