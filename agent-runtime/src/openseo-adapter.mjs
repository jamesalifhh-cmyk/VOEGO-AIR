const MAX_RESPONSE_BYTES = 64 * 1024;
const ALLOWED_TOOLS = Object.freeze(["openseo_site_overview", "openseo_keyword_research"]);

function validateBridgeUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError("bridgeUrl must be a valid absolute URL."); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new TypeError("bridgeUrl must be an HTTPS origin without credentials, path, query or fragment.");
  }
  if (["localhost", "127.0.0.1", "::1"].includes(url.hostname) || url.hostname.endsWith(".local")) {
    throw new TypeError("bridgeUrl must use a publicly resolvable HTTPS hostname.");
  }
  return url;
}

async function readJson(response) {
  if (!response?.ok) throw new Error(`OpenSEO bridge request failed (HTTP ${response?.status ?? "unknown"}).`);
  const declaredLength = Number(response.headers?.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) throw new RangeError("OpenSEO bridge response exceeds the 64 KiB limit.");
  let body;
  try { body = await response.text(); } catch { throw new Error("OpenSEO bridge response could not be read."); }
  if (Buffer.byteLength(body, "utf8") > MAX_RESPONSE_BYTES) throw new RangeError("OpenSEO bridge response exceeds the 64 KiB limit.");
  let value;
  try { value = JSON.parse(body); } catch { throw new Error("OpenSEO bridge returned invalid JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("OpenSEO bridge must return a JSON object.");
  if (value.status === "error") throw new Error("OpenSEO bridge reported that the requested operation failed.");
  return value.data ?? value;
}

export function createOpenSEOHandlers({ bridgeUrl, bearerToken, fetchImpl = globalThis.fetch } = {}) {
  const endpoint = validateBridgeUrl(bridgeUrl);
  if (typeof bearerToken !== "string" || bearerToken.trim().length < 32 || bearerToken.length > 4096 || /[\\r\\n]/.test(bearerToken)) {
    throw new TypeError("bearerToken must be a server-side bridge token of at least 32 characters.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");

  async function invoke(name, input, { signal } = {}) {
    if (!ALLOWED_TOOLS.includes(name)) throw new Error("OpenSEO bridge operation is not allowlisted.");
    const url = new URL(`/v1/agent-tools/${name}`, endpoint);
    const response = await fetchImpl(url, {
      method: "POST",
      redirect: "error",
      signal,
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Cache-Control": "no-store",
      },
      body: JSON.stringify(input),
    });
    return readJson(response);
  }

  return Object.freeze({
    openseo_site_overview: (_input, context) => invoke("openseo_site_overview", {}, context),
    openseo_keyword_research: ({ topic }, context) => invoke("openseo_keyword_research", { topic }, context),
  });
}

export function createOpenSEOHandlersFromEnvironment(environment = process.env, options = {}) {
  const bridgeUrl = environment.VOEGO_OPENSEO_BRIDGE_URL;
  const bearerToken = environment.VOEGO_OPENSEO_BRIDGE_TOKEN;
  if (![bridgeUrl, bearerToken].some(Boolean)) return undefined;
  if (![bridgeUrl, bearerToken].every((value) => typeof value === "string" && value.trim())) {
    throw new Error("OpenSEO is disabled: configure VOEGO_OPENSEO_BRIDGE_URL and VOEGO_OPENSEO_BRIDGE_TOKEN together.");
  }
  return createOpenSEOHandlers({ ...options, bridgeUrl, bearerToken });
}
