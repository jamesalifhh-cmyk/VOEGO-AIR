# Supabase — referência observada do schema

**Auditoria:** 24/12/2026  
**Projeto:** `iktcdnqwpkurwnmodfqc`  
**Região:** `sa-east-1`  
**Estado:** `ACTIVE_HEALTHY`  
**PostgreSQL:** 17.12

> Este documento é um registro de observação somente leitura, não uma migration executável nem um backup. Os corpos SQL originais das nove migrations remotas não foram recuperados. Não reproduzir DDL por inferência nem tratar este arquivo como mecanismo de restauração.

## Inventário de tabelas públicas

Consulta agregada do catálogo confirmou **5 tabelas públicas, 17 policies RLS, 26 constraints, 13 índices e 4 triggers**.

| Tabela | Registros observados | RLS | Uso |
|---|---:|---|---|
| `destinations` | 4 | Ativo | Catálogo público de destinos |
| `articles` | 3 | Ativo | Conteúdo editorial |
| `offers` | 0 | Ativo | Ofertas publicadas/rascunhos; nenhuma oferta real cadastrada |
| `site_settings` | 3 | Ativo | Configurações públicas permitidas e configurações administrativas |
| `newsletter_subscribers` | 0 | Ativo | Inscrições com consentimento explícito |

As contagens são um retrato da consulta de 24/12/2026 e podem mudar. Não foram alteradas linhas durante a auditoria.

## Catálogo de colunas observado

Os tipos e defaults abaixo foram retornados pelo inventário do schema remoto. Quando a saída não indicou default, ele foi omitido; não inferir nulabilidade apenas deste resumo.

### `public.destinations`

| Coluna | Tipo | Default / regra |
|---|---|---|
| `id` | uuid | `gen_random_uuid()`; chave primária |
| `title` | text | título não vazio |
| `slug` | text | único; minúsculas e kebab-case |
| `country` | text | `''` |
| `region` | text | `''` |
| `summary` | text | `''` |
| `description` | text | `''` |
| `cover_image` | text | `''`; vazio ou HTTPS |
| `budget_label` | text | `''` |
| `featured` | boolean | `false` |
| `status` | text | `'draft'`; somente `draft`/`published` |
| `created_at` | timestamptz | `now()` |
| `updated_at` | timestamptz | `now()`; trigger de atualização |

### `public.articles`

| Coluna | Tipo | Default / regra |
|---|---|---|
| `id` | uuid | `gen_random_uuid()`; chave primária |
| `title` | text | título não vazio |
| `slug` | text | único; minúsculas e kebab-case |
| `category` | text | `'Dicas'` |
| `excerpt` | text | `''` |
| `body` | text | `''` |
| `cover_image` | text | `''`; vazio ou HTTPS |
| `reading_minutes` | integer | `4`; intervalo 1–60 |
| `featured` | boolean | `false` |
| `status` | text | `'draft'`; somente `draft`/`published` |
| `published_at` | timestamptz | sem default; inventário marcou como nullable |
| `created_at` | timestamptz | `now()` |
| `updated_at` | timestamptz | `now()`; trigger de atualização |

### `public.offers`

| Coluna | Tipo | Default / regra |
|---|---|---|
| `id` | uuid | `gen_random_uuid()`; chave primária |
| `title` | text | título não vazio |
| `slug` | text | único; minúsculas e kebab-case |
| `category` | text | valores: `flight`, `stay`, `tour`, `car`, `digital`, `other` |
| `partner_name` | text | `''` |
| `summary` | text | `''` |
| `image_url` | text | `''`; vazio ou HTTPS |
| `outbound_url` | text | `''`; vazio ou HTTPS |
| `price_label` | text | `''` |
| `is_affiliate` | boolean | `false` |
| `featured` | boolean | `false` |
| `status` | text | `'draft'`; somente `draft`/`published` |
| `starts_at` | timestamptz | nullable |
| `ends_at` | timestamptz | nullable |
| `created_at` | timestamptz | `now()` |
| `updated_at` | timestamptz | `now()`; trigger de atualização |

### `public.site_settings`

| Coluna | Tipo | Default / regra |
|---|---|---|
| `key` | text | chave primária |
| `value` | jsonb | `'{}'::jsonb` |
| `updated_at` | timestamptz | `now()`; trigger de atualização |

### `public.newsletter_subscribers`

| Coluna | Tipo | Default / regra |
|---|---|---|
| `id` | uuid | `gen_random_uuid()`; chave primária |
| `email` | text | normalizado, formato de e-mail, 6–254 caracteres, índice único normalizado |
| `consent` | boolean | `false`; constraint exige `true` |
| `created_at` | timestamptz | `now()` |

### Índices observados

- `articles_pkey`, `articles_slug_key`, `articles_slug_normalized_uidx`.
- `destinations_pkey`, `destinations_slug_key`, `destinations_slug_normalized_uidx`.
- `offers_pkey`, `offers_slug_key`, `offers_slug_normalized_uidx`.
- `newsletter_subscribers_pkey`, `newsletter_subscribers_email_unique`, `newsletter_subscribers_email_normalized_uidx`.
- `site_settings_pkey`.

