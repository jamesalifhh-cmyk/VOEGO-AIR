# VOEGO AIR — Assistente de Viagens

Extensão Manifest V3 com uma única base de código para Google Chrome, Microsoft Edge e navegadores compatíveis com Chromium.

## Funcionalidades

- Busca local em 12 destinos iniciais, por cidade, país ou região.
- Favoritos persistidos no armazenamento local do navegador.
- Planejador de viagem com destino, datas e anotações.
- Validação de datas e opção para limpar o planejamento.
- Atalhos para destinos, guias e checklist do site VOEGO AIR.
- Interface em português e identidade visual VOEGO AIR.
- Sem publicidade, afiliação, links de comissão, analytics ou coleta remota de dados.

## Privacidade e permissões

A única permissão solicitada é `storage`, usada para manter favoritos e planejamento no próprio navegador. A extensão não lê abas, histórico, páginas visitadas, localização ou dados de formulários de outros sites. Os dados não são enviados a servidores.

Os links externos são apenas atalhos para páginas públicas do VOEGO AIR.

## Gerar a extensão pronta para instalar

É necessário Python 3.9 ou superior. A partir da pasta raiz do repositório, execute:

```bash
python extension/tools/build.py
```

O comando cria os ícones PNG e gera `dist/voego-air-extension.zip`.

## Instalar para teste

1. Extraia o ZIP em uma pasta.
2. Abra `chrome://extensions` no Chrome ou `edge://extensions` no Edge.
3. Ative **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação**.
5. Selecione a pasta extraída `extension`.

## Publicação

A mesma extensão pode ser enviada à Chrome Web Store e à Microsoft Edge Add-ons. Cada loja exige cadastro de desenvolvedor, envio do pacote e análise própria. A publicação não é automática.

- Política de privacidade da extensão: [privacy.html](./privacy.html).
- Textos, declarações e checklist das lojas: [STORE_LISTING.md](./STORE_LISTING.md).

## Estrutura

- `manifest.json`: configuração Manifest V3.
- `popup.html`: interface.
- `popup.css`: estilos.
- `popup.js`: busca, favoritos e planejamento.
- `tools/build.py`: geração dos ícones e pacote ZIP.
