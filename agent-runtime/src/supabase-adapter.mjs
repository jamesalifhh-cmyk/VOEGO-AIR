const MAX_RESPONSE_BYTES = 64 * 1024;

function validateProjectUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError("supabaseUrl must be a valid absolute URL."); }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new TypeError("supabaseUrl must be an HTTPS project root without credentials, path, query or fragment.");
  }
  return url;
}

function validateIdentifier(value, label) {
  if (typeof value !== "string" || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(value)) {
    throw new TypeError(`${label} must be a valid Postgres identifier.`);
  }
}

export function validateSupabaseTableAllowlist(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Supabase table allowlist must be a JSON object.");
  const entries = Object.entries(value);
  if (entries.length < 1 || entries.length > 50) throw new RangeError("Supabase table allowlist must contain 1–50 tables.");
  const safeEntries = [];
  for (const [table, columns] of entries) {
    validateIdentifier(table, "table");
    if (!Array.isArray(columns) || columns.length < 1 || columns.length > 50 || columns.some((column) => {
      try { validateIdentifier(column, "column"); return false; } catch { return true; }
    }) || new Set(columns).size !== columns.length) {
      throw new TypeError(`Supabase allowlist for ${table} must contain 1–50 unique safe columns.`);
    }
    safeEntries.push([table, [...columns]]);
  }
  return Object.freeze(Object.fromEntries(safeEntries));
}

function validateReadOnlyJwt(token, expectedUserId) {
  if (typeof expectedUserId !== "string" || expectedUserId.length < 8) {
    throw new TypeError("A dedicated Supabase read-only user ID is required.");
  }
  if (typeof token !== "string" || token.length < 20 || token.length > 8192) {
    throw new TypeError("readOnlyAccessToken must be a signed Supabase user JWT.");
  }
  const parts = token.split(".");
  if (parts.length !== 3) throw new TypeError("readOnlyAccessToken must be a signed Supabase user JWT.");
  let claims;
  try { claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch { throw new TypeError("readOnlyAccessToken must contain valid JWT claims."); }
  if (claims.role !== "authenticated" || claims.sub !== expectedUserId || !Number.isInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new TypeError("readOnlyAccessToken must be an unexpired authenticated JWT for the configured dedicated read-only user.");
  }
}

export function createSupabaseHandlers({
  supabaseUrl,
  publishableKey,
  readOnlyAccessToken,
  readOnlyUserId,
  tables,
  fetchImpl = globalThis.fetch,
} = {}) {
  const endpoint = validateProjectUrl(supabaseUrl);
  if (typeof publishableKey !== "string" || publishableKey.trim().length < 8 || publishableKey.length > 512) {
    throw new TypeError("publishableKey must be a valid Supabase publishable/anon key.");
  }
  validateReadOnlyJwt(readOnlyAccessToken, readOnlyUserId);
  if (typeof fetchImpl !== "function") throw new TypeError("fetchImpl must be a function.");
  const allowlist = validateSupabaseTableAllowlist(tables);

  return Object.freeze({
    supabase_list_allowed_tables: async () => Object.keys(allowlist),

    supabase_read_table: async ({ table, columns, limit }, { signal } = {}) => {
      validateIdentifier(table, "table");
      if (!Object.hasOwn(allowlist, table)) throw new Error("The requested Supabase table is not allowlisted.");
      if (!Array.isArray(columns) || columns.length < 1 || columns.length > 12 || columns.some((column) => !allowlist[table].includes(column))) {
        throw new Error("One or more Supabase columns are not allowlisted.");
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new RangeError("limit must be between 1 and 20.");
      const url = new URL(`/rest/v1/${encodeURIComponent(table)}`, endpoint);
      url.searchParams.set("select", columns.join(","));
      url.searchParams.set("limit", String(limit));
      const headers = new Headers({
        apikey: publishableKey,
        Authorization: `Bearer ${readOnlyAccessToken}`,
        Accept: "application/json",
        "Accept-Profile": "public",
      });
      const response = await fetchImpl(url, { method: "GET", headers, signal, redirect: "error" });
      if (!response?.ok) throw new Error(`Supabase Data API request failed (HTTP ${response?.status ?? "unknown"}).`);
      const declaredLength = Number(response.headers?.get("content-length") ?? 0);
      if (declaredLength > MAX_RESPONSE_BYTES) throw new RangeError("Supabase Data API response exceeds the 64 KiB limit.");
      let body;
      try { body = await response.text(); } catch { throw new Error("Supabase Data API response could not be read."); }
      if (Buffer.byteLength(body, "utf8") > MAX_RESPONSE_BYTES) throw new RangeError("Supabase Data API response exceeds the 64 KiB limit.");
      let rows;
      try { rows = JSON.parse(body); } catch { throw new Error("Supabase Data API returned invalid JSON."); }
      if (!Array.isArray(rows) || rows.length > limit) throw new Error("Supabase Data API returned an unexpected row set.");
      return { table, columns: [...columns], limit, rows };
    },
  });
}

export function createSupabaseHandlersFromEnvironment(environment = process.env, options = {}) {
  const supabaseUrl = environment.VOEGO_SUPABASE_URL;
  const publishableKey = environment.VOEGO_SUPABASE_PUBLISHABLE_KEY;
  const readOnlyAccessToken = environment.VOEGO_SUPABASE_READONLY_JWT;
  const readOnlyUserId = environment.VOEGO_SUPABASE_READONLY_USER_ID;
  const rawTables = environment.VOEGO_SUPABASE_TABLES_JSON;
  if (![supabaseUrl, publishableKey, readOnlyAccessToken, readOnlyUserId, rawTables].some(Boolean)) return undefined;
  if (![supabaseUrl, publishableKey, readOnlyAccessToken, readOnlyUserId, rawTables].every((value) => typeof value === "string" && value.trim())) {
    throw new Error("Supabase is disabled: configure VOEGO_SUPABASE_URL, VOEGO_SUPABASE_PUBLISHABLE_KEY, VOEGO_SUPABASE_READONLY_JWT, VOEGO_SUPABASE_READONLY_USER_ID and VOEGO_SUPABASE_TABLES_JSON together.");
  }
  let tables;
  try { tables = JSON.parse(rawTables); } catch { throw new Error("VOEGO_SUPABASE_TABLES_JSON must contain a valid JSON table/column allowlist."); }
  return createSupabaseHandlers({ ...options, supabaseUrl, publishableKey, readOnlyAccessToken, readOnlyUserId, tables });
}