### Policies RLS observadas

- `articles`: `admins delete articles`, `admins insert articles`, `admins update articles`, `published articles and admins can read`.
- `destinations`: `admins delete destinations`, `admins insert destinations`, `admins update destinations`, `published destinations and admins can read`.
- `offers`: `admins delete offers`, `admins insert offers`, `admins update offers`, `published offers and admins can read`.
- `site_settings`: `admins delete site settings`, `admins insert site settings`, `admins update site settings`, `public and admins can read site settings`.
- `newsletter_subscribers`: `Public can subscribe to newsletter`.

A matriz detalhada de policies e grants vem da consulta read-only ao catálogo do banco e está resumida abaixo. A condição administrativa comum e os comandos/roles estão explicitados na seção de atualização; consultar o catálogo vivo novamente antes de qualquer alteração futura.

## Regras de integridade observadas

- Conteúdo exige título não vazio.
- Slugs devem estar em minúsculas, no formato kebab-case e são únicos; há índices para unicidade literal e normalizada.
- Imagens e links externos aceitos pelo schema devem usar HTTPS.
- Destinos, artigos e ofertas restringem status a `draft` ou `published`.
- Categorias de ofertas estão limitadas a `flight`, `stay`, `tour`, `car`, `digital` e `other`.
- Artigos restringem `reading_minutes` ao intervalo de 1 a 60.
- Newsletter exige endereço normalizado, formato de e-mail e `consent = true`; há unicidade de e-mail normalizada.
- As tabelas de conteúdo e configurações usam triggers `BEFORE UPDATE` para manter `updated_at`.

## Políticas RLS e privilégios observados

### Destinos, artigos e ofertas
- `anon` e `authenticated` podem ler registros publicados.
- Administradores autenticados podem ler também rascunhos quando o JWT contém `app_metadata.role = admin` e `aal = aal2`.
- Inserção, atualização e exclusão são restritas a `authenticated` e às mesmas duas condições de administrador + AAL2. Políticas de UPDATE têm `USING` e `WITH CHECK`.

### Configurações
- A leitura pública é restrita às chaves `brand`, `contact` e `seo`.
- Leitura administrativa e todas as operações de escrita exigem administrador em `app_metadata` com sessão AAL2.

### Newsletter
- Há política de INSERT para `anon` e `authenticated`, condicionada a `consent IS TRUE`.
- Não há política de leitura pública nem concessão de SELECT para `anon`.
- O conteúdo de assinantes não deve ser consultado por clientes públicos.

A autorização administrativa usa `app_metadata`, não `user_metadata` editável pelo usuário. A chave `service_role` nunca deve ser incluída no frontend.

## Funções observadas

A consulta read-only de `pg_proc` encontrou uma função customizada no schema `public`:

- `public.set_updated_at()`: função PL/pgSQL que atribui `now()` a `NEW.updated_at` e retorna `NEW`.
- Configuração: `search_path = ''` (vazio).
- `SECURITY DEFINER`: desativado (função executa com privilégios do invocador).
- Volatilidade: `VOLATILE`, compatível com leitura da hora atual.
- É utilizada pelos triggers `BEFORE UPDATE` de `articles`, `destinations`, `offers` e `site_settings`.

Definição observada no banco:

```sql
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at = now();
  return new;
end;
$function$
```

Esta é a definição efetivamente consultada, não uma reconstrução das migrations históricas. Nenhuma função foi alterada.

## Histórico remoto de migrations

O Supabase reportou estas nove versões aplicadas, em ordem:

| Versão | Nome |
|---|---|
| `20261221093259` | `voego_air_content_cms` |
| `20261221093536` | `optimize_voego_admin_rls` |
| `20261222135152` | `create_newsletter_subscribers` |
| `20261222223707` | `optimize_aal2_rls_policy_jwt_evaluation` |
| `20261222225157` | `enforce_unique_content_slugs_and_newsletter_emails` |
| `20261223040035` | `enforce_content_integrity_checks` |
| `20261223040315` | `combine_admin_role_and_aal2_policies` |
| `20261223040330` | `correct_site_settings_admin_aal2_policies` |
| `20261223041519` | `secure_admin_reads_and_optimize_rls_jwt` |

**Limitação:** a API de migrations disponível retornou versões e nomes, não o conteúdo SQL. O repositório não contém esses nove arquivos. Portanto, a estrutura não é reproduzível a partir deste histórico de Git. Antes de criar migrations incrementais, recuperar uma baseline confiável do schema remoto em ambiente controlado, conferir cada função, constraint, índice, trigger, grant e política, e só então versionar arquivos replayáveis. Não criar uma migration retroativa com SQL presumido.

## Autenticação e bloqueios de plano

