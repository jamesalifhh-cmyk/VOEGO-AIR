# VOEGO AIR — Extensão para navegadores

Extensão Manifest V3 com uma única base de código para navegadores Chromium, incluindo Google Chrome e Microsoft Edge.

## Funcionalidades da versão inicial

- Busca local em uma seleção inicial de destinos.
- Favoritos persistidos no armazenamento local do navegador.
- Planejamento simples de viagem com destino, datas e anotações.
- Atalhos para destinos, guias e checklist do site VOEGO AIR.
- Sem publicidade, links de afiliados, rastreamento de comissão ou coleta de dados nesta versão.

## Estrutura

- `manifest.json`: configuração Manifest V3.
- `popup.html`: interface da extensão.
- `popup.css`: identidade visual.
- `popup.js`: busca, favoritos e planejamento.

## Instalação para testes

1. Abra `chrome://extensions` no Chrome ou `edge://extensions` no Edge.
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione esta pasta `extension`.

## Compatibilidade

O projeto usa Manifest V3 e a API `storage` da plataforma de extensões Chromium. A mesma pasta pode ser carregada nos dois navegadores. A publicação nas lojas é feita separadamente, seguindo os processos de cada loja.

## Privacidade

Favoritos e planejamento ficam em `chrome.storage.local` no navegador do usuário. A extensão não envia essas informações para o site ou para um servidor. Os links externos são atalhos para páginas públicas do VOEGO AIR.
