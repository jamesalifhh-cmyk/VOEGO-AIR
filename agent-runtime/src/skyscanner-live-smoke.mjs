import { createSkyscannerFlightsClient, SkyscannerApiError } from "./skyscanner-flights-adapter.mjs";

function required(name, maxLength = 100) {
  const value = process.env[name];
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new TypeError(name + " is required and must be within the configured length limit.");
  }
  return value.trim();
}

function optional(name, maxLength = 100) {
  const value = process.env[name];
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new TypeError(name + " exceeds the configured length limit.");
  }
  return value.trim();
}

async function main() {
  if (process.env.VOEGO_LIVE_SMOKE_TEST !== "true" || process.env.VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS !== "true") {
    throw new Error("Explicit live smoke test and external connector approval are both required.");
  }
  const apiKey = required("SKYSCANNER_API_KEY", 4096);
  const originIata = required("VOEGO_SKYSCANNER_ORIGIN_IATA", 3).toUpperCase();
  const destinationIata = required("VOEGO_SKYSCANNER_DESTINATION_IATA", 3).toUpperCase();
  const outboundDate = required("VOEGO_SKYSCANNER_OUTBOUND_DATE", 10);
  const inboundDate = optional("VOEGO_SKYSCANNER_INBOUND_DATE", 10);
  const adults = Number(process.env.VOEGO_SKYSCANNER_ADULTS || "1");
  const market = (optional("VOEGO_SKYSCANNER_MARKET", 2) || "BR").toUpperCase();
  const locale = optional("VOEGO_SKYSCANNER_LOCALE", 5) || "pt-BR";
  const currency = (optional("VOEGO_SKYSCANNER_CURRENCY", 3) || "BRL").toUpperCase();

  const client = createSkyscannerFlightsClient({ apiKey });
  const search = await client.searchUntilComplete({
    originIata,
    destinationIata,
    outboundDate,
    ...(inboundDate ? { inboundDate } : {}),
    adults,
    market,
    locale,
    currency,
  }, { maxPolls: 8, pollIntervalMs: 500 });

  if (search.status !== "complete" || !search.searchRef) {
    throw new Error("Skyscanner flight search did not complete.");
  }
  const selected = search.snapshot.items.find((item) => item.price.amount !== null);
  if (!selected) throw new Error("Skyscanner returned no priced itinerary for the requested route and dates.");

  const refresh = await client.refreshItinerary({
    searchRef: search.searchRef,
    itineraryId: selected.id,
  }, { maxPolls: 8, pollIntervalMs: 500 });

  if (refresh.status !== "complete" || refresh.prices.length === 0) {
    throw new Error("Skyscanner itinerary price refresh did not return a refreshed quote.");
  }

  process.stdout.write(JSON.stringify({
    status: "success",
    provider: "Skyscanner",
    route: originIata + "-" + destinationIata,
    outboundDate,
    inboundDate: inboundDate ?? null,
    resultCount: search.snapshot.itemCount,
    selectedItineraryId: selected.id,
    initialPrice: selected.price.amount,
    refreshedPriceCount: refresh.prices.length,
    lowestRefreshedPrice: refresh.prices[0].amount,
    currency,
    searchCompleted: true,
    priceRefreshCompleted: true,
    providerAccessVerified: true,
    liveAvailabilityVerified: false,
    bookingCreated: false,
    paymentTaken: false,
  }) + "\n");
}

main().catch((error) => {
  const result = {
    status: "failed",
    errorCode: error instanceof SkyscannerApiError
      ? "SKYSCANNER_HTTP_" + String(error.status || "ERROR")
      : "LIVE_SMOKE_TEST_FAILED",
    requestId: error instanceof SkyscannerApiError ? error.requestId ?? null : null,
  };
  process.stderr.write(JSON.stringify(result) + "\n");
  process.exitCode = 1;
});
