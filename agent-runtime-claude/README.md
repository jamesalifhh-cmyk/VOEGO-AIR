# VOEGO AIR — Claude API Runtime

Integração server-side da Claude API para o Super Agent, sem Vercel/Eve e sem expor credenciais no site estático do GitHub Pages.

## Arquitetura

- API oficial Anthropic Messages: `POST https://api.anthropic.com/v1/messages`.
- Cliente Node.js nativo, sem dependência externa nesta primeira camada.
- Modelo padrão: `claude-sonnet-5-6`, configurável por `ANTHROPIC_MODEL`.
- Chave lida exclusivamente de `ANTHROPIC_API_KEY`.
- Suporte opcional a `ANTHROPIC_WORKSPACE_ID`, timeout, cancelamento e validação de entradas.
- O módulo não grava prompts, respostas ou credenciais em disco/logs.

## Configuração local

Requisitos: Node.js 22 ou superior.

```sh
cd agent-runtime-claude
npm test
```

Para uma chamada real, configure `ANTHROPIC_API_KEY` no ambiente privado e execute:

```sh
npm run smoke
```

O teste real envia apenas uma mensagem curta e imprime metadados de conectividade e uso; não imprime a chave nem o texto da resposta.

## GitHub Actions

Adicione o segredo `ANTHROPIC_API_KEY` em Settings → Secrets and variables → Actions → New repository secret. Opcionalmente, adicione `ANTHROPIC_MODEL` como variável. Não use secrets em workflows de forks.

O workflow `Claude API validation` executa testes simulados em pull requests e permite uma verificação real manual pela opção `live_smoke_test`. O teste manual deve ser executado na branch padrão após o workflow estar disponível nela. A chamada real pode gerar cobrança na conta Anthropic.

## Limites desta entrega

Esta camada fornece conexão autenticada com Claude e teste automatizado. Ela ainda não concede à Claude acesso ao GitHub, arquivos, ferramentas ou permissões do Super Agent. A orquestração multi-modelo e as ferramentas de execução serão integradas em uma etapa separada, com permissões mínimas e aprovação humana para alterações externas.

## Segurança

Nunca coloque chaves em arquivos, commits, issues, comentários, frontend, GitHub Pages ou nesta conversa. Se uma chave for exposta, revogue-a imediatamente no Anthropic Console.
