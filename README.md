# VOEGO AIR

Plataforma de inspiração e planejamento de viagens, com site estático, CMS administrativo protegido e um runtime de agente em desenvolvimento.

> **Estado atual:** o site institucional oficial está publicado em https://voego-air.github.io/ pelo repositório separado VOEGO-air/voegoair.github.io. Este repositório permanece como fonte de engenharia e histórico. Na homepage da branch main do repositório legado, a tela de manutenção em tela cheia foi removida pelo PR #43, mas um selo visual obsoleto MANUTENÇÃO foi reintroduzido depois; a remoção está em revisão no PR #45. O redesign 2.0 e o runtime avançado do Agent continuam isolados em PRs e não devem ser tratados como produção integrada.

## Arquitetura

- **Site público:** HTML, CSS e JavaScript estáticos, com assets em `assets/`.
- **Hospedagem oficial:** GitHub Pages no repositório VOEGO-air/voegoair.github.io; o deploy e os checks passaram no commit 350eb5cbc363861b626e2289a9f12777909afead. O repositório legado também possui histórico e workflows próprios de Pages; sua PR #25 não controla o host oficial da organização.
- **CMS e autenticação:** Supabase. O painel fica em `admin.html`; o acesso administrativo exige `app_metadata.role = admin` e autenticação multifator TOTP no nível `aal2`.
- **Dados públicos:** as tabelas de destinos, artigos e ofertas são protegidas por RLS. A prévia VOEGO AIR 2.0 em PR consulta destinos publicados; essa integração CMS ainda não substitui o site principal em manutenção. A chave publishable pode estar no navegador; nunca publique `service_role`, tokens privados ou senhas.
- **Mapas e dados geográficos:** OpenStreetMap é a prioridade arquitetural para futuras experiências de mapas.
- **Agent:** runtime isolado em `agent-runtime-claude/`, com integrações e especialistas em desenvolvimento por PRs. Jobs do GitHub Actions são finitos; não constituem um processo contínuo em segundo plano.
- **Fornecedores de viagens:** o adaptador Skyscanner e os testes manuais protegidos estão em PRs. Não há validação de acesso comercial nem busca real homologada.

## Estrutura principal

| Caminho | Responsabilidade |
|---|---|
| `index.html` e páginas HTML da raiz | Site estático público |
| `assets/` | Estilos, imagens, ícones e recursos compartilhados |
| `admin.html` | Painel administrativo Supabase |
| `ADMIN_SETUP.md` | Preparação segura do primeiro administrador |
| `supabase/SCHEMA-REFERENCE.md` | Fotografia somente leitura do schema remoto, RLS, grants e migrations observadas |
| `scripts/validate_site.py` | Verificações de HTML, SEO, acessibilidade, PWA e referências |
| `.github/workflows/` | CI e automações do GitHub |
| `agent-runtime-claude/` | Runtime do agente e integrações em evolução |
| `extension/` | Extensão do projeto |

## Executar localmente

Requisitos: Python 3.12 ou superior para as verificações do site. O site público não exige build de frontend.

~~~bash
python -m http.server 8000
~~~

Abra `http://localhost:8000` no navegador.

Para validar o site:

~~~bash
python scripts/validate_site.py
~~~

Se a branch contiver os testes de publicação GitHub Pages:

~~~bash
python scripts/test_build_pages.py
python scripts/build_pages.py --output dist
~~~

O diretório `dist/` é um artefato de build; não publique manualmente a partir dele sem aprovação.

## Segurança e privacidade

- Não armazene chaves privadas em HTML, JavaScript, commits ou artefatos públicos.
- Nunca use a chave Supabase `service_role` no navegador.
- Preserve RLS em todas as tabelas públicas e revise políticas antes de ampliar permissões.
- O painel administrativo exige papel administrativo no `app_metadata` e MFA TOTP/AAL2.
- Não faça chamadas pagas de fornecedores, reservas, pagamentos, reembolsos, publicação ou merge sem a autorização correspondente.
- Dados de newsletter são pessoais; não habilite coleta sem consentimento explícito, aviso de privacidade e controles contra abuso.

## Estado das entregas

As PRs de redesign, Agent, Skyscanner, contratos de comércio (#48) e contratos de suporte/operações (#49), além da publicação Pages legada, permanecem em revisão. As PRs #48 e #49 preparam somente contratos de domínio e rascunhos; não habilitam reservas, pagamentos, mensagens, campanhas ou operações reais. Uma PR draft pode ter CI aprovado sem que o código esteja integrado ou homologado. Consulte o checklist mestre `PROJECT-STATUS.md` na branch `docs/project-status-checklist` e as PRs [#48 — contratos de reservas e pagamentos](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/pull/48) e [#49 — contratos de suporte, marketing e operações](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/pull/49) para o escopo dessas entregas em revisão. Os documentos correspondentes serão disponibilizados junto com suas branches dependentes.

## Fluxo de contribuição

1. Leia o estado da branch e as PRs dependentes antes de alterar código.
2. Trabalhe em uma branch isolada e preserve a ordem de dependências.
3. Execute os validadores e testes relevantes.
4. Registre evidências e limites no checklist.
5. Abra PR draft para revisão.
6. Não faça merge, deploy ou chamadas externas sensíveis sem autorização.
