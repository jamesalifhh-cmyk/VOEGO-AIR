const DEFAULT_MIN_INTERVAL_MS = 1_000;
const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
const MAX_GEOCODE_RESULTS = 5;
const MAX_RESPONSE_BYTES = 64 * 1024;

function validateEndpoint(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError(`${name} must be a valid absolute URL.`); }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new TypeError(`${name} must use HTTPS (HTTP is allowed only for localhost).`);
  }
  if (url.username || url.password || url.hash || url.search) throw new TypeError(`${name} must not contain credentials, query parameters or a fragment.`);
  return url;
}

function validateCoordinates(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !Number.isFinite(value.lat) || value.lat < -90 || value.lat > 90 ||
      !Number.isFinite(value.lon) || value.lon < -180 || value.lon > 180) {
    throw new TypeError(`${name} must contain valid latitude and longitude coordinates.`);
  }
}

function wait(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new Error("Request aborted."));
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error("Request aborted."));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function createRateLimitedFetch({ fetchImpl, userAgent, minRequestIntervalMs, now }) {
  let nextRequestAt = 0;
  return async (url, options = {}) => {
    const delay = Math.max(0, nextRequestAt - now());
    nextRequestAt = Math.max(now(), nextRequestAt) + minRequestIntervalMs;
    await wait(delay, options.signal);
    const headers = new Headers(options.headers ?? {});
    headers.set("User-Agent", userAgent);
    headers.set("Accept", "application/json");
    return fetchImpl(url, { ...options, headers, redirect: "error" });
  };
}

async function readJson(response, provider) {
  if (!response || !response.ok) {
    const status = response?.status ?? "unknown";
    throw new Error(`${provider} request failed (HTTP ${status}).`);
  }
  const declaredLength = Number(response.headers?.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) throw new RangeError(`${provider} response exceeds the 64 KiB limit.`);
  let body;
  try { body = await response.text(); } catch { throw new Error(`${provider} response could not be read.`); }
  if (Buffer.byteLength(body, "utf8") > MAX_RESPONSE_BYTES) throw new RangeError(`${provider} response exceeds the 64 KiB limit.`);
  try { return JSON.parse(body); } catch { throw new Error(`${provider} returned invalid JSON.`); }
}

export function createOpenStreetMapHandlers({
  geocodingUrl,
  routingUrl,
  userAgent,
  fetchImpl = globalThis.fetch,
  minRequestIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  now = Date.now,
} = {}) {
  const geocodeEndpoint = validateEndpoint(geocodingUrl, "geocodingUrl");
  const routeEndpoint = validateEndpoint(routingUrl, "routingUrl");
  if (typeof userAgent !== "string" || userAgent.trim().length < 8 || userAgent.length > 200 || /[\r\n]/.test(userAgent) || !(/@/.test(userAgent) || /https?:\/\//i.test(userAgent))) {
    throw new TypeError("userAgent must identify this application and include a contact email or URL.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");
  if (!Number.isInteger(minRequestIntervalMs) || minRequestIntervalMs < 0 || minRequestIntervalMs > 60_000) {
    throw new RangeError("minRequestIntervalMs must be between 0 and 60000.");
  }
  if (!Number.isInteger(cacheTtlMs) || cacheTtlMs < 0 || cacheTtlMs > 86_400_000) {
    throw new RangeError("cacheTtlMs must be between 0 and 86400000.");
  }

  const request = createRateLimitedFetch({ fetchImpl, userAgent: userAgent.trim(), minRequestIntervalMs, now });
  const cache = new Map();

  return Object.freeze({
    osm_geocode: async ({ query }, { signal } = {}) => {
      if (typeof query !== "string" || query.trim().length < 2 || query.length > 200) {
        throw new TypeError("query must contain between 2 and 200 characters.");
      }
      const normalized = query.trim();
      const key = normalized.toLocaleLowerCase("en");
      const cached = cache.get(key);
      if (cached && cached.expiresAt > now()) return cached.value.map((item) => ({ ...item }));
      const url = new URL(geocodeEndpoint);
      url.searchParams.set("q", normalized);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("limit", String(MAX_GEOCODE_RESULTS));
      const payload = await readJson(await request(url, { signal }), "OpenStreetMap geocoding");
      if (!Array.isArray(payload)) throw new Error("OpenStreetMap geocoding returned an unexpected response.");
      const results = payload.slice(0, MAX_GEOCODE_RESULTS).map((item) => {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180 || typeof item.display_name !== "string") {
          throw new Error("OpenStreetMap geocoding returned an invalid place candidate.");
        }
        return { lat, lon, displayName: item.display_name.slice(0, 500), type: typeof item.type === "string" ? item.type.slice(0, 80) : "place" };
      });
      cache.set(key, { value: results, expiresAt: now() + cacheTtlMs });
      return results;
    },

    osm_route: async ({ start, end, profile }, { signal } = {}) => {
      validateCoordinates(start, "start");
      validateCoordinates(end, "end");
      if (!["car", "bike", "foot"].includes(profile)) {
        throw new TypeError("profile must be car, bike or foot.");
      }
      const url = new URL(routeEndpoint.toString().replace(/\/$/, "") + `/route/v1/${profile}/${start.lon},${start.lat};${end.lon},${end.lat}`);
      url.searchParams.set("overview", "false");
      url.searchParams.set("steps", "false");
      const payload = await readJson(await request(url, { signal }), "OpenStreetMap routing");
      const route = Array.isArray(payload?.routes) ? payload.routes[0] : undefined;
      if (payload?.code !== "Ok" || !route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
        throw new Error("OpenStreetMap routing could not calculate this route.");
      }
      return {
        profile,
        distanceMeters: route.distance,
        durationSeconds: route.duration,
        attribution: "Map data © OpenStreetMap contributors; routing supplied by the configured routing service.",
      };
    },
  });
}

export function createOpenStreetMapHandlersFromEnvironment(environment = process.env, options = {}) {
  const geocodingUrl = environment.VOEGO_OSM_NOMINATIM_URL;
  const routingUrl = environment.VOEGO_OSM_ROUTING_URL;
  const userAgent = environment.VOEGO_OSM_USER_AGENT;
  if (![geocodingUrl, routingUrl, userAgent].some(Boolean)) return undefined;
  if (![geocodingUrl, routingUrl, userAgent].every((value) => typeof value === "string" && value.trim())) {
    throw new Error("OpenStreetMap is disabled: configure VOEGO_OSM_NOMINATIM_URL, VOEGO_OSM_ROUTING_URL and VOEGO_OSM_USER_AGENT together.");
  }
  return createOpenStreetMapHandlers({ ...options, geocodingUrl, routingUrl, userAgent });
}
