-- VOEGO AIR — snapshot do schema público observado
-- Capturado em 2026-12-24 no projeto Supabase iktcdnqwpkurwnmodfqc (PostgreSQL 17.12).
-- Origem: consultas read-only aos catálogos do PostgreSQL; NÃO são os nove arquivos
-- históricos de migrations e NÃO devem ser apresentados como reconstrução deles.
--
-- Escopo: cinco tabelas public, constraints, índices auxiliares, função/triggers,
-- RLS/policies, grants de tabela e grants EXECUTE observados para set_updated_at.
-- Não inclui dados, Auth settings, Storage, schema-level grants, default privileges,
-- extensões, objetos fora de public nem configuração de ambiente.
--
-- Este arquivo é um snapshot para revisão/reprodução em banco vazio ou temporário.
-- Não executar contra produção. Antes de qualquer uso, validar em PostgreSQL/Supabase
-- de homologação, comparar catálogos resultantes e revisar privilégios do ambiente.
-- Manter os nove registros remotos de migrations históricos separados deste snapshot.

BEGIN;

CREATE TABLE public.articles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  slug text NOT NULL,
  category text DEFAULT 'Dicas'::text NOT NULL,
  excerpt text DEFAULT ''::text NOT NULL,
  body text DEFAULT ''::text NOT NULL,
  cover_image text DEFAULT ''::text NOT NULL,
  reading_minutes integer DEFAULT 4 NOT NULL,
  featured boolean DEFAULT false NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  published_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT articles_pkey PRIMARY KEY (id),
  CONSTRAINT articles_slug_key UNIQUE (slug),
  CONSTRAINT articles_cover_image_https_check
    CHECK (cover_image = ''::text OR cover_image ~* '^https://'::text),
  CONSTRAINT articles_reading_minutes_check
    CHECK (reading_minutes >= 1 AND reading_minutes <= 60),
  CONSTRAINT articles_slug_format_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text),
  CONSTRAINT articles_status_check
    CHECK (status = ANY (ARRAY['draft'::text, 'published'::text])),
  CONSTRAINT articles_title_nonblank_check
    CHECK (length(btrim(title)) > 0)
);

CREATE TABLE public.destinations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  slug text NOT NULL,
  country text DEFAULT ''::text NOT NULL,
  region text DEFAULT ''::text NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  cover_image text DEFAULT ''::text NOT NULL,
  budget_label text DEFAULT ''::text NOT NULL,
  featured boolean DEFAULT false NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT destinations_pkey PRIMARY KEY (id),
  CONSTRAINT destinations_slug_key UNIQUE (slug),
  CONSTRAINT destinations_cover_image_https_check
    CHECK (cover_image = ''::text OR cover_image ~* '^https://'::text),
  CONSTRAINT destinations_slug_format_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text),
  CONSTRAINT destinations_status_check
    CHECK (status = ANY (ARRAY['draft'::text, 'published'::text])),
  CONSTRAINT destinations_title_nonblank_check
    CHECK (length(btrim(title)) > 0)
);

CREATE TABLE public.newsletter_subscribers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  consent boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT newsletter_subscribers_pkey PRIMARY KEY (id),
  CONSTRAINT newsletter_subscribers_consent_required CHECK (consent = true),
  CONSTRAINT newsletter_subscribers_email_format
    CHECK (
      email = lower(btrim(email))
      AND length(email) >= 6
      AND length(email) <= 254
      AND email ~* (
        '^[A-Z0-9.!#$%&''*+/=?^_' || chr(96) || '{|}~-]+@[A-Z0-9-]+(\.[A-Z0-9-]+)+$'
      )
    )
);

