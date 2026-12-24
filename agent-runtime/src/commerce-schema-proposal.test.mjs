import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const proposalUrl = new URL("../../supabase/COMMERCE-LEDGER-PROPOSAL.sql", import.meta.url);
const sql = readFileSync(proposalUrl, "utf8");

test("commerce schema proposal remains explicitly unapplied and isolated", () => {
  assert.match(sql, /PROPOSTA NÃO APLICADA/);
  assert.match(sql, /BEGIN;/);
  assert.match(sql, /COMMIT;/);
  assert.equal((sql.match(/CREATE TABLE public\.commerce_/g) || []).length, 3);
});

test("reservation and payment idempotency use unique keys and canonical request hashes", () => {
  assert.match(sql, /commerce_reservations_idempotency_key_unique UNIQUE \(idempotency_key\)/);
  assert.match(sql, /commerce_payment_intents_idempotency_key_unique UNIQUE \(idempotency_key\)/);
  assert.match(sql, /request_sha256 bytea NOT NULL/);
  assert.match(sql, /octet_length\(request_sha256\) = 32/);
});

test("provider events have a durable unique identity and payload digest", () => {
  assert.match(sql, /commerce_provider_events_unique_provider_id\s+UNIQUE \(provider_code, provider_event_id\)/);
  assert.match(sql, /payload_sha256 bytea NOT NULL/);
  assert.match(sql, /octet_length\(payload_sha256\) = 32/);
  assert.doesNotMatch(sql, /\bpayload\s+jsonb\b/i);
  assert.match(sql, /commerce_provider_events_one_parent/);
});

test("commerce tables require RLS and expose no public policies", () => {
  for (const table of [
    "commerce_reservations",
    "commerce_payment_intents",
    "commerce_provider_events",
  ]) {
    assert.match(sql, new RegExp("ALTER TABLE public\\." + table + " ENABLE ROW LEVEL SECURITY;"));
  }
  assert.match(sql, /REVOKE ALL ON TABLE[\s\S]+FROM PUBLIC, anon, authenticated, service_role;/);
  assert.doesNotMatch(sql, /CREATE POLICY/i);
});

test("commerce grants remain minimal and provider event history append-only", () => {
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON TABLE[\s\S]+public\.commerce_reservations,[\s\S]+public\.commerce_payment_intents[\s\S]+TO service_role;/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE public\.commerce_provider_events TO service_role;/);
  assert.match(sql, /commerce_provider_events[\s\S]+GRANT SELECT, INSERT ON TABLE public\.commerce_provider_events/);
  assert.doesNotMatch(sql, /GRANT[^;]*DELETE[^;]*commerce_/i);
  assert.doesNotMatch(sql, /GRANT[^;]*TRUNCATE[^;]*commerce_/i);
});

test("schema constraints block common sensitive data in identifiers and descriptions", () => {
  assert.match(sql, /commerce_reservations_no_common_sensitive_data/);
  assert.match(sql, /commerce_payment_intents_no_common_sensitive_data/);
  assert.match(sql, /commerce_provider_events_id_no_common_sensitive_data/);
  assert.ok((sql.match(/!~\*/g) || []).length >= 8);
});


test("shared SQL sensitive-data function rejects common credentials and is service-role-only", () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.commerce_contains_common_sensitive_data/);
  for (const pattern of [
    /PRIVATE KEY/,
    /Bearer/,
    /eyJ/,
    /AIza/,
    /xox/,
    /\(sk\|rk\)/,
    /github_pat_/,
    /\(AKIA\|ASIA\)/,
    /A-Z0-9._%/,
    /database[_-]?password/,
  ]) {
    assert.match(sql, pattern);
  }
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.commerce_contains_common_sensitive_data\(text\) FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.commerce_contains_common_sensitive_data\(text\) TO service_role;/);
  assert.equal((sql.match(/NOT public\.commerce_contains_common_sensitive_data/g) || []).length, 12);
});
