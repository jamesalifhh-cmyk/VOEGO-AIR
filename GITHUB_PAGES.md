# Publicação da VOEGO AIR no GitHub Pages

O site público usa o GitHub Pages como destino principal. A URL de projeto prevista e já usada nos metadados SEO é:

`https://jamesalifhh-cmyk.github.io/VOEGO-AIR/`

## Fluxo de publicação

- O workflow `.github/workflows/pages.yml` publica somente quando `github.ref == refs/heads/main`; o job bloqueia dispatch manual iniciado em qualquer outra branch.
- Pull requests executam apenas a validação de qualidade e a montagem de um artefato temporário; não publicam o site.
- O workflow configura o Pages, monta o diretório `dist`, envia o artefato e faz o deploy pelo ambiente `github-pages`.
- A ação de configuração tenta habilitar o GitHub Pages automaticamente. A primeira execução deve ser conferida em **Settings → Pages** e em **Actions → Deploy VOEGO AIR to GitHub Pages**.

## Conteúdo publicado

`scripts/build_pages.py` usa uma lista permitida: páginas HTML da raiz, `assets/`, `manifest.webmanifest`, `service-worker.js`, `robots.txt` e `sitemap.xml`. O arquivo `.nojekyll` é gerado no artefato.

O build não publica diretórios de runtime do Agent, extensão, configurações de outros provedores de hospedagem, arquivos ZIP ou a pasta de workflows. Os testes automatizados verificam essa fronteira.

## Rotas e cabeçalhos

As páginas usam links relativos para arquivos `.html`, compatíveis com o subcaminho `/VOEGO-AIR/`. O GitHub Pages não interpreta o arquivo `_redirects` nem o arquivo `_headers`; portanto, rotas limpas e cabeçalhos HTTP personalizados desses provedores não são presumidos no Pages. Os metadados canônicos, sitemap, manifest e service worker já usam o escopo do site de projeto.

## Segurança

O workflow não publica pull requests e não injeta segredos. O painel `admin.html` é distribuído como interface estática; sua autorização continua dependendo do Supabase Auth e das políticas RLS. Nunca adicionar chaves `service_role`, tokens privados ou credenciais de fornecedores ao artefato.
