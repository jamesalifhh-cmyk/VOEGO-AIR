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
  const allowlist = {};
  for (const [table, columns] of entries) {
    validateIdentifier(table, "table");
    if (!Array.isArray(columns) || columns.length < 1 || columns.length > 50 || columns.some((column) => {
      try { validateIdentifier(column, "column"); return false; } catch { return true; }
    }) || new Set(columns).size !== columns.length) {
      throw new TypeError(`Supabase allowlist for ${table} must contain 1–50 unique safe columns.`);
    }
    allowlist[table] = [...columns];
  }
  return Object.freeze(allowlist);
}

export function createSupabaseHandlers({
  supabaseUrl,
  publishableKey,
  readOnlyAccessToken,
  tables,
  fetchImpl = globalThis.fetch,
} = {}) {
  const endpoint = validateProjectUrl(supabaseUrl);
  if (typeof publishableKey !== "string" || publishableKey.trim().length < 8 || publishableKey.length > 512) {
    throw new TypeError("publishableKey must be a valid Supabase publishable/anon key.");
  }
  if (typeof readOnlyAccessToken !== "string" || readOnlyAccessToken.trim().length < 20 || readOnlyAccessToken.length > 8192) {
    throw new TypeError("readOnlyAccessToken must be a dedicated, least-privilege access JWT.");
  }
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
      let rows;
      try { rows = await response.json(); } catch { throw new Error("Supabase Data API returned invalid JSON."); }
      if (!Array.isArray(rows) || rows.length > limit) throw new Error("Supabase Data API returned an unexpected row set.");
      return { table, columns: [...columns], limit, rows };
    },
  });
}

export function createSupabaseHandlersFromEnvironment(environment = process.env, options = {}) {
  const supabaseUrl = environment.VOEGO_SUPABASE_URL;
  const publishableKey = environment.VOEGO_SUPABASE_PUBLISHABLE_KEY;
  const readOnlyAccessToken = environment.VOEGO_SUPABASE_READONLY_JWT;
  const rawTables = environment.VOEGO_SUPABASE_TABLES_JSON;
  if (![supabaseUrl, publishableKey, readOnlyAccessToken, rawTables].some(Boolean)) return undefined;
  if (![supabaseUrl, publishableKey, readOnlyAccessToken, rawTables].every((value) => typeof value === "string" && value.trim())) {
    throw new Error("Supabase is disabled: configure VOEGO_SUPABASE_URL, VOEGO_SUPABASE_PUBLISHABLE_KEY, VOEGO_SUPABASE_READONLY_JWT and VOEGO_SUPABASE_TABLES_JSON together.");
  }
  let tables;
  try { tables = JSON.parse(rawTables); } catch { throw new Error("VOEGO_SUPABASE_TABLES_JSON must contain a valid JSON table/column allowlist."); }
  return createSupabaseHandlers({ supabaseUrl, publishableKey, readOnlyAccessToken, tables, ...options });
}
