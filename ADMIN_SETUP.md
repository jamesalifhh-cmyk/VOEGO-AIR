# Configuração do primeiro administrador — VOEGO AIR

O painel administrativo está em `/admin.html`. O acesso é protegido pelo Supabase Auth e pelas políticas RLS existentes: somente usuários com `app_metadata.role = admin` podem gerenciar conteúdo.

## Criar a conta administrativa

1. No Supabase, abra o projeto `iktcdnqwpkurwnmodfqc`.
2. Acesse **Authentication → Users** e crie/invite o e-mail que será usado pelo administrador.
3. Depois que a conta aparecer na lista, abra **SQL Editor** e execute o comando abaixo, substituindo o e-mail pelo e-mail exato da conta:

```sql
update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = lower('SEU_EMAIL_AQUI');
```

4. Faça login em `/admin.html` com esse e-mail e a senha criada. Se já estava conectado antes da promoção, saia e entre novamente para renovar o token.

## URL de recuperação e autenticação em dois fatores

1. Em **Authentication → URL Configuration**, mantenha a URL principal do site configurada.
2. Adicione à lista de URLs de redirecionamento permitidas a URL exata do painel publicado, atualmente:
   `https://jamesalifhh-cmyk.github.io/VOEGO-AIR/admin.html`
3. O painel solicita configuração de TOTP no primeiro acesso administrativo e exige nível de autenticação `aal2` antes de exibir o conteúdo administrativo.
4. Se o domínio ou caminho de hospedagem mudar, atualize a allowlist do Supabase Auth para o novo endereço. O painel usa a origem e o caminho da implantação atual para o fluxo de recuperação de senha.

## Reforço de segurança recomendado

No Supabase, abra **Authentication → Settings** e habilite **Leaked Password Protection**. O Security Advisor do projeto reportou essa proteção desativada na auditoria de 24/12/2026. A alteração não foi aplicada automaticamente porque exige uma mudança de configuração de autenticação que pode afetar o login dos usuários existentes.

## O que o painel administra

- **Destinos:** título, slug, país, região, resumo, descrição, imagem, destaque e publicação.
- **Ofertas:** categoria, parceiro, resumo, link externo, indicação de afiliado, destaque e publicação.
- **Artigos:** categoria, resumo, conteúdo, imagem, tempo de leitura e publicação.

Rascunhos não são exibidos aos visitantes. Não coloque senhas, chaves secretas ou credenciais de parceiros nos campos de conteúdo.

## Segurança

- A chave publishable/anon usada no navegador é pública por definição.
- A chave `service_role` não é incluída no site nem no painel.
- O painel valida a função administrativa no `app_metadata`, que não pode ser alterado pelo próprio usuário pelo fluxo normal de perfil.
- As tabelas de conteúdo permanecem protegidas por RLS.
