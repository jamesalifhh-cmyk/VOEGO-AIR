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