CREATE TABLE public.offers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  title text NOT NULL,
  slug text NOT NULL,
  category text NOT NULL,
  partner_name text DEFAULT ''::text NOT NULL,
  summary text DEFAULT ''::text NOT NULL,
  image_url text DEFAULT ''::text NOT NULL,
  outbound_url text DEFAULT ''::text NOT NULL,
  price_label text DEFAULT ''::text NOT NULL,
  is_affiliate boolean DEFAULT false NOT NULL,
  featured boolean DEFAULT false NOT NULL,
  status text DEFAULT 'draft'::text NOT NULL,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT offers_pkey PRIMARY KEY (id),
  CONSTRAINT offers_slug_key UNIQUE (slug),
  CONSTRAINT offers_category_check
    CHECK (category = ANY (ARRAY['flight'::text, 'stay'::text, 'tour'::text, 'car'::text, 'digital'::text, 'other'::text])),
  CONSTRAINT offers_image_url_https_check
    CHECK (image_url = ''::text OR image_url ~* '^https://'::text),
  CONSTRAINT offers_outbound_url_https_check
    CHECK (outbound_url = ''::text OR outbound_url ~* '^https://'::text),
  CONSTRAINT offers_published_requires_outbound_url_check
    CHECK (status <> 'published'::text OR length(btrim(outbound_url)) > 8 AND outbound_url ~* '^https://'::text),
  CONSTRAINT offers_slug_format_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text),
  CONSTRAINT offers_status_check
    CHECK (status = ANY (ARRAY['draft'::text, 'published'::text])),
  CONSTRAINT offers_title_nonblank_check
    CHECK (length(btrim(title)) > 0)
);

CREATE TABLE public.site_settings (
  key text NOT NULL,
  value jsonb DEFAULT '{}'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT site_settings_pkey PRIMARY KEY (key)
);

CREATE UNIQUE INDEX articles_slug_normalized_uidx
  ON public.articles USING btree (lower(btrim(slug)));
CREATE UNIQUE INDEX destinations_slug_normalized_uidx
  ON public.destinations USING btree (lower(btrim(slug)));
CREATE UNIQUE INDEX newsletter_subscribers_email_unique
  ON public.newsletter_subscribers USING btree (lower(email));
CREATE UNIQUE INDEX newsletter_subscribers_email_normalized_uidx
  ON public.newsletter_subscribers USING btree (lower(btrim(email)));
CREATE UNIQUE INDEX offers_slug_normalized_uidx
  ON public.offers USING btree (lower(btrim(slug)));

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

CREATE TRIGGER articles_updated_at BEFORE UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER destinations_updated_at BEFORE UPDATE ON public.destinations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER offers_updated_at BEFORE UPDATE ON public.offers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER site_settings_updated_at BEFORE UPDATE ON public.site_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins delete articles" ON public.articles
  FOR DELETE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins insert articles" ON public.articles
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins update articles" ON public.articles
  FOR UPDATE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2')
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "published articles and admins can read" ON public.articles
  FOR SELECT TO anon, authenticated
  USING (status = 'published'::text OR (
    ((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'));

CREATE POLICY "admins delete destinations" ON public.destinations
  FOR DELETE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins insert destinations" ON public.destinations
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins update destinations" ON public.destinations
  FOR UPDATE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2')
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "published destinations and admins can read" ON public.destinations
  FOR SELECT TO anon, authenticated
  USING (status = 'published'::text OR (
    ((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'));

CREATE POLICY "Public can subscribe to newsletter" ON public.newsletter_subscribers
  FOR INSERT TO anon, authenticated
  WITH CHECK (consent IS TRUE);

CREATE POLICY "admins delete offers" ON public.offers
  FOR DELETE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins insert offers" ON public.offers
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins update offers" ON public.offers
  FOR UPDATE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2')
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "published offers and admins can read" ON public.offers
  FOR SELECT TO anon, authenticated
  USING (status = 'published'::text OR (
    ((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'));

CREATE POLICY "admins delete site settings" ON public.site_settings
  FOR DELETE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins insert site settings" ON public.site_settings
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "admins update site settings" ON public.site_settings
  FOR UPDATE TO authenticated
  USING (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2')
  WITH CHECK (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2');
CREATE POLICY "public and admins can read site settings" ON public.site_settings
  FOR SELECT TO anon, authenticated
  USING (key = ANY (ARRAY['brand'::text, 'contact'::text, 'seo'::text])
    OR (((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
    AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'));

GRANT SELECT ON TABLE public.articles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.articles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.articles TO service_role;

GRANT SELECT ON TABLE public.destinations TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.destinations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.destinations TO service_role;

GRANT INSERT ON TABLE public.newsletter_subscribers TO anon;
GRANT INSERT ON TABLE public.newsletter_subscribers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.newsletter_subscribers TO service_role;

GRANT SELECT ON TABLE public.offers TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.offers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.offers TO service_role;

GRANT SELECT ON TABLE public.site_settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.site_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.site_settings TO service_role;

GRANT EXECUTE ON FUNCTION public.set_updated_at() TO PUBLIC, anon, authenticated, service_role;

COMMIT;
