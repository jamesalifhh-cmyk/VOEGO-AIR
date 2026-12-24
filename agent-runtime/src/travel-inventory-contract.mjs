const TYPES = new Set(["flights", "stays", "experiences", "cars"]);
const AVAILABILITY = new Set(["available", "limited", "sold_out", "unknown"]);
const KINDS = new Set(["supplier_api", "manual_import", "mock"]);
const CURRENCY = /^[A-Z]{3}$/;
const MAX_ITEMS = 30;
const DEFAULT_STALE_MS = 900_000;

function record(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${name} must be an object.`);
  return value;
}
function keys(value, allowed, required, name) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw new TypeError(`${name} contains unsupported fields.`);
  if (required.some((key) => !Object.hasOwn(value, key))) throw new TypeError(`${name} is missing required fields.`);
}
function string(value, name, max = 180) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new TypeError(`${name} must be a non-empty safe string of at most ${max} characters.`);
  return value.trim();
}
function utc(value, name) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) throw new TypeError(`${name} must be an ISO 8601 UTC timestamp.`);
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new RangeError(`${name} must be a real UTC timestamp.`);
  return ms;
}
function https(value, name) {
  let url;
  try { url = new URL(string(value, name, 2048)); } catch { throw new TypeError(`${name} must be a valid HTTPS URL.`); }
  if (url.protocol !== "https:" || url.username || url.password) throw new TypeError(`${name} must be HTTPS and contain no credentials.`);
  return url.toString();
}

export function normalizeTravelInventorySnapshot(input, { now = Date.now(), staleAfterMs = DEFAULT_STALE_MS } = {}) {
  record(input, "snapshot");
  keys(input, ["searchType", "currency", "source", "items"], ["searchType", "currency", "source", "items"], "snapshot");
  if (!TYPES.has(input.searchType)) throw new RangeError("Unsupported travel search type.");
  if (typeof input.currency !== "string" || !CURRENCY.test(input.currency)) throw new TypeError("currency must be an uppercase three-letter ISO code.");
  if (!Number.isFinite(now) || !Number.isFinite(staleAfterMs) || staleAfterMs < 1 || staleAfterMs > 86_400_000) throw new RangeError("staleAfterMs must be between 1 ms and 24 hours.");

  const source = record(input.source, "source");
  keys(source, ["kind", "providerId", "providerName", "retrievedAt", "sourceUrl", "requestId"], ["kind", "providerId", "providerName", "retrievedAt"], "source");
  if (!KINDS.has(source.kind)) throw new TypeError("Unsupported source kind.");
  const providerId = string(source.providerId, "source.providerId", 64);
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(providerId)) throw new TypeError("providerId must be a lowercase safe identifier.");
  const retrievedAtMs = utc(source.retrievedAt, "source.retrievedAt");
  if (retrievedAtMs > now + 60_000) throw new RangeError("retrievedAt cannot be more than one minute in the future.");
  if (source.kind === "supplier_api" && !source.sourceUrl) throw new TypeError("supplier_api requires sourceUrl provenance.");
  const normalizedSource = {
    kind: source.kind,
    providerId,
    providerName: string(source.providerName, "source.providerName", 100),
    retrievedAt: new Date(retrievedAtMs).toISOString(),
    ...(source.sourceUrl === undefined ? {} : { sourceUrl: https(source.sourceUrl, "source.sourceUrl") }),
    ...(source.requestId === undefined ? {} : { requestId: string(source.requestId, "source.requestId", 128) }),
  };

  if (!Array.isArray(input.items) || input.items.length > MAX_ITEMS) throw new RangeError(`items must contain at most ${MAX_ITEMS} entries.`);
  const ids = new Set();
  const items = input.items.map((raw, index) => {
    const name = `items[${index}]`;
    record(raw, name);
    keys(raw, ["id", "title", "price", "availability", "deepLink", "refundable", "cancellationSummary"], ["id", "title", "price", "availability", "deepLink"], name);
    const id = string(raw.id, `${name}.id`, 128);
    if (ids.has(id)) throw new TypeError("Inventory item IDs must be unique.");
    ids.add(id);
    if (!AVAILABILITY.has(raw.availability)) throw new TypeError(`${name}.availability is unsupported.`);
    const price = record(raw.price, `${name}.price`);
    keys(price, ["amount", "currency"], ["amount", "currency"], `${name}.price`);
    if (price.amount !== null && (typeof price.amount !== "number" || !Number.isFinite(price.amount) || price.amount < 0)) throw new TypeError(`${name}.price.amount must be null or non-negative.`);
    if (price.currency !== input.currency) throw new TypeError(`${name}.price.currency must match snapshot currency.`);
    if (price.amount === null && raw.availability === "available") throw new TypeError(`${name} cannot claim availability without a quoted price.`);
    if (raw.refundable !== undefined && raw.refundable !== null && typeof raw.refundable !== "boolean") throw new TypeError(`${name}.refundable must be boolean or null.`);
    return Object.freeze({
      id,
      title: string(raw.title, `${name}.title`, 240),
      price: Object.freeze({ amount: price.amount, currency: input.currency }),
      availability: raw.availability,
      deepLink: https(raw.deepLink, `${name}.deepLink`),
      refundable: raw.refundable ?? null,
      ...(raw.cancellationSummary === undefined ? {} : { cancellationSummary: string(raw.cancellationSummary, `${name}.cancellationSummary`, 500) }),
    });
  });
  const ageMs = Math.max(0, now - retrievedAtMs);
  return Object.freeze({
    status: "inventory_normalized", searchType: input.searchType, currency: input.currency,
    source: Object.freeze(normalizedSource), itemCount: items.length, items: Object.freeze(items),
    retrievedAt: normalizedSource.retrievedAt, ageMs, freshness: ageMs > staleAfterMs ? "stale" : "fresh",
    providerReported: source.kind === "supplier_api", liveAvailabilityVerified: false, pricesVerified: false,
    bookingCreated: false, paymentTaken: false, requiresRevalidationBeforeCheckout: true,
  });
}
export const travelInventoryLimits = Object.freeze({ maxItems: MAX_ITEMS, defaultStaleAfterMs: DEFAULT_STALE_MS });
