const BASE_URL = "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search";
const MAX_LEGS = 6;
const MAX_RESPONSE_BYTES = 2_000_000;
const CABIN_CLASSES = new Set(["CABIN_CLASS_ECONOMY", "CABIN_CLASS_PREMIUM_ECONOMY", "CABIN_CLASS_BUSINESS", "CABIN_CLASS_FIRST"]);

function safeString(value, name, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new TypeError(`${name} must be a non-empty safe string of at most ${max} characters.`);
  }
  return value.trim();
}

function validateIataPlace(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== 1 || typeof value.iata !== "string" || !/^[A-Z]{3}$/.test(value.iata)) {
    throw new TypeError(`${name} must contain one valid three-letter IATA code.`);
  }
  return { iata: value.iata };
}

function validateDate(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !["year", "month", "day"].includes(key)) ||
      !Number.isInteger(value.year) || value.year < 2024 || value.year > 2100 ||
      !Number.isInteger(value.month) || value.month < 1 || value.month > 12 ||
      !Number.isInteger(value.day) || value.day < 1 || value.day > 31) {
    throw new TypeError(`${name} must contain a valid calendar year, month and day.`);
  }
  const date = new Date(Date.UTC(value.year, value.month - 1, value.day));
  if (date.getUTCFullYear() !== value.year || date.getUTCMonth() !== value.month - 1 || date.getUTCDate() !== value.day) {
    throw new RangeError(`${name} is not a real calendar date.`);
  }
  return { year: value.year, month: value.month, day: value.day };
}

export function validateSkyscannerQuery(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("A Skyscanner query object is required.");
  const allowed = ["market", "locale", "currency", "queryLegs", "adults", "cabinClass"];
  if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("Skyscanner query contains unsupported fields.");
  if (typeof input.market !== "string" || !/^[A-Z]{2}$/.test(input.market)) throw new TypeError("market must be an ISO two-letter uppercase code.");
  if (typeof input.locale !== "string" || !/^[a-z]{2}-[A-Z]{2}$/.test(input.locale)) throw new TypeError("locale must be a BCP 47 language-country code.");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency)) throw new TypeError("currency must be an ISO three-letter uppercase code.");
  if (!Array.isArray(input.queryLegs) || input.queryLegs.length < 1 || input.queryLegs.length > MAX_LEGS) {
    throw new RangeError(`queryLegs must contain between 1 and ${MAX_LEGS} legs.`);
  }
  if (!Number.isInteger(input.adults) || input.adults < 1 || input.adults > 9) throw new RangeError("adults must be between 1 and 9.");
  if (input.cabinClass !== undefined && !CABIN_CLASSES.has(input.cabinClass)) throw new TypeError("Unsupported cabinClass.");
  const queryLegs = input.queryLegs.map((leg, index) => {
    if (!leg || typeof leg !== "object" || Array.isArray(leg) ||
        Object.keys(leg).some((key) => !["originPlaceId", "destinationPlaceId", "date"].includes(key)) ||
        !Object.hasOwn(leg, "originPlaceId") || !Object.hasOwn(leg, "destinationPlaceId") || !Object.hasOwn(leg, "date")) {
      throw new TypeError(`queryLegs[${index}] must contain originPlaceId, destinationPlaceId and date only.`);
    }
    return {
      originPlaceId: validateIataPlace(leg.originPlaceId, `queryLegs[${index}].originPlaceId`),
      destinationPlaceId: validateIataPlace(leg.destinationPlaceId, `queryLegs[${index}].destinationPlaceId`),
      date: validateDate(leg.date, `queryLegs[${index}].date`),
    };
  });
  return {
    market: input.market,
    locale: input.locale,
    currency: input.currency,
    queryLegs,
    adults: input.adults,
    cabinClass: input.cabinClass || "CABIN_CLASS_ECONOMY",
  };
}

async function readJson(response) {
  const raw = await response.text();
  if (raw.length > MAX_RESPONSE_BYTES) throw new RangeError("Skyscanner response exceeded the 2 MB safety limit.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("Skyscanner returned an invalid JSON response.");
  }
}

export function createSkyscannerFlightClient(options = {}) {
  const {
    apiKey = process.env.SKYSCANNER_API_KEY,
    allowExternalCalls = false,
    fetchImpl = globalThis.fetch,
    timeoutMs = 15_000,
  } = options;
  if (typeof fetchImpl !== "function") throw new TypeError("A Fetch-compatible implementation is required.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30_000) throw new RangeError("timeoutMs must be between 1000 and 30000.");
  if (apiKey !== undefined && (typeof apiKey !== "string" || apiKey.trim().length < 8 || apiKey.length > 512)) {
    throw new TypeError("SKYSCANNER_API_KEY is invalid.");
  }

  async function request(path, body, signal) {
    if (!allowExternalCalls) throw new Error("External Skyscanner calls are disabled. Explicit connector approval is required.");
    if (typeof apiKey !== "string" || !apiKey.trim()) throw new Error("SKYSCANNER_API_KEY is not configured.");
    if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    let response;
    try {
      response = await fetchImpl(`${BASE_URL}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: combinedSignal,
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? new Error("Operation aborted.");
      if (timeoutSignal.aborted) throw new Error("Skyscanner API request timed out.");
      if (error?.name === "AbortError") throw new Error("Skyscanner API request was aborted.");
      throw new Error("Skyscanner API request failed before a response was received.");
    }
    if (!response.ok) {
      const requestId = response.headers?.get?.("x-correlation-id");
      throw new Error(`Skyscanner API request failed with HTTP ${response.status}${requestId ? ` (request id: ${requestId})` : ""}.`);
    }
    return readJson(response);
  }

  return Object.freeze({
    async createSearch(query, { signal } = {}) {
      const validatedQuery = validateSkyscannerQuery(query);
      const payload = await request("/create", { query: validatedQuery }, signal);
      if (!payload || typeof payload.sessionToken !== "string" || payload.sessionToken.length < 8 || payload.sessionToken.length > 256) {
        throw new Error("Skyscanner did not return a valid search session.");
      }
      return {
        provider: "skyscanner",
        status: typeof payload.status === "string" ? payload.status : "unknown",
        sessionToken: payload.sessionToken,
        results: payload,
        requestId: payload.requestId || null,
      };
    },
    async pollSearch(sessionToken, { signal } = {}) {
      const token = safeString(sessionToken, "sessionToken", 256);
      if (!/^[A-Za-z0-9_-]{8,256}$/.test(token)) throw new TypeError("sessionToken has an invalid format.");
      const payload = await request(`/poll/${encodeURIComponent(token)}`, undefined, signal);
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Skyscanner returned an invalid polling payload.");
      return {
        provider: "skyscanner",
        status: typeof payload.status === "string" ? payload.status : "unknown",
        results: payload,
        requestId: payload.requestId || null,
      };
    },
  });
}

export function createSkyscannerFlightClientFromEnvironment(environment = process.env, options = {}) {
  if (typeof environment.SKYSCANNER_API_KEY !== "string" || !environment.SKYSCANNER_API_KEY.trim()) return null;
  return createSkyscannerFlightClient({
    ...options,
    apiKey: environment.SKYSCANNER_API_KEY,
    allowExternalCalls: environment.VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS === "true",
  });
}

export const skyscannerFlightDefaults = Object.freeze({
  apiBaseUrl: BASE_URL,
  maxLegs: MAX_LEGS,
  maxResponseBytes: MAX_RESPONSE_BYTES,
  timeoutMs: 15_000,
});
