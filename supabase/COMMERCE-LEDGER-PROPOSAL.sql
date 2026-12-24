-- VOEGO AIR — proposta de persistência transacional de reservas e pagamentos
-- Status: PROPOSTA NÃO APLICADA. Não faz parte das migrations históricas existentes.
-- Destino previsto: Supabase/PostgreSQL; preparar/revisar em branch e homologação.
-- Não executar contra produção. A aplicação fica para integração/homologação autorizada.
--
-- Não armazena dados de cartão, CVV, tokens de pagamento, nomes, e-mails, documentos,
-- payloads brutos de webhook ou credenciais. O hash de payload é SHA-256 binário.
-- A chave de idempotência é única por entidade e acompanhada de hash do pedido,
-- para impedir que a mesma chave seja reutilizada com parâmetros diferentes.

BEGIN;

CREATE TABLE public.commerce_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL,
  request_sha256 bytea NOT NULL,
  product_type text NOT NULL,
  product_ref text NOT NULL,
  provider_code text,
  origin text,
  destination text,
  start_date date,
  end_date date,
  party_size smallint,
  state text NOT NULL DEFAULT 'draft',
  version bigint NOT NULL DEFAULT 0,
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_reservations_idempotency_key_unique UNIQUE (idempotency_key),
  CONSTRAINT commerce_reservations_idempotency_key_format
    CHECK (length(idempotency_key) BETWEEN 16 AND 128
      AND idempotency_key ~ '^[A-Za-z0-9._:-]+
    CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT commerce_reservations_product_type
    CHECK (product_type IN ('flight', 'stay', 'car', 'experience', 'package')),
  CONSTRAINT commerce_reservations_product_ref_length
    CHECK (length(btrim(product_ref)) BETWEEN 1 AND 180),
  CONSTRAINT commerce_reservations_product_ref_no_common_sensitive_data
    CHECK (
      product_ref !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}'
      AND product_ref !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND product_ref !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND product_ref !~ '([0-9][ -]?){13,19}'
    ),
  CONSTRAINT commerce_reservations_provider_code
    CHECK (provider_code IS NULL OR provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_reservations_party_size
    CHECK (party_size IS NULL OR party_size BETWEEN 1 AND 20),
  CONSTRAINT commerce_reservations_state
    CHECK (state IN (
      'draft', 'quote_pending', 'quoted', 'confirmation_pending',
      'confirmed', 'change_pending', 'cancellation_pending',
      'failed', 'cancelled'
    )),
  CONSTRAINT commerce_reservations_version
    CHECK (version >= 0),
  CONSTRAINT commerce_reservations_date_order
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date),
  CONSTRAINT commerce_reservations_no_common_sensitive_data
    CHECK (
      coalesce(origin, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(destination, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(provider_reference, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(origin, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(destination, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(origin, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(destination, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(origin, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(destination, '') !~ '([0-9][ -]?){13,19}'
      AND idempotency_key !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND idempotency_key !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND idempotency_key !~ '([0-9][ -]?){13,19}'
      AND product_ref !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND product_ref !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND product_ref !~ '([0-9][ -]?){13,19}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '([0-9][ -]?){13,19}'
    )
);

CREATE TABLE public.commerce_payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.commerce_reservations(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  request_sha256 bytea NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  description text,
  provider_code text,
  provider_reference text,
  state text NOT NULL DEFAULT 'draft',
  version bigint NOT NULL DEFAULT 0,
  captured_minor bigint NOT NULL DEFAULT 0,
  refunded_minor bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_payment_intents_idempotency_key_unique UNIQUE (idempotency_key),
  CONSTRAINT commerce_payment_intents_idempotency_key_format
    CHECK (length(idempotency_key) BETWEEN 16 AND 128
      AND idempotency_key ~ '^[A-Za-z0-9._:-]+$'),
  CONSTRAINT commerce_payment_intents_idempotency_no_common_sensitive_data
    CHECK (
      idempotency_key !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}'
      AND idempotency_key !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND idempotency_key !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND idempotency_key !~ '([0-9][ -]?){13,19}'
    ),
  CONSTRAINT commerce_payment_intents_request_hash_length
    CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT commerce_payment_intents_amount
    CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
  CONSTRAINT commerce_payment_intents_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT commerce_payment_intents_description_length
    CHECK (description IS NULL OR length(description) <= 160),
  CONSTRAINT commerce_payment_intents_provider_code
    CHECK (provider_code IS NULL OR provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_payment_intents_state
    CHECK (state IN (
      'draft', 'awaiting_provider', 'authorized', 'captured',
      'partially_refunded', 'failed', 'cancelled', 'refunded'
    )),
  CONSTRAINT commerce_payment_intents_version
    CHECK (version >= 0),
  CONSTRAINT commerce_payment_intents_amount_history
    CHECK (
      captured_minor BETWEEN 0 AND amount_minor
      AND refunded_minor BETWEEN 0 AND captured_minor
    ),
  CONSTRAINT commerce_payment_intents_no_common_sensitive_data
    CHECK (
      coalesce(description, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(provider_reference, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(description, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(description, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(description, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(provider_reference, '') !~ '([0-9][ -]?){13,19}'
    )
);

CREATE TABLE public.commerce_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_code text NOT NULL,
  provider_event_id text NOT NULL,
  reservation_id uuid REFERENCES public.commerce_reservations(id) ON DELETE RESTRICT,
  payment_intent_id uuid REFERENCES public.commerce_payment_intents(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  expected_version bigint NOT NULL,
  payload_sha256 bytea NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_provider_events_provider_code
    CHECK (provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_provider_events_id_format
    CHECK (length(provider_event_id) BETWEEN 1 AND 180
      AND provider_event_id ~ '^[A-Za-z0-9._:-]+
    UNIQUE (provider_code, provider_event_id),
  CONSTRAINT commerce_provider_events_one_parent
    CHECK ((reservation_id IS NOT NULL) <> (payment_intent_id IS NOT NULL)),
  CONSTRAINT commerce_provider_events_expected_version
    CHECK (expected_version >= 0),
  CONSTRAINT commerce_provider_events_hash_length
    CHECK (octet_length(payload_sha256) = 32),
  CONSTRAINT commerce_provider_events_type
    CHECK (event_type IN (
      'QUOTE_RECEIVED', 'CONFIRMED', 'PROVIDER_FAILED',
      'CHANGE_CONFIRMED', 'CHANGE_FAILED', 'CANCELLED',
      'CANCELLATION_FAILED', 'SESSION_CREATED', 'AUTHORIZED',
      'CAPTURED', 'FAILED', 'VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED'
    ))
);

CREATE INDEX commerce_reservations_state_created_idx
  ON public.commerce_reservations (state, created_at DESC);
CREATE INDEX commerce_payment_intents_reservation_created_idx
  ON public.commerce_payment_intents (reservation_id, created_at DESC);
CREATE INDEX commerce_payment_intents_state_created_idx
  ON public.commerce_payment_intents (state, created_at DESC);
CREATE INDEX commerce_provider_events_reservation_idx
  ON public.commerce_provider_events (reservation_id, received_at DESC)
  WHERE reservation_id IS NOT NULL;
CREATE INDEX commerce_provider_events_payment_idx
  ON public.commerce_provider_events (payment_intent_id, received_at DESC)
  WHERE payment_intent_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_commerce_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER commerce_reservations_updated_at
  BEFORE UPDATE ON public.commerce_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

CREATE TRIGGER commerce_payment_intents_updated_at
  BEFORE UPDATE ON public.commerce_payment_intents
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

ALTER TABLE public.commerce_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_provider_events ENABLE ROW LEVEL SECURITY;

-- No public/authenticated policies. Only the server-side service_role may access.
REVOKE ALL ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents,
  public.commerce_provider_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents
TO service_role;

-- Provider event ledger is append-only: reads and inserts only, no update/delete.
GRANT SELECT, INSERT ON TABLE public.commerce_provider_events TO service_role;

REVOKE ALL ON FUNCTION public.set_commerce_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_commerce_updated_at() TO service_role;

COMMENT ON TABLE public.commerce_reservations IS
  'Server-side reservation state. Idempotency is enforced by a unique key and request SHA-256.';
COMMENT ON TABLE public.commerce_payment_intents IS
  'Server-side payment intent metadata. No cardholder data or payment tokens are stored.';
COMMENT ON TABLE public.commerce_provider_events IS
  'Append-only provider event ledger. Stores event IDs and payload hashes, never raw webhook payloads.';

COMMIT;
),
  CONSTRAINT commerce_reservations_idempotency_no_common_sensitive_data
    CHECK (
      idempotency_key !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}'
      AND idempotency_key !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND idempotency_key !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND idempotency_key !~ '([0-9][ -]?){13,19}'
    ),
  CONSTRAINT commerce_reservations_request_hash_length
    CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT commerce_reservations_product_type
    CHECK (product_type IN ('flight', 'stay', 'car', 'experience', 'package')),
  CONSTRAINT commerce_reservations_product_ref_length
    CHECK (length(btrim(product_ref)) BETWEEN 1 AND 180),
  CONSTRAINT commerce_reservations_provider_code
    CHECK (provider_code IS NULL OR provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_reservations_party_size
    CHECK (party_size IS NULL OR party_size BETWEEN 1 AND 20),
  CONSTRAINT commerce_reservations_state
    CHECK (state IN (
      'draft', 'quote_pending', 'quoted', 'confirmation_pending',
      'confirmed', 'change_pending', 'cancellation_pending',
      'failed', 'cancelled'
    )),
  CONSTRAINT commerce_reservations_version
    CHECK (version >= 0),
  CONSTRAINT commerce_reservations_date_order
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date),
  CONSTRAINT commerce_reservations_no_common_sensitive_data
    CHECK (
      coalesce(origin, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(destination, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(provider_reference, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(origin, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(destination, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(origin, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(destination, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(origin, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(destination, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(provider_reference, '') !~ '([0-9][ -]?){13,19}'
    )
);

CREATE TABLE public.commerce_payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.commerce_reservations(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  request_sha256 bytea NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  description text,
  provider_code text,
  provider_reference text,
  state text NOT NULL DEFAULT 'draft',
  version bigint NOT NULL DEFAULT 0,
  captured_minor bigint NOT NULL DEFAULT 0,
  refunded_minor bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_payment_intents_idempotency_key_unique UNIQUE (idempotency_key),
  CONSTRAINT commerce_payment_intents_idempotency_key_format
    CHECK (length(idempotency_key) BETWEEN 16 AND 128
      AND idempotency_key ~ '^[A-Za-z0-9._:-]+$'),
  CONSTRAINT commerce_payment_intents_request_hash_length
    CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT commerce_payment_intents_amount
    CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
  CONSTRAINT commerce_payment_intents_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT commerce_payment_intents_description_length
    CHECK (description IS NULL OR length(description) <= 160),
  CONSTRAINT commerce_payment_intents_provider_code
    CHECK (provider_code IS NULL OR provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_payment_intents_state
    CHECK (state IN (
      'draft', 'awaiting_provider', 'authorized', 'captured',
      'partially_refunded', 'failed', 'cancelled', 'refunded'
    )),
  CONSTRAINT commerce_payment_intents_version
    CHECK (version >= 0),
  CONSTRAINT commerce_payment_intents_amount_history
    CHECK (
      captured_minor BETWEEN 0 AND amount_minor
      AND refunded_minor BETWEEN 0 AND captured_minor
    ),
  CONSTRAINT commerce_payment_intents_no_common_sensitive_data
    CHECK (
      coalesce(description, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(provider_reference, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(description, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(description, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(description, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(provider_reference, '') !~ '([0-9][ -]?){13,19}'
    )
);

CREATE TABLE public.commerce_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_code text NOT NULL,
  provider_event_id text NOT NULL,
  reservation_id uuid REFERENCES public.commerce_reservations(id) ON DELETE RESTRICT,
  payment_intent_id uuid REFERENCES public.commerce_payment_intents(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  expected_version bigint NOT NULL,
  payload_sha256 bytea NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_provider_events_provider_code
    CHECK (provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_provider_events_id_format
    CHECK (length(provider_event_id) BETWEEN 1 AND 180
      AND provider_event_id ~ '^[A-Za-z0-9._:-]+$'),
  CONSTRAINT commerce_provider_events_unique_provider_id
    UNIQUE (provider_code, provider_event_id),
  CONSTRAINT commerce_provider_events_one_parent
    CHECK ((reservation_id IS NOT NULL) <> (payment_intent_id IS NOT NULL)),
  CONSTRAINT commerce_provider_events_expected_version
    CHECK (expected_version >= 0),
  CONSTRAINT commerce_provider_events_hash_length
    CHECK (octet_length(payload_sha256) = 32),
  CONSTRAINT commerce_provider_events_type
    CHECK (event_type IN (
      'QUOTE_RECEIVED', 'CONFIRMED', 'PROVIDER_FAILED',
      'CHANGE_CONFIRMED', 'CHANGE_FAILED', 'CANCELLED',
      'CANCELLATION_FAILED', 'SESSION_CREATED', 'AUTHORIZED',
      'CAPTURED', 'FAILED', 'VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED'
    ))
);

CREATE INDEX commerce_reservations_state_created_idx
  ON public.commerce_reservations (state, created_at DESC);
CREATE INDEX commerce_payment_intents_reservation_created_idx
  ON public.commerce_payment_intents (reservation_id, created_at DESC);
CREATE INDEX commerce_payment_intents_state_created_idx
  ON public.commerce_payment_intents (state, created_at DESC);
CREATE INDEX commerce_provider_events_reservation_idx
  ON public.commerce_provider_events (reservation_id, received_at DESC)
  WHERE reservation_id IS NOT NULL;
CREATE INDEX commerce_provider_events_payment_idx
  ON public.commerce_provider_events (payment_intent_id, received_at DESC)
  WHERE payment_intent_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_commerce_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER commerce_reservations_updated_at
  BEFORE UPDATE ON public.commerce_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

CREATE TRIGGER commerce_payment_intents_updated_at
  BEFORE UPDATE ON public.commerce_payment_intents
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

ALTER TABLE public.commerce_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_provider_events ENABLE ROW LEVEL SECURITY;

-- No public/authenticated policies. Only the server-side service_role may access.
REVOKE ALL ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents,
  public.commerce_provider_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents
TO service_role;

-- Provider event ledger is append-only: reads and inserts only, no update/delete.
GRANT SELECT, INSERT ON TABLE public.commerce_provider_events TO service_role;

REVOKE ALL ON FUNCTION public.set_commerce_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_commerce_updated_at() TO service_role;

COMMENT ON TABLE public.commerce_reservations IS
  'Server-side reservation state. Idempotency is enforced by a unique key and request SHA-256.';
COMMENT ON TABLE public.commerce_payment_intents IS
  'Server-side payment intent metadata. No cardholder data or payment tokens are stored.';
COMMENT ON TABLE public.commerce_provider_events IS
  'Append-only provider event ledger. Stores event IDs and payload hashes, never raw webhook payloads.';

COMMIT;
),
  CONSTRAINT commerce_provider_events_id_no_common_sensitive_data
    CHECK (
      provider_event_id !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}'
      AND provider_event_id !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND provider_event_id !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND provider_event_id !~ '([0-9][ -]?){13,19}'
    ),
  CONSTRAINT commerce_provider_events_unique_provider_id
    UNIQUE (provider_code, provider_event_id),
  CONSTRAINT commerce_provider_events_one_parent
    CHECK ((reservation_id IS NOT NULL) <> (payment_intent_id IS NOT NULL)),
  CONSTRAINT commerce_provider_events_expected_version
    CHECK (expected_version >= 0),
  CONSTRAINT commerce_provider_events_hash_length
    CHECK (octet_length(payload_sha256) = 32),
  CONSTRAINT commerce_provider_events_type
    CHECK (event_type IN (
      'QUOTE_RECEIVED', 'CONFIRMED', 'PROVIDER_FAILED',
      'CHANGE_CONFIRMED', 'CHANGE_FAILED', 'CANCELLED',
      'CANCELLATION_FAILED', 'SESSION_CREATED', 'AUTHORIZED',
      'CAPTURED', 'FAILED', 'VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED'
    ))
);

CREATE INDEX commerce_reservations_state_created_idx
  ON public.commerce_reservations (state, created_at DESC);
CREATE INDEX commerce_payment_intents_reservation_created_idx
  ON public.commerce_payment_intents (reservation_id, created_at DESC);
CREATE INDEX commerce_payment_intents_state_created_idx
  ON public.commerce_payment_intents (state, created_at DESC);
CREATE INDEX commerce_provider_events_reservation_idx
  ON public.commerce_provider_events (reservation_id, received_at DESC)
  WHERE reservation_id IS NOT NULL;
CREATE INDEX commerce_provider_events_payment_idx
  ON public.commerce_provider_events (payment_intent_id, received_at DESC)
  WHERE payment_intent_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_commerce_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER commerce_reservations_updated_at
  BEFORE UPDATE ON public.commerce_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

CREATE TRIGGER commerce_payment_intents_updated_at
  BEFORE UPDATE ON public.commerce_payment_intents
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

ALTER TABLE public.commerce_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_provider_events ENABLE ROW LEVEL SECURITY;

-- No public/authenticated policies. Only the server-side service_role may access.
REVOKE ALL ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents,
  public.commerce_provider_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents
TO service_role;

-- Provider event ledger is append-only: reads and inserts only, no update/delete.
GRANT SELECT, INSERT ON TABLE public.commerce_provider_events TO service_role;

REVOKE ALL ON FUNCTION public.set_commerce_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_commerce_updated_at() TO service_role;

COMMENT ON TABLE public.commerce_reservations IS
  'Server-side reservation state. Idempotency is enforced by a unique key and request SHA-256.';
COMMENT ON TABLE public.commerce_payment_intents IS
  'Server-side payment intent metadata. No cardholder data or payment tokens are stored.';
COMMENT ON TABLE public.commerce_provider_events IS
  'Append-only provider event ledger. Stores event IDs and payload hashes, never raw webhook payloads.';

COMMIT;
),
  CONSTRAINT commerce_reservations_idempotency_no_common_sensitive_data
    CHECK (
      idempotency_key !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}'
      AND idempotency_key !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND idempotency_key !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND idempotency_key !~ '([0-9][ -]?){13,19}'
    ),
  CONSTRAINT commerce_reservations_request_hash_length
    CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT commerce_reservations_product_type
    CHECK (product_type IN ('flight', 'stay', 'car', 'experience', 'package')),
  CONSTRAINT commerce_reservations_product_ref_length
    CHECK (length(btrim(product_ref)) BETWEEN 1 AND 180),
  CONSTRAINT commerce_reservations_provider_code
    CHECK (provider_code IS NULL OR provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_reservations_party_size
    CHECK (party_size IS NULL OR party_size BETWEEN 1 AND 20),
  CONSTRAINT commerce_reservations_state
    CHECK (state IN (
      'draft', 'quote_pending', 'quoted', 'confirmation_pending',
      'confirmed', 'change_pending', 'cancellation_pending',
      'failed', 'cancelled'
    )),
  CONSTRAINT commerce_reservations_version
    CHECK (version >= 0),
  CONSTRAINT commerce_reservations_date_order
    CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date),
  CONSTRAINT commerce_reservations_no_common_sensitive_data
    CHECK (
      coalesce(origin, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(destination, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(provider_reference, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(origin, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(destination, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(origin, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(destination, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(origin, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(destination, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(provider_reference, '') !~ '([0-9][ -]?){13,19}'
    )
);

CREATE TABLE public.commerce_payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.commerce_reservations(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  request_sha256 bytea NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  description text,
  provider_code text,
  provider_reference text,
  state text NOT NULL DEFAULT 'draft',
  version bigint NOT NULL DEFAULT 0,
  captured_minor bigint NOT NULL DEFAULT 0,
  refunded_minor bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_payment_intents_idempotency_key_unique UNIQUE (idempotency_key),
  CONSTRAINT commerce_payment_intents_idempotency_key_format
    CHECK (length(idempotency_key) BETWEEN 16 AND 128
      AND idempotency_key ~ '^[A-Za-z0-9._:-]+$'),
  CONSTRAINT commerce_payment_intents_request_hash_length
    CHECK (octet_length(request_sha256) = 32),
  CONSTRAINT commerce_payment_intents_amount
    CHECK (amount_minor BETWEEN 1 AND 9007199254740991),
  CONSTRAINT commerce_payment_intents_currency
    CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT commerce_payment_intents_description_length
    CHECK (description IS NULL OR length(description) <= 160),
  CONSTRAINT commerce_payment_intents_provider_code
    CHECK (provider_code IS NULL OR provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_payment_intents_state
    CHECK (state IN (
      'draft', 'awaiting_provider', 'authorized', 'captured',
      'partially_refunded', 'failed', 'cancelled', 'refunded'
    )),
  CONSTRAINT commerce_payment_intents_version
    CHECK (version >= 0),
  CONSTRAINT commerce_payment_intents_amount_history
    CHECK (
      captured_minor BETWEEN 0 AND amount_minor
      AND refunded_minor BETWEEN 0 AND captured_minor
    ),
  CONSTRAINT commerce_payment_intents_no_common_sensitive_data
    CHECK (
      coalesce(description, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(provider_reference, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      AND coalesce(description, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}[-.]?[0-9]{2}'
      AND coalesce(description, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(provider_reference, '') !~ '[0-9]{2}[.]?[0-9]{3}[.]?[0-9]{3}/[0-9]{4}-[0-9]{2}'
      AND coalesce(description, '') !~ '([0-9][ -]?){13,19}'
      AND coalesce(provider_reference, '') !~ '([0-9][ -]?){13,19}'
    )
);

CREATE TABLE public.commerce_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_code text NOT NULL,
  provider_event_id text NOT NULL,
  reservation_id uuid REFERENCES public.commerce_reservations(id) ON DELETE RESTRICT,
  payment_intent_id uuid REFERENCES public.commerce_payment_intents(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  expected_version bigint NOT NULL,
  payload_sha256 bytea NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commerce_provider_events_provider_code
    CHECK (provider_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'),
  CONSTRAINT commerce_provider_events_id_format
    CHECK (length(provider_event_id) BETWEEN 1 AND 180
      AND provider_event_id ~ '^[A-Za-z0-9._:-]+$'),
  CONSTRAINT commerce_provider_events_unique_provider_id
    UNIQUE (provider_code, provider_event_id),
  CONSTRAINT commerce_provider_events_one_parent
    CHECK ((reservation_id IS NOT NULL) <> (payment_intent_id IS NOT NULL)),
  CONSTRAINT commerce_provider_events_expected_version
    CHECK (expected_version >= 0),
  CONSTRAINT commerce_provider_events_hash_length
    CHECK (octet_length(payload_sha256) = 32),
  CONSTRAINT commerce_provider_events_type
    CHECK (event_type IN (
      'QUOTE_RECEIVED', 'CONFIRMED', 'PROVIDER_FAILED',
      'CHANGE_CONFIRMED', 'CHANGE_FAILED', 'CANCELLED',
      'CANCELLATION_FAILED', 'SESSION_CREATED', 'AUTHORIZED',
      'CAPTURED', 'FAILED', 'VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED'
    ))
);

CREATE INDEX commerce_reservations_state_created_idx
  ON public.commerce_reservations (state, created_at DESC);
CREATE INDEX commerce_payment_intents_reservation_created_idx
  ON public.commerce_payment_intents (reservation_id, created_at DESC);
CREATE INDEX commerce_payment_intents_state_created_idx
  ON public.commerce_payment_intents (state, created_at DESC);
CREATE INDEX commerce_provider_events_reservation_idx
  ON public.commerce_provider_events (reservation_id, received_at DESC)
  WHERE reservation_id IS NOT NULL;
CREATE INDEX commerce_provider_events_payment_idx
  ON public.commerce_provider_events (payment_intent_id, received_at DESC)
  WHERE payment_intent_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_commerce_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER commerce_reservations_updated_at
  BEFORE UPDATE ON public.commerce_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

CREATE TRIGGER commerce_payment_intents_updated_at
  BEFORE UPDATE ON public.commerce_payment_intents
  FOR EACH ROW EXECUTE FUNCTION public.set_commerce_updated_at();

ALTER TABLE public.commerce_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_provider_events ENABLE ROW LEVEL SECURITY;

-- No public/authenticated policies. Only the server-side service_role may access.
REVOKE ALL ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents,
  public.commerce_provider_events
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
  public.commerce_reservations,
  public.commerce_payment_intents
TO service_role;

-- Provider event ledger is append-only: reads and inserts only, no update/delete.
GRANT SELECT, INSERT ON TABLE public.commerce_provider_events TO service_role;

REVOKE ALL ON FUNCTION public.set_commerce_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_commerce_updated_at() TO service_role;

COMMENT ON TABLE public.commerce_reservations IS
  'Server-side reservation state. Idempotency is enforced by a unique key and request SHA-256.';
COMMENT ON TABLE public.commerce_payment_intents IS
  'Server-side payment intent metadata. No cardholder data or payment tokens are stored.';
COMMENT ON TABLE public.commerce_provider_events IS
  'Append-only provider event ledger. Stores event IDs and payload hashes, never raw webhook payloads.';

COMMIT;
