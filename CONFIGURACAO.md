# VOEGO AIR — configuração e operação

## O que já existe
- Site público em HTML responsivo: `index.html`.
- Página de privacidade: `privacidade.html`.
- Termos de uso: `termos.html`.
- Painel de conteúdo: `admin.html`.
- Banco Supabase com tabelas `destinations`, `offers`, `articles` e `site_settings`.
- O site lê do Supabase apenas conteúdos com estado `published`.
- O painel permite cadastrar, editar, publicar e excluir destinos, oportunidades e artigos.
- As tabelas têm RLS habilitada. A leitura pública é limitada a conteúdos publicados; gravações dependem do papel administrativo.

## Abrir o painel
Depois que a versão for implantada, o painel ficará em `/admin.html`. O painel não possui cadastro aberto. Entre com uma conta criada no Supabase Auth e autorizada como administradora.

## Autorizar a primeira conta administradora
1. No Supabase, abra **Authentication → Users** e crie/convide a conta de e-mail que será usada pela administração.
2. Abra **SQL Editor** no projeto correto.
3. Substitua o e-mail de exemplo na consulta abaixo pelo e-mail exato da conta criada e execute:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
  || '{"role":"admin"}'::jsonb
where email = 'SEU_EMAIL_DE_ADMIN';
```

4. Saia e entre novamente no painel para renovar a sessão.
5. Não atribua esse papel a visitantes ou usuários comuns. A permissão administrativa dá acesso de escrita ao conteúdo do site.

## Como publicar conteúdo
- **Oportunidades:** escolha uma categoria (flight, stay, tour, car, digital ou other), informe o endereço de destino e deixe o status como `draft` até revisar.
- **Destinos:** preencha nome, país/região, resumo e imagem.
- **Guias:** preencha título, resumo e corpo do artigo.
- Só selecione `published` quando o conteúdo estiver revisado e os links forem válidos.

## Afiliados e rastreamento
Os links externos atualmente visíveis são links comuns, sem identificação de afiliado. Nenhuma comissão está sendo rastreada. Quando os programas de afiliados forem retomados, será necessário:
1. concluir a inscrição e obter aprovação em cada programa;
2. receber os links oficiais de afiliado e parâmetros de rastreamento;
3. substituir os links genéricos no painel e marcar corretamente a oferta como afiliada;
4. testar o destino e informar claramente a relação comercial ao visitante.

As plataformas de afiliados foram deixadas para uma etapa posterior, conforme o planejamento do projeto. Não invente códigos ou IDs de comissão.

## Segurança
- A chave `sb_publishable_...` usada no navegador é uma chave pública de baixo privilégio e depende das políticas RLS.
- Nunca coloque uma chave `sb_secret_...`, `service_role`, senha do banco ou outro segredo em HTML, JavaScript do navegador ou GitHub.
- A proteção de escrita está no banco (RLS), não apenas na interface do painel.
- Antes de tornar o site público, revisar conteúdo, contato, privacidade, termos, imagens, links e acesso administrativo.

## Pendências antes do lançamento
- Confirmar domínio definitivo e e-mail oficial de contato.
- Criar a primeira conta administradora e testar o painel.
- Publicar conteúdo real e revisar imagens e links.
- Retomar os programas de afiliados e substituir os links genéricos apenas depois da aprovação e entrega dos links oficiais.
- Configurar analytics, Search Console, automações e redes sociais numa etapa posterior.
- Fazer uma implantação de pré-visualização e testar no celular antes de decidir sobre publicação pública.
