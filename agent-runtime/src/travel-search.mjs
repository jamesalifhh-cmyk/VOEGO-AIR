const SEARCH_TYPES = Object.freeze(["flights", "stays", "experiences", "cars"]);

function requiredText(value, name, max = 120) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\\u0000-\\u001f\\u007f]/.test(value)) {
    throw new TypeError(`${name} must be a non-empty string of at most ${max} characters.`);
  }
  return value.trim().replace(/\\s+/g, " ");
}

function optionalText(value, name, max = 120) {
  return value === undefined || value === null || value === "" ? undefined : requiredText(value, name, max);
}

function parseDate(value, name) {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) {
    throw new TypeError(`${name} must use YYYY-MM-DD.`);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`${name} must be a real calendar date.`);
  }
  return value;
}

function dateRange(start, end, startName, endName) {
  const parsedStart = parseDate(start, startName);
  const parsedEnd = parseDate(end, endName);
  if (parsedEnd <= parsedStart) throw new RangeError(`${endName} must be after ${startName}.`);
  return [parsedStart, parsedEnd];
}

function buildQuery(input) {
  const parts = [];
  if (input.type === "flights") {
    parts.push(`Flights from ${input.origin} to ${input.destination} on ${input.departureDate}`);
    if (input.returnDate) parts.push(`returning ${input.returnDate}`);
    parts.push(`${input.adults} adult passenger(s)`);
  } else if (input.type === "stays") {
    parts.push(`Hotels and accommodation in ${input.destination}`);
    parts.push(`check-in ${input.checkIn}, check-out ${input.checkOut}`);
    parts.push(`${input.adults} adult(s), ${input.rooms} room(s)`);
  } else if (input.type === "cars") {
    parts.push(`Car rental in ${input.destination}`);
    parts.push(`pick-up ${input.checkIn}, drop-off ${input.checkOut}`);
    parts.push(`${input.adults} driver(s)`);
  } else {
    parts.push(`Things to do, tours and experiences in ${input.destination}`);
  }
  return parts.join("; ");
}

export function createTravelSearchRequest(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Travel search input must be an object.");
  const allowed = ["type", "origin", "destination", "departureDate", "returnDate", "checkIn", "checkOut", "adults", "rooms"];
  if (Object.keys(input).some((key) => !allowed.includes(key))) throw new TypeError("Travel search contains unsupported fields.");
  if (!SEARCH_TYPES.includes(input.type)) throw new RangeError("type must be flights, stays, experiences or cars.");

  const destination = requiredText(input.destination, "destination");
  const adults = input.adults ?? 1;
  if (!Number.isInteger(adults) || adults < 1 || adults > 9) throw new RangeError("adults must be between 1 and 9.");
  const normalized = { type: input.type, destination, adults };

  if (input.type === "flights") {
    normalized.origin = requiredText(input.origin, "origin");
    normalized.departureDate = parseDate(input.departureDate, "departureDate");
    if (input.returnDate !== undefined) {
      const returnDate = parseDate(input.returnDate, "returnDate");
      if (returnDate < normalized.departureDate) throw new RangeError("returnDate cannot be before departureDate.");
      normalized.returnDate = returnDate;
    }
  } else if (input.type === "stays" || input.type === "cars") {
    [normalized.checkIn, normalized.checkOut] = dateRange(input.checkIn, input.checkOut, "checkIn", "checkOut");
    if (input.type === "stays") {
      normalized.rooms = input.rooms ?? 1;
      if (!Number.isInteger(normalized.rooms) || normalized.rooms < 1 || normalized.rooms > 8) throw new RangeError("rooms must be between 1 and 8.");
    }
  }

  const query = buildQuery(normalized);
  const searchUrl = new URL(input.type === "flights" || input.type === "stays"
    ? `https://www.google.com/travel/${input.type === "flights" ? "flights" : "hotels"}`
    : "https://www.google.com/search");
  searchUrl.searchParams.set("q", query);

  return Object.freeze({
    status: "search_link_prepared",
    searchType: input.type,
    query,
    provider: "Google Travel Search",
    searchUrl: searchUrl.toString(),
    liveAvailabilityVerified: false,
    pricesVerified: false,
    bookingCreated: false,
    paymentTaken: false,
    nextStep: "Open the search link and confirm current prices, availability, baggage, cancellation terms and supplier conditions directly with the provider.",
  });
}

export const travelSearchTypes = SEARCH_TYPES;
