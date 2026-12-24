import { randomUUID } from "node:crypto";
import { normalizeTravelInventorySnapshot } from "./travel-inventory-contract.mjs";

const API_BASE = "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search";
const CREATE_URL = API_BASE + "/create";
const AUTOSUGGEST_URL = "https://partners.api.skyscanner.net/apiservices/v3/autosuggest/flights";
const REFRESH_BASE = "https://partners.api.skyscanner.net/apiservices/v3/flights/live/itineraryrefresh";
const MAX_REFRESH_POLL_ATTEMPTS = 8;
const SEARCH_SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_POLL_ATTEMPTS = 8;
const MAX_RESPONSE_BYTES = 2_000_000;
const CABIN_CLASSES = new Set([
  "CABIN_CLASS_ECONOMY",
  "CABIN_CLASS_PREMIUM_ECONOMY",
  "CABIN_CLASS_BUSINESS",
  "CABIN_CLASS_FIRST",
]);

export class SkyscannerApiError extends Error {
  constructor(message, status, requestId) {
    super(message);
    this.name = "SkyscannerApiError";
    this.status = status;
    this.requestId = requestId;
  }
}

function safeText(value, name, max = 100) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new TypeError(name + " must be a non-empty safe string.");
  }
  return value.trim();
}

function calendarDate(value, name) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new TypeError(name + " must use YYYY-MM-DD.");
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new RangeError(name + " must be a real calendar date.");
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function validateSearch(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Search input must be an object.");
  const allowed = ["originIata", "destinationIata", "originEntityId", "destinationEntityId", "outboundDate", "inboundDate", "adults", "childrenAges", "cabinClass", "market", "locale", "currency", "nearbyAirports"];
  if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("Search input contains unsupported fields.");
  const originIata = input.originIata === undefined ? null : safeText(input.originIata, "originIata", 3).toUpperCase();
  const destinationIata = input.destinationIata === undefined ? null : safeText(input.destinationIata, "destinationIata", 3).toUpperCase();
  const originEntityId = input.originEntityId === undefined ? null : safeText(input.originEntityId, "originEntityId", 32);
  const destinationEntityId = input.destinationEntityId === undefined ? null : safeText(input.destinationEntityId, "destinationEntityId", 32);
  if (Boolean(originIata) === Boolean(originEntityId) || Boolean(destinationIata) === Boolean(destinationEntityId)) {
    throw new TypeError("Provide exactly one IATA code or Skyscanner entity ID for each location.");
  }
  if ((originIata && !/^[A-Z]{3}$/.test(originIata)) || (destinationIata && !/^[A-Z]{3}$/.test(destinationIata))) {
    throw new RangeError("IATA codes must contain exactly three letters.");
  }
  if ((originEntityId && !/^\d{1,32}$/.test(originEntityId)) || (destinationEntityId && !/^\d{1,32}$/.test(destinationEntityId))) {
    throw new RangeError("Skyscanner entity IDs must contain only digits.");
  }
  const origin = originIata || originEntityId;
  const destination = destinationIata || destinationEntityId;
  if (origin === destination) throw new RangeError("Origin and destination must be different locations.");
  const outbound = calendarDate(input.outboundDate, "outboundDate");
  const inbound = input.inboundDate === undefined ? null : calendarDate(input.inboundDate, "inboundDate");
  if (inbound && Date.UTC(inbound.year, inbound.month - 1, inbound.day) < Date.UTC(outbound.year, outbound.month - 1, outbound.day)) {
    throw new RangeError("inboundDate cannot be before outboundDate.");
  }
  const adults = input.adults ?? 1;
  if (!Number.isInteger(adults) || adults < 1 || adults > 9) throw new RangeError("adults must be between 1 and 9.");
  const childrenAges = input.childrenAges ?? [];
  if (!Array.isArray(childrenAges) || childrenAges.length > 8 || childrenAges.some((age) => !Number.isInteger(age) || age < 0 || age > 17)) {
    throw new RangeError("childrenAges must contain up to eight integer ages from 0 to 17.");
  }
  const cabinClass = input.cabinClass ?? "CABIN_CLASS_ECONOMY";
  if (!CABIN_CLASSES.has(cabinClass)) throw new RangeError("Unsupported cabinClass.");
  const market = safeText(input.market ?? "BR", "market", 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(market)) throw new RangeError("market must be a two-letter market code.");
  const locale = safeText(input.locale ?? "pt-BR", "locale", 5);
  if (!/^[a-z]{2}-[A-Z]{2}$/.test(locale)) throw new RangeError("locale must use language-REGION format.");
  const currency = safeText(input.currency ?? "BRL", "currency", 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new RangeError("currency must be a three-letter ISO code.");
  if (input.nearbyAirports !== undefined && typeof input.nearbyAirports !== "boolean") throw new TypeError("nearbyAirports must be boolean.");

  const originPlaceId = originEntityId ? { entityId: originEntityId } : { iata: originIata };
  const destinationPlaceId = destinationEntityId ? { entityId: destinationEntityId } : { iata: destinationIata };
  const queryLegs = [{ originPlaceId, destinationPlaceId, date: outbound }];
  if (inbound) queryLegs.push({ originPlaceId: destinationPlaceId, destinationPlaceId: originPlaceId, date: inbound });
  return {
    market, locale, currency, queryLegs, adults, childrenAges: [...childrenAges],
    cabinClass, nearbyAirports: input.nearbyAirports ?? false,
    origin, destination, originIata, destinationIata, originEntityId, destinationEntityId, outboundDate: input.outboundDate, inboundDate: input.inboundDate ?? null,
  };
}

function amountToNumber(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function localAirportDateTime(value) {
  if (!value || typeof value !== "object") return null;
  const { year, month, day, hour = 0, minute = 0, second = 0 } = value;
  if (![year, month, day, hour, minute, second].every(Number.isInteger)) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day ||
      date.getUTCHours() !== hour || date.getUTCMinutes() !== minute || date.getUTCSeconds() !== second) return null;
  return String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" +
    String(day).padStart(2, "0") + "T" + String(hour).padStart(2, "0") + ":" +
    String(minute).padStart(2, "0") + ":" + String(second).padStart(2, "0");
}

function buildFlightDetails(itinerary, content) {
  const legs = (itinerary?.legIds || []).map((id) => content?.legs?.[id]).filter(Boolean);
  if (legs.length === 0) return null;
  const places = content?.places || {};
  const carriers = content?.carriers || {};
  const placeLabel = (id) => {
    const place = places[id];
    return typeof place?.iata === "string" && place.iata ? place.iata
      : typeof place?.name === "string" && place.name ? place.name : null;
  };
  const carrierName = (id) => typeof carriers[id]?.name === "string" && carriers[id].name
    ? carriers[id].name : null;
  return {
    legs: legs.slice(0, 4).map((leg) => {
      const segments = (Array.isArray(leg.segmentIds) ? leg.segmentIds : [])
        .map((id) => content?.segments?.[id])
        .filter(Boolean)
        .slice(0, 10);
      const carrierNames = [...new Set((Array.isArray(leg.marketingCarrierIds) ? leg.marketingCarrierIds : [])
        .map(carrierName).filter(Boolean))].slice(0, 8);
      return {
        origin: placeLabel(leg.originPlaceId),
        destination: placeLabel(leg.destinationPlaceId),
        departureLocal: localAirportDateTime(leg.departureDateTime),
        arrivalLocal: localAirportDateTime(leg.arrivalDateTime),
        durationMinutes: Number.isInteger(leg.durationInMinutes) && leg.durationInMinutes >= 0 ? leg.durationInMinutes : null,
        stopCount: Number.isInteger(leg.stopCount) && leg.stopCount >= 0 ? leg.stopCount : null,
        carriers: carrierNames,
        segments: segments.map((segment) => ({
          flightNumber: typeof segment.marketingFlightNumber === "string" ? segment.marketingFlightNumber.slice(0, 24) : null,
          carrier: carrierName(segment.marketingCarrierId),
          origin: placeLabel(segment.originPlaceId),
          destination: placeLabel(segment.destinationPlaceId),
          departureLocal: localAirportDateTime(segment.departureDateTime),
          arrivalLocal: localAirportDateTime(segment.arrivalDateTime),
          durationMinutes: Number.isInteger(segment.durationInMinutes) && segment.durationInMinutes >= 0 ? segment.durationInMinutes : null,
        })),
      };
    }),
  };
}

function titleFor(itinerary, content, query) {
  const legs = (itinerary.legIds || []).map((id) => content.legs?.[id]).filter(Boolean);
  const first = legs[0];
  const last = legs[legs.length - 1];
  const places = content.places || {};
  const carriers = content.carriers || {};
  const origin = places[first?.originPlaceId]?.iata || query.origin;
  const destination = places[first?.destinationPlaceId]?.iata || query.destination;
  const carrierIds = [...new Set(legs.flatMap((leg) => leg.marketingCarrierIds || []))];
  const names = carrierIds.map((id) => carriers[id]?.name).filter(Boolean);
  const route = origin + " → " + destination;
  return route + (names.length ? " · " + names.slice(0, 2).join(" / ") : "") +
    (query.inboundDate ? " · ida e volta" : " · só ida");
}

function normalizeResults(payload, query, sessionToken, now, searchRef = null) {
  const content = payload?.content?.results;
  const itineraries = content?.itineraries;
  const items = [];
  if (itineraries && typeof itineraries === "object" && !Array.isArray(itineraries)) {
    for (const [id, itinerary] of Object.entries(itineraries)) {
      if (!id || !itinerary || !Array.isArray(itinerary.pricingOptions)) continue;
      const options = itinerary.pricingOptions
        .map((option) => {
          const price = amountToNumber(option?.price?.amount);
          const links = Array.isArray(option?.items) ? option.items : [];
          const deepLink = links
            .map((entry) => safeHttpsDeepLink(entry?.deepLink))
            .find(Boolean);
          return { price, deepLink: deepLink || null };
        })
        .filter((option) => option.deepLink)
        .sort((a, b) => (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY));
      const best = options[0];
      if (!best) continue;
      const flightDetails = buildFlightDetails(itinerary, content);
      items.push({
        id: "skyscanner-" + id,
        title: titleFor(itinerary, content, query),
        price: { amount: best.price, currency: query.currency },
        availability: best.price === null ? "unknown" : "available",
        deepLink: best.deepLink,
        ...(flightDetails ? { flightDetails } : {}),
      });
      if (items.length >= 30) break;
    }
  }
  items.sort((left, right) => {
    const leftPrice = left.price.amount ?? Number.POSITIVE_INFINITY;
    const rightPrice = right.price.amount ?? Number.POSITIVE_INFINITY;
    if (leftPrice !== rightPrice) return leftPrice - rightPrice;
    const metric = (item, field) => {
      const legs = item.flightDetails?.legs || [];
      if (legs.length === 0 || legs.some((leg) => leg[field] === null)) return Number.POSITIVE_INFINITY;
      return legs.reduce((total, leg) => total + leg[field], 0);
    };
    const compareMetric = (leftValue, rightValue) => leftValue === rightValue ? 0 : leftValue < rightValue ? -1 : 1;
    const stopDifference = compareMetric(metric(left, "stopCount"), metric(right, "stopCount"));
    if (stopDifference !== 0) return stopDifference;
    const durationDifference = compareMetric(metric(left, "durationMinutes"), metric(right, "durationMinutes"));
    if (durationDifference !== 0) return durationDifference;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  const status = payload?.status === "RESULT_STATUS_COMPLETE" ? "complete"
    : payload?.status === "RESULT_STATUS_FAILED" ? "failed" : "running";
  const snapshot = normalizeTravelInventorySnapshot({
    searchType: "flights",
    currency: query.currency,
    source: {
      kind: "supplier_api",
      providerId: "skyscanner",
      providerName: "Skyscanner",
      retrievedAt: new Date(now()).toISOString(),
      sourceUrl: "https://developers.skyscanner.net/api/flights-live-pricing",
    },
    items,
  }, { now: now() });
  return { status, snapshot, sessionToken, ...(searchRef ? { searchRef } : {}) };
}

function safeHttpsDeepLink(value) {
  if (typeof value !== "string" || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || !hostname || url.username || url.password) return null;
  if (!hostname.includes(".") || hostname === "localhost" || hostname.endsWith(".localhost") ||
      hostname.endsWith(".local") || hostname.endsWith(".internal") ||
      /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.startsWith("[")) {
    return null;
  }
  return url.href;
}

function responseHeader(response, name) {
  return response.headers?.get?.(name) || undefined;
}

export function createSkyscannerFlightsClient({
  apiKey = process.env.SKYSCANNER_API_KEY,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 30_000,
} = {}) {
  if (typeof apiKey !== "string" || !apiKey.trim()) throw new TypeError("SKYSCANNER_API_KEY is required.");
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 120_000) {
    throw new RangeError("timeoutMs must be between 1000 and 120000.");
  }

  const searchSessions = new Map();

  function rememberItineraries(searchRef, payload) {
    const session = searchSessions.get(searchRef);
    if (!session) return;
    const itineraries = payload?.content?.results?.itineraries;
    if (!itineraries || typeof itineraries !== "object" || Array.isArray(itineraries)) return;
    for (const id of Object.keys(itineraries)) {
      if (typeof id === "string" && id.length > 0 && id.length <= 128) session.itineraryIds.set("skyscanner-" + id, id);
    }
  }

  async function request(url, body, signal, method = "POST") {
    if (signal !== undefined && !(signal instanceof AbortSignal)) {
      throw new TypeError("signal must be an AbortSignal.");
    }
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const response = await fetchImpl(url, {
      method,
      headers: { "content-type": "application/json", "x-api-key": apiKey },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: requestSignal,
    });
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) throw new SkyscannerApiError("Skyscanner returned an oversized response.", response.status);
    let payload = null;
    try { payload = text ? JSON.parse(text) : null; } catch {
      throw new SkyscannerApiError("Skyscanner returned an invalid JSON response.", response.status);
    }
    if (!response.ok) {
      throw new SkyscannerApiError("Skyscanner API request failed with HTTP " + response.status + ".", response.status, responseHeader(response, "x-request-id"));
    }
    return payload;
  }

  return Object.freeze({
    async suggestPlaces(input = {}, { signal } = {}) {
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Autosuggest input must be an object.");
      const allowed = ["searchTerm", "market", "locale", "isDestination", "limit"];
      if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("Autosuggest input contains unsupported fields.");
      const searchTerm = safeText(input.searchTerm, "searchTerm", 100);
      if (searchTerm.length < 2) throw new RangeError("searchTerm must contain at least two characters.");
      const market = safeText(input.market ?? "BR", "market", 2).toUpperCase();
      const locale = safeText(input.locale ?? "pt-BR", "locale", 5);
      if (!/^[A-Z]{2}$/.test(market)) throw new RangeError("market must be a two-letter market code.");
      if (!/^[a-z]{2}-[A-Z]{2}$/.test(locale)) throw new RangeError("locale must use language-REGION format.");
      const isDestination = input.isDestination ?? true;
      const limit = input.limit ?? 10;
      if (typeof isDestination !== "boolean") throw new TypeError("isDestination must be boolean.");
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new RangeError("limit must be between 1 and 20.");
      const payload = await request(AUTOSUGGEST_URL, {
        query: { market, locale, searchTerm, includedEntityTypes: ["PLACE_TYPE_CITY", "PLACE_TYPE_AIRPORT"] },
        limit,
        isDestination,
      }, signal);
      const suggestions = (Array.isArray(payload?.places) ? payload.places : [])
        .filter((place) => place && ["PLACE_TYPE_CITY", "PLACE_TYPE_AIRPORT"].includes(place.type) &&
          typeof place.entityId === "string" && /^\d{1,32}$/.test(place.entityId) &&
          typeof place.name === "string" && place.name.trim())
        .slice(0, limit)
        .map((place) => ({
          entityId: place.entityId,
          iataCode: typeof place.iataCode === "string" && /^[A-Za-z]{3}$/.test(place.iataCode) ? place.iataCode.toUpperCase() : null,
          name: place.name.slice(0, 160),
          cityName: typeof place.cityName === "string" ? place.cityName.slice(0, 120) : null,
          countryName: typeof place.countryName === "string" ? place.countryName.slice(0, 120) : null,
          hierarchy: typeof place.hierarchy === "string" ? place.hierarchy.slice(0, 240) : null,
          type: place.type,
        }));
      return { status: "suggestions_ready", provider: "Skyscanner", retrievedAt: new Date(now()).toISOString(), suggestions };
    },

    async createSearch(input, { signal } = {}) {
      const query = validateSearch(input);
      const { origin, destination, originIata, destinationIata, originEntityId, destinationEntityId, outboundDate, inboundDate, ...apiQuery } = query;
      const payload = await request(CREATE_URL, { query: apiQuery }, signal);
      if (typeof payload?.sessionToken !== "string" || !payload.sessionToken.trim()) {
        throw new SkyscannerApiError("Skyscanner did not return a search session token.", 502);
      }
      const searchRef = randomUUID();
      searchSessions.set(searchRef, {
        sessionToken: payload.sessionToken,
        itineraryIds: new Map(),
        currency: query.currency,
        expiresAt: now() + SEARCH_SESSION_TTL_MS,
      });
      rememberItineraries(searchRef, payload);
      return normalizeResults(payload, query, payload.sessionToken, now, searchRef);
    },

    async pollSearch(sessionToken, input, { signal, searchRef = null } = {}) {
      const token = safeText(sessionToken, "sessionToken", 4096);
      if (!/^[A-Za-z0-9_+/=-]+$/.test(token)) throw new TypeError("sessionToken contains unsupported characters.");
      const query = validateSearch(input);
      const payload = await request(API_BASE + "/poll/" + encodeURIComponent(token), undefined, signal);
      if (searchRef && searchSessions.has(searchRef)) rememberItineraries(searchRef, payload);
      return normalizeResults(payload, query, token, now, searchRef);
    },

    async refreshItinerary(input, { signal, maxPolls = MAX_REFRESH_POLL_ATTEMPTS, pollIntervalMs = 500, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Refresh input must be an object.");
      const allowed = ["searchRef", "itineraryId"];
      if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("Refresh input contains unsupported fields.");
      const searchRef = safeText(input.searchRef, "searchRef", 36);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(searchRef)) throw new TypeError("searchRef is invalid.");
      const itineraryId = safeText(input.itineraryId, "itineraryId", 140);
      const session = searchSessions.get(searchRef);
      if (!session || session.expiresAt <= now()) {
        searchSessions.delete(searchRef);
        throw new RangeError("Search reference is unknown or expired; run a new flight search.");
      }
      const providerItineraryId = session.itineraryIds.get(itineraryId);
      if (!providerItineraryId) throw new RangeError("Itinerary does not belong to this search session.");
      if (!Number.isInteger(maxPolls) || maxPolls < 0 || maxPolls > MAX_REFRESH_POLL_ATTEMPTS) throw new RangeError("maxPolls must be between 0 and 8.");
      if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 0 || pollIntervalMs > 5000) throw new RangeError("pollIntervalMs must be between 0 and 5000.");

      const createPayload = await request(
        REFRESH_BASE + "/create/" + encodeURIComponent(session.sessionToken),
        { itineraryId: providerItineraryId },
        signal,
      );
      const refreshToken = createPayload?.refreshSessionToken ?? createPayload?.refreshToken;
      if (typeof refreshToken !== "string" || !refreshToken.trim()) {
        throw new SkyscannerApiError("Skyscanner did not return a refresh session token.", 502);
      }

      let payload = createPayload;
      for (let attempt = 0; payload?.status !== "RESULT_STATUS_COMPLETE" && payload?.status !== "RESULT_STATUS_FAILED" && attempt < maxPolls; attempt += 1) {
        if (pollIntervalMs) await sleep(pollIntervalMs);
        payload = await request(
          REFRESH_BASE + "/poll/" + encodeURIComponent(safeText(refreshToken, "refreshSessionToken", 4096)),
          undefined,
          signal,
          "GET",
        );
      }
      const refreshedItineraries = payload?.content?.results?.itineraries;
      const refreshed = refreshedItineraries && typeof refreshedItineraries === "object"
        ? refreshedItineraries[providerItineraryId] ?? Object.values(refreshedItineraries)[0]
        : null;
      const prices = (Array.isArray(refreshed?.pricingOptions) ? refreshed.pricingOptions : [])
        .map((option) => {
          const amount = amountToNumber(option?.price?.amount);
          const item = (Array.isArray(option?.items) ? option.items : [])
            .find((entry) => typeof entry?.deepLink === "string" && /^https:\/\//i.test(entry.deepLink));
          if (amount === null || !item) return null;
          return {
            amount,
            currency: session.currency,
            unit: typeof option?.price?.unit === "string" ? option.price.unit : null,
            updateStatus: typeof option?.price?.updateStatus === "string" ? option.price.updateStatus : null,
            deepLink: item.deepLink,
          };
        })
        .filter(Boolean)
        .sort((left, right) => left.amount - right.amount)
        .slice(0, 10);
      const status = payload?.status === "RESULT_STATUS_COMPLETE" ? "complete"
        : payload?.status === "RESULT_STATUS_FAILED" ? "failed" : "running";
      return {
        status,
        provider: "Skyscanner",
        searchRef,
        itineraryId,
        retrievedAt: new Date(now()).toISOString(),
        prices,
        refreshComplete: status === "complete",
        liveAvailabilityVerified: false,
        bookingCreated: false,
        paymentTaken: false,
      };
    },

    async searchUntilComplete(input, { signal, maxPolls = MAX_POLL_ATTEMPTS, pollIntervalMs = 500, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
      if (!Number.isInteger(maxPolls) || maxPolls < 0 || maxPolls > MAX_POLL_ATTEMPTS) throw new RangeError("maxPolls must be between 0 and 8.");
      if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 0 || pollIntervalMs > 5000) throw new RangeError("pollIntervalMs must be between 0 and 5000.");
      let result = await this.createSearch(input, { signal });
      for (let attempt = 0; result.status === "running" && attempt < maxPolls; attempt += 1) {
        if (pollIntervalMs) await sleep(pollIntervalMs);
        result = await this.pollSearch(result.sessionToken, input, { signal, searchRef: result.searchRef });
      }
      return { ...result, pollingComplete: result.status === "complete", pollLimitReached: result.status === "running" };
    },
  });
}

export const skyscannerFlightsConfig = Object.freeze({
  providerId: "skyscanner",
  apiBase: API_BASE,
  createEndpoint: CREATE_URL,
  autosuggestEndpoint: AUTOSUGGEST_URL,
  refreshBase: REFRESH_BASE,
  maxRefreshPollAttempts: MAX_REFRESH_POLL_ATTEMPTS,
  maxPollAttempts: MAX_POLL_ATTEMPTS,
  maxResponseBytes: MAX_RESPONSE_BYTES,
});