- O painel administrativo exige `app_metadata.role = admin` e MFA TOTP/AAL2.
- A URL de retorno de recuperação precisa estar autorizada no Supabase Auth: `https://voego-air.github.io/admin.html`. A configuração do Auth não pôde ser lida nem alterada pelas ferramentas disponíveis; confirmar a allowlist no Dashboard.
- A organização Supabase foi identificada no plano **Free**. A documentação vigente do Supabase informa que Leaked Password Protection requer plano Pro ou superior. O Advisor mantém o alerta `auth_leaked_password_protection`; não é possível registrá-lo como resolvido sem mudança de plano e habilitação confirmada.
- Nenhuma Edge Function foi identificada na auditoria anterior.

## Procedimento seguro para mudanças futuras

1. Recuperar e revisar a baseline SQL real antes de declarar o schema reproduzível.
2. Criar migrations novas e incrementais em branch, nunca substituir as nove versões históricas por reconstruções aproximadas.
3. Rever RLS, grants, `USING`, `WITH CHECK`, exposição ao Data API, funções e triggers para cada nova tabela.
4. Não expor `service_role`, segredos de fornecedores, tokens de pagamento ou dados pessoais em código client-side.
5. Aplicar mudanças primeiro em ambiente não produtivo; produção e dados reais permanecem fora desta auditoria.
6. Após cada DDL aprovado, verificar o resultado com consultas read-only e os Advisors do Supabase.

**Escopo realizado:** inspeção de metadados, tabelas, constraints, índices, triggers, policies, grants, histórico de migrations e plano da organização. Nenhuma escrita SQL, migration, alteração de Auth ou mudança de plano foi executada.

## Atualização de catálogo — expressões RLS e privilégios (24/12/2026)

A consulta read-only recuperou as expressões completas das 17 policies e os grants por role. O arquivo [SCHEMA-SNAPSHOT.sql](./SCHEMA-SNAPSHOT.sql) registra o DDL observado para as cinco tabelas, constraints, índices auxiliares, função, quatro triggers, policies e privilégios de tabela. O snapshot não contém dados e não substitui os nove arquivos históricos.

### Expressões de autorização observadas

A condição administrativa comum é:

```sql
((SELECT auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
AND ((SELECT auth.jwt()) ->> 'aal') = 'aal2'
```

| Tabela | Policy | Comando | Roles | USING | WITH CHECK |
|---|---|---|---|---|---|
| articles | admins delete articles | DELETE | authenticated | condição administrativa | — |
| articles | admins insert articles | INSERT | authenticated | — | condição administrativa |
| articles | admins update articles | UPDATE | authenticated | condição administrativa | condição administrativa |
| articles | published articles and admins can read | SELECT | anon, authenticated | status='published' OR condição administrativa | — |
| destinations | admins delete destinations | DELETE | authenticated | condição administrativa | — |
| destinations | admins insert destinations | INSERT | authenticated | — | condição administrativa |
| destinations | admins update destinations | UPDATE | authenticated | condição administrativa | condição administrativa |
| destinations | published destinations and admins can read | SELECT | anon, authenticated | status='published' OR condição administrativa | — |
| newsletter_subscribers | Public can subscribe to newsletter | INSERT | anon, authenticated | — | consent IS TRUE |
| offers | admins delete offers | DELETE | authenticated | condição administrativa | — |
| offers | admins insert offers | INSERT | authenticated | — | condição administrativa |
| offers | admins update offers | UPDATE | authenticated | condição administrativa | condição administrativa |
| offers | published offers and admins can read | SELECT | anon, authenticated | status='published' OR condição administrativa | — |
| site_settings | admins delete site settings | DELETE | authenticated | condição administrativa | — |
| site_settings | admins insert site settings | INSERT | authenticated | — | condição administrativa |
| site_settings | admins update site settings | UPDATE | authenticated | condição administrativa | condição administrativa |
| site_settings | public and admins can read site settings | SELECT | anon, authenticated | key IN ('brand','contact','seo') OR condição administrativa | — |

Todas as cinco tabelas estão com RLS habilitado e FORCE ROW LEVEL SECURITY desabilitado. As políticas de UPDATE contêm simultaneamente USING e WITH CHECK.

### Grants por tabela

| Tabela | anon | authenticated | service_role |
|---|---|---|---|
| articles | SELECT | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER |
| destinations | SELECT | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER |
| newsletter_subscribers | INSERT | INSERT | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER |
| offers | SELECT | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER |
| site_settings | SELECT | SELECT, INSERT, UPDATE, DELETE | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER |

A função public.set_updated_at() possui EXECUTE para PUBLIC, anon, authenticated e service_role; owner observado: postgres. O snapshot explicita esses grants.

### Limites do snapshot

- A contagem das policies foi conferida diretamente em pg_policies: 17.
- O snapshot foi montado a partir dos metadados vivos, não do conteúdo histórico das migrations.
- Os nomes/versões das nove migrations permanecem intactos; o snapshot não falsifica autoria, datas ou intenção das migrations originais.
- Ainda falta restaurar o arquivo em um projeto descartável/homologação e comparar os catálogos. Essa validação pertence à etapa posterior de integração/testes finais e não foi executada.