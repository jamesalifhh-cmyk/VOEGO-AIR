-- VOEGO AIR — auditoria read-only de RLS, grants e defaults
-- Executar apenas como SELECT no SQL Editor/MCP; este arquivo não contém DDL/DML.

SELECT
  t.schemaname,
  t.tablename,
  t.tableowner,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced,
  has_table_privilege('anon', format('%I.%I', t.schemaname, t.tablename), 'SELECT') AS anon_select,
  has_table_privilege('anon', format('%I.%I', t.schemaname, t.tablename), 'INSERT') AS anon_insert,
  has_table_privilege('anon', format('%I.%I', t.schemaname, t.tablename), 'UPDATE') AS anon_update,
  has_table_privilege('anon', format('%I.%I', t.schemaname, t.tablename), 'DELETE') AS anon_delete,
  has_table_privilege('anon', format('%I.%I', t.schemaname, t.tablename), 'MAINTAIN') AS anon_maintain,
  has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'SELECT') AS authenticated_select,
  has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'INSERT') AS authenticated_insert,
  has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'UPDATE') AS authenticated_update,
  has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'DELETE') AS authenticated_delete,
  has_table_privilege('authenticated', format('%I.%I', t.schemaname, t.tablename), 'MAINTAIN') AS authenticated_maintain,
  has_table_privilege('service_role', format('%I.%I', t.schemaname, t.tablename), 'SELECT') AS service_role_select,
  has_table_privilege('service_role', format('%I.%I', t.schemaname, t.tablename), 'INSERT') AS service_role_insert,
  has_table_privilege('service_role', format('%I.%I', t.schemaname, t.tablename), 'UPDATE') AS service_role_update,
  has_table_privilege('service_role', format('%I.%I', t.schemaname, t.tablename), 'DELETE') AS service_role_delete,
  has_table_privilege('service_role', format('%I.%I', t.schemaname, t.tablename), 'MAINTAIN') AS service_role_maintain
FROM pg_tables t
JOIN pg_class c ON c.relname = t.tablename
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.schemaname
WHERE t.schemaname = 'public'
ORDER BY t.tablename;

SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual AS using_expression,
  with_check AS with_check_expression
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

SELECT
  pg_get_userbyid(d.defaclrole) AS object_creator_role,
  coalesce(n.nspname, '*') AS schema_name,
  CASE d.defaclobjtype
    WHEN 'r' THEN 'tables'
    WHEN 'f' THEN 'functions'
    ELSE d.defaclobjtype::text
  END AS object_type,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE d.defaclnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
ORDER BY object_creator_role, object_type, grantee, privilege_type;

SELECT
  n.nspname AS schema_name,
  p.proname AS routine_name,
  pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  p.prosecdef AS security_definer,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
WHERE n.nspname = 'public'
  AND p.prokind IN ('f', 'p')
ORDER BY p.proname, grantee, a.privilege_type;
