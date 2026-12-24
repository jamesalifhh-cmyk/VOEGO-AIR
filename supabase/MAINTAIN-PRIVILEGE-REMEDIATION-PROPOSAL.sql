-- VOEGO AIR — proposta de hardening dos privilégios MAINTAIN
-- STATUS: PROPOSTA NÃO APLICADA.
-- Este arquivo não é uma migration histórica e não foi executado.
--
-- Evidência da auditoria de 24/12/2026:
-- anon e authenticated possuem MAINTAIN em articles, destinations, offers
-- e site_settings. As policies RLS continuam limitando as operações de linha,
-- mas MAINTAIN permite comandos de manutenção fora do modelo normal de CRUD.
--
-- A proposta remove somente MAINTAIN desses dois papéis nas cinco tabelas.
-- Preserva SELECT público, o INSERT com consentimento da newsletter e os
-- privilégios DML de authenticated necessários às policies admin + AAL2.
-- Não modifica grants de service_role, owner, funções ou default ACLs.

BEGIN;

REVOKE MAINTAIN ON TABLE
  public.articles,
  public.destinations,
  public.newsletter_subscribers,
  public.offers,
  public.site_settings
FROM anon, authenticated;

DO $verify$
DECLARE
  target_table text;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'public.articles',
    'public.destinations',
    'public.newsletter_subscribers',
    'public.offers',
    'public.site_settings'
  ]
  LOOP
    IF has_table_privilege('anon', target_table, 'MAINTAIN') THEN
      RAISE EXCEPTION 'anon still has MAINTAIN on %', target_table;
    END IF;
    IF has_table_privilege('authenticated', target_table, 'MAINTAIN') THEN
      RAISE EXCEPTION 'authenticated still has MAINTAIN on %', target_table;
    END IF;
  END LOOP;
END;
$verify$;

COMMIT;
