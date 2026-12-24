# VOEGO AIR 2.0 — integração segura na homepage

Este documento define como incorporar a prévia aprovada ao site principal sem perder os recursos existentes. **Nenhuma alteração na homepage de `main`, publicação ou implantação é autorizada por este plano.**

## Fonte de verdade

- A homepage oficial continua sendo `index.html` na branch `main`.
- O redesign permanece isolado em `design-preview/index.html` enquanto a PR #8 estiver em revisão.
- O código de produção e as configurações existentes não devem ser substituídos em bloco pelo HTML da prévia.

## Recursos que precisam ser preservados

| Recurso atual | Tratamento na integração |
|---|---|
| `index.html` | Manter como ponto de entrada; incorporar o corpo e o sistema visual 2.0 somente após aprovação. |
| Manifest PWA e ícones | Preservar `manifest.webmanifest`, `assets/voego-app-icon.svg` e os links de instalação. |
| Service worker | Preservar estratégia offline e rotas; atualizar a versão do cache depois da troca aprovada da homepage. |
| SEO e dados estruturados | Manter descrição, canonical/OG e JSON-LD da organização e do site; remover apenas o `noindex,nofollow` que pertence exclusivamente à prévia. |
| Sentry e privacidade | Preservar a instrumentação existente sem introduzir PII, tokens ou dados de formulários nos eventos. |
| Páginas e rotas existentes | Manter `destinos.html`, `viagens.html`, `ofertas.html`, `digital.html`, `guias.html`, `sobre.html`, `privacidade.html` e `termos.html`. |
| Segurança e navegação | Preservar `_headers`, `_redirects`, `robots.txt` e `404.html`. |
| Sitemap | Manter as URLs atuais; revisar somente se páginas públicas forem realmente adicionadas ou removidas. |

## Ajustes obrigatórios antes da integração

1. Migrar o layout da prévia para o `index.html` oficial por alteração controlada, sem apagar os metadados, scripts de PWA ou instrumentação existentes.
2. Trocar os links relativos da prévia `../privacidade.html` e `../termos.html` pelos caminhos da raiz `privacidade.html` e `termos.html`.
3. Remover `noindex,nofollow` da página oficial e definir metadados canônicos/OG corretos para a URL pública do GitHub Pages.
4. Preservar o registro do service worker e incrementar o identificador do cache para que dispositivos não permaneçam com a homepage antiga.
5. Conferir contraste, navegação por teclado, foco, menu mobile, formulário e links em telas pequenas.
6. Validar a pesquisa por categoria: voos (origem/destino/ida/retorno), hospedagem e veículos (intervalo de datas), experiências, pacotes e seguro. Os links são montados com a API URL e abertos com `noopener,noreferrer`; a página deve informar que preço e disponibilidade não são verificados e que nenhuma reserva é criada.
7. Manter o aviso de parceiros/afiliados até que programas e URLs oficiais estejam efetivamente configurados.
8. Executar `python scripts/validate_design_preview.py` e `python scripts/validate_site.py`; revisar também manualmente o PWA, páginas legais, rotas e modo offline.

## Sequência de integração quando houver aprovação

1. Criar uma branch de integração baseada em `main`.
2. Aplicar apenas as mudanças necessárias em `index.html` e, se necessário, na versão do cache do service worker.
3. Não substituir `manifest.webmanifest`, ícones, páginas legais, sitemap, redirects, headers ou configuração de deploy.
4. Abrir uma PR draft para revisão visual, funcional, SEO, acessibilidade e PWA.
5. Aguardar CI e revisão humana.
6. Não fazer merge, ativar Pages, publicar ou alterar produção sem autorização explícita.

## CMS Supabase na prévia

- A prévia consulta somente `destinations` com `status = published`, ordena os destaques e limita o retorno a cinco itens.
- A consulta usa a chave publishable pública e depende das políticas RLS do projeto; nenhuma chave `service_role` é enviada ao navegador.
- O catálogo dinâmico é renderizado com `textContent` e elementos DOM; imagens precisam usar HTTPS.
- Se a API, a conexão ou a consulta falhar, os cinco cards estáticos de demonstração permanecem como fallback.
- A prévia não grava dados, não acessa assinantes da newsletter, não lê configurações privadas e não afirma preço ou disponibilidade.

## Fora do escopo desta prévia

- Integração de inventário, tarifas, reservas, pagamento ou disponibilidade ao vivo.
- Cadastro de clientes, newsletter ou coleta de dados pessoais.
- Links afiliados não verificados ou parcerias ainda não formalizadas.
- Troca do host para Vercel. A estratégia permanece GitHub-first e GitHub Pages.

## Rollback

A homepage oficial atual em `main` permanece intacta enquanto a prévia estiver isolada. Se uma futura PR de integração apresentar regressão, basta rejeitar/reverter essa PR; não será necessário recuperar arquivos PWA ou rotas que este plano determina preservar.
