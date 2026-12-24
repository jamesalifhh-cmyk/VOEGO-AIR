# VOEGO AIR — checklist mestre do projeto

Este arquivo é a referência contínua das 12 fases. Uma fase só é marcada como concluída quando a implementação estiver integrada na branch principal e a validação correspondente estiver comprovada. PR em rascunho, CI isolado ou teste com mocks não equivalem a homologação de produção.

## Legenda

- [x] Concluído e integrado na branch principal, com validação comprovada.
- [~] Preparação técnica concluída em branch/PR, pronta para revisão e integração; ainda não homologada como parte do produto integrado.
- [ ] Reservado para integração/testes finais ou bloqueado por fornecedor, credencial, custo, painel externo ou autorização.
- **Parcial** indica que existe preparação técnica, mas a fase ainda não está integrada/homologada.

## Fundação Supabase — referência do schema observada

- A auditoria read-only foi ampliada para confirmar colunas, constraints, índices, triggers, políticas RLS e grants das cinco tabelas públicas.
- O arquivo `supabase/SCHEMA-REFERENCE.md` registra o estado observado, contagens, políticas, limites de Auth e as nove versões remotas de migrations.
- A organização Supabase está no plano **Free**. A documentação oficial informa que Leaked Password Protection exige Pro ou superior; o alerta de segurança permanece pendente e não foi alterado.
- Os corpos SQL originais das nove migrations não foram retornados pelas ferramentas. Foi criado `supabase/SCHEMA-SNAPSHOT.sql`, um snapshot DDL derivado do catálogo vivo, e ampliada a documentação de `supabase/SCHEMA-REFERENCE.md`. O snapshot não é apresentado como histórico original nem foi aplicado; sua restauração e comparação em homologação permanecem para a etapa de integração/testes finais.

## Fases

### 1. Fundação e arquitetura
- [~] Auditoria de arquitetura, inventário Supabase, schema reference/snapshot e preparação de contratos documentados em branches.
- [ ] Arquitetura final integrada e aprovada na branch principal.
- [ ] Contratos entre site, Agent, serviços e dados homologados.
- [ ] Ambientes de desenvolvimento, homologação e produção comprovados.

**Estado:** parcial. Há runtime e contratos em branches. O projeto Supabase está ativo (`ACTIVE_HEALTHY`) e possui esquema CMS com cinco tabelas públicas protegidas por RLS. O snapshot DDL e o inventário de policies/grants agora estão versionados em branch; as nove migrations históricas continuam sem seus corpos SQL originais, e o snapshot ainda não foi restaurado/comparado em homologação. Os ambientes também não foram comprovados.

### 2. Redesign VOEGO AIR 2.0
- [~] Prévia do redesign VOEGO AIR 2.0 implementada em branch, com CMS read-only, fallback e validação estática.
- [ ] Redesign integrado na branch principal.
- [ ] Responsividade e acessibilidade validadas nos dispositivos-alvo.
- [ ] Navegação e fluxos reais conectados aos serviços.

**Estado:** em andamento; PR #8 permanece em rascunho e não mesclada. A prévia agora consulta o CMS Supabase em modo somente leitura para carregar até cinco destinos publicados, com chave publishable, RLS, renderização via DOM seguro, imagens HTTPS e fallback estático. O validador automatizado foi ampliado para verificar esses limites. Workflows #51508799410 (prévia) e #51508799423 (qualidade do site) passaram no head atualizado; nenhuma publicação foi realizada.

### 3. Motor Super Agent
- [~] Runtime GitHub-first, orquestração multiárea, executor isolado, auditoria e workflows protegidos preparados em PRs draft.
- [ ] Runtime completo integrado e executável no ambiente oficial.
- [ ] Planejamento, roteamento, ferramentas, memória operacional e execução multi-etapas homologados.
- [x] Cliente Anthropic nativo integrado na branch principal por PR #21.
- [~] Adaptador OpenAI Responses e revisão cruzada Claude/OpenAI preparados em PRs #23/#24; hardening de privacidade, consentimento, SHA imutável e checkout sem credenciais concluído. Heads atuais #23 (`d99a21c5f01785af53b5a9453539483e49e5a037`) e #24 (`5e392a845507a3631d03f257b543eb9abccfce6b`); CI anterior não cobre esses heads. Homologação multiprovedor e integração continuam reservadas.

**Estado:** preparação técnica ampla concluída em branches: runtime GitHub-first, oito departamentos, loop de ferramentas, planejamento multiárea, orçamento, auditoria, adaptador de escrita isolado, workflows manual/recorrente e hardening de permissões. PRs #9/#33/#36/#39 e #23/#24 seguem draft/empilhadas; integração no produto oficial e homologação multiprovedor ficam para a etapa reservada.

### 4. Oito departamentos e 48 especialistas
- [~] 48 especialistas distribuídos pelos oito departamentos e permissões específicas implementados nas PRs #10–#20.
- [ ] Catálogo completo integrado na branch principal.
- [ ] Roteamento, permissões departamentais e execução de especialistas homologados.
- [ ] Testes integrados de ponta a ponta após merge.

**Estado:** catálogo de 48 especialistas e permissões por departamento preparados nas PRs #10–#20; o runtime valida a seleção e os limites. Integração e homologação dos perfis continuam reservadas.

### 5. Segurança, permissões e auditoria
- [~] Gating de chamadas pagas, conectores, escrita, tokens e cadeia de suprimentos preparado e verificado estaticamente nas branches.
- [ ] Modelo de permissões e aprovações integrado e homologado.
- [ ] Auditoria e trilhas operacionais validadas no ambiente real.
- [ ] Gestão e rotação de credenciais testadas sem exposição de segredos.

**Estado:** preparação de segurança concluída em branches: permissões read-only por padrão, aprovações independentes para chamadas pagas/conectores/escritas, segredos restritos à etapa final, Actions fixadas por SHA, checkout sem credenciais persistentes, validadores de regressão e hardening de privacidade. No Supabase, RLS e policies foram auditadas; seguem externos a allowlist real de redirects e Leaked Password Protection (plano Free, requisito Pro+). Nenhuma configuração Auth foi alterada.

### 6. Pesquisa de viagens
- [~] Busca, autosuggest, refresh, detalhes e ranking Skyscanner implementados em branches, com teste real separado e protegido.
- [ ] Pesquisa de voos conectada à experiência do site e integrada na branch principal.
- [ ] Autosuggest de cidades/aeroportos homologado com acesso real.
- [ ] Atualização de tarifas e apresentação de itinerários homologadas.
- [ ] Pesquisa de hospedagem, veículos e experiências integrada.

**Estado:** preparação funcional concluída em branches: adaptador Flights Live Prices v3, autosuggest, refresh, detalhes, ordenação, verificação local de prontidão e workflow live com duas aprovações. PRs #26–#32 seguem draft. Os sete heads finais passaram automaticamente em `npm test`, `npm run check`, verificação de timeout/AbortSignal/deep links e validação de SHA/checkout (runs #51662974033, #51662980555, #51662987013, #51662993338, #51663000142, #51663294239 e #51663303752). Não houve chamada real à Skyscanner; acesso comercial, credencial e smoke test real dependem de aprovação externa.

### 7. Integrações com fornecedores e inventário
- [~] Onboarding, diagnóstico local e workflow live de uma busca + refresh com dupla aprovação preparados; credencial e acesso comercial continuam externos.
- [ ] Acesso comercial Skyscanner aprovado e credencial válida confirmada.
- [ ] Teste real de busca e atualização de tarifa concluído.
- [ ] Contratos de fornecedores adicionais e fallback homologados.
- [ ] Monitoramento de preço, disponibilidade, limites e erros em produção.

**Estado:** preparação técnica do adaptador e do workflow concluída em branches; nenhum endpoint/segredo foi exposto e nenhuma chamada real foi executada. Restam aprovação comercial/credencial Skyscanner, smoke test real aprovado e validação de operação.

### 8. Reservas, alterações e cancelamentos
- [~] Contrato de reserva, máquina de estados, allowlist e proposta SQL de persistência idempotente/ledger preparados em PR #48.
- [ ] Fornecedor de reservas aprovado e integrado.
- [ ] Criação, consulta, alteração e cancelamento homologados.
- [ ] Idempotência, reconciliação e tratamento de falhas testados.

**Estado:** contratos de reserva prontos e operações bloqueadas por padrão. PR #48 também contém a proposta DDL `supabase/COMMERCE-LEDGER-PROPOSAL.sql`: chaves únicas com hash SHA-256, ledger de eventos imutável, RLS sem acesso público, grants mínimos e algoritmo transacional documentado. A proposta não foi aplicada. Adapter transacional, escolha de fornecedor, credenciais e homologação ficam para a integração autorizada.

### 9. Pagamentos e reembolsos
- [~] Intenção de pagamento, controle de valor/versão, restrição de dados e proposta SQL de ledger preparada em PR #48.
- [ ] Provedor de pagamentos aprovado e integrado.
- [ ] Autorização, captura, estorno e reembolso homologados.
- [ ] Reconciliação financeira, antifraude e trilha de auditoria validadas.

**Estado:** intenção de pagamento, estado/versão, limites de captura/reembolso e proposta de persistência durável estão preparados na PR #48. Checkout, autorização, captura, void e refund permanecem bloqueados; nenhum PSP foi escolhido, nenhum segredo provisionado e nenhum pagamento foi processado. Adaptador de PSP, webhooks, reconciliação e homologação ficam para integração após aprovação.

### 10. Suporte, marketing e operações
- [~] Contratos draft-only de suporte, marketing afiliado e operações, com runbook e rollback, preparados em PR #49.
- [ ] Fluxos reais de suporte integrados e homologados.
- [ ] Marketing conectado às plataformas autorizadas, com publicação controlada.
- [ ] Operações, filas, incidentes e escalonamento validados.

**Estado:** parcial. Além do CMS e painel administrativo existentes, a PR #49 adiciona contratos somente de rascunho para resposta de suporte, conteúdo de marketing com disclosure afiliado e planos operacionais com pré-condições e rollback. Envio ao cliente, publicação, campanhas, deploy, migrations, rotação de segredos e mudanças de permissões permanecem bloqueados. Nenhuma plataforma externa de suporte ou marketing foi conectada. PR #49 está aberta, draft e depende da PR #48.

### 11. Integração e homologação
- [ ] Cadeia de PRs dependentes integrada na ordem correta.
- [ ] Testes integrados entre site, Agent, fornecedores e dados aprovados.
- [ ] Homologação funcional, segurança, privacidade e resiliência concluídas.
- [ ] Testes reais externos autorizados e documentados.

**Estado:** pendente. CI de branches comprova testes automatizados, não homologação ponta a ponta nem disponibilidade real dos fornecedores.

### 12. Lançamento, monitoramento e expansão
- [x] Site institucional estático publicado via GitHub Pages, com workflow de deploy e quality checks aprovados.
- [ ] Aprovação de lançamento do produto completo e publicação dos fluxos operacionais em produção.
- [ ] Monitoramento, alertas, métricas, backups e resposta a incidentes ativos.
- [ ] Plano de suporte, continuidade e expansão aprovado.

**Estado:** parcial. O site estático foi publicado pelo GitHub Pages no repositório oficial da organização VOEGO-air/voegoair.github.io, com deploy e quality checks aprovados no commit 350eb5cbc363861b626e2289a9f12777909afead. Isso confirma a publicação do site institucional, mas não a homologação dos fluxos de fornecedores, reservas, pagamentos, monitoramento operacional e do Agent.

## Novas entregas contratuais — 24/12/2026

| PR | Fase | Implementação preparada | Estado real |
|---|---:|---|---|
| [#48 — contratos de comércio](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/pull/48) | 8 e 9 | Máquinas de estado, allowlists, hardening de privacidade e proposta SQL para reservas, payment intents e ledger append-only com hashes/idempotência. | Draft aberto; head `cd9cb1d166a2e166ba50f9d660f7a99c61634428`; base PR #39. SQL não aplicado; adapter transacional, fornecedor/PSP e testes continuam pendentes. |
| [#49 — contratos de suporte e operações](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/pull/49) | 10 | Rascunhos de atendimento, marketing afiliado e planos operacionais com rollback; runbook de incidentes, conciliação, privacidade e escalonamento. | Draft aberto; head `0c8904bd6f7dfe00c6c52b126210347a4af39902`; `mergeable=false` após avanço da base #48. Rebase reservado à integração; plataformas externas não conectadas. |

Os arquivos de teste foram adicionados como especificações executáveis, mas permanecem sem execução conforme o escopo desta etapa. A existência de contratos não muda o estado de homologação de produção.

A documentação de seleção de fornecedor e PSP está em `agent-runtime/RESERVATION-PSP-ONBOARDING.md`: define requisitos de sandbox, idempotência durável, webhook, conciliação, privacidade, SLA e aprovação antes de qualquer operação comercial. Nenhum fornecedor foi selecionado.

## Evidências recentes — outras frentes

| PR | Entrega | Evidência / estado |
|---|---|---|
| #8 | Prévia VOEGO AIR 2.0 | Workflow #45 aprovado; draft, isolada e não mesclada |
| #23 | Adaptador OpenAI Responses e seleção de provider | Workflow #728 aprovado em head anterior; head atual `d99a21c5f01785af53b5a9453539483e49e5a037`, com hardening posterior ainda não testado; draft e dependente |
| #29 | Detalhes de itinerários e hardening de referências externas | Workflows #732 e #740 aprovados; 457 testes; draft e não mesclada |

## Evidências recentes — integração Skyscanner

| PR | Entrega | Estado |
|---|---|---|
| #26 | Adaptador de busca de voos | Workflow #762 aprovado; 442 testes; draft e não mesclada |
| #27 | Autosuggest e busca por cidade/aeroporto | Workflow #763 aprovado; 449 testes; draft e não mesclada |
| #28 | Refresh de tarifas por itinerário | Workflow #765 aprovado; 453 testes; draft e não mesclada |
| #29 | Detalhes de trechos e horários locais | Workflows #732 e #740 aprovados; 457 testes; draft e não mesclada |
| #30 | Ordenação por preço, escalas e duração | Workflows #734 e #741 aprovados; 457 testes; draft e não mesclada |
| #31 | Verificação local de prontidão e guia de acesso | Workflow #757 aprovado; 459 testes; draft e não mesclada |
| #32 | Workflow manual com dupla aprovação para teste real | Workflow #758 aprovado; 459 testes; draft e não mesclada |

## Auditoria read-only do Supabase — 24/12/2026

- Projeto `iktcdnqwpkurwnmodfqc`: status `ACTIVE_HEALTHY`, PostgreSQL 17.12, região `sa-east-1`.
- Tabelas públicas verificadas: `destinations` (4 registros), `articles` (3), `offers` (0), `newsletter_subscribers` (0) e `site_settings` (3). RLS está habilitado em todas.
- Políticas verificadas: visitantes leem apenas destinos/artigos/ofertas publicados; configurações públicas limitadas às chaves `brand`, `contact` e `seo`; administradores precisam de `app_metadata.role=admin` e `aal2` para escrita; newsletter permite inserção com consentimento e não concede leitura pública.
- Grants conferidos: `anon` e `authenticated` possuem `INSERT` na newsletter, restrito pela policy a `consent IS TRUE`; nenhum dos dois possui `SELECT` público nessa tabela. Privilégios de escrita de conteúdo exigem autenticação e passam pelas políticas RLS.
- Migrações registradas no projeto remoto: 9. O repositório contém `supabase/SCHEMA-REFERENCE.md` e `supabase/SCHEMA-SNAPSHOT.sql`, com a fotografia do schema, constraints, índices, triggers, 17 policies, grants e ACL da função. O snapshot foi derivado de consultas read-only; não reconstrói os nove arquivos históricos, não inclui dados e ainda precisa de restauração/comparação em ambiente temporário. Nenhuma alteração de esquema ou de dados foi aplicada ao projeto remoto.
- Edge Functions: nenhuma implantada.
- Advisors: nenhum alerta de performance ou saúde; um alerta de segurança permanece — proteção contra senhas vazadas desativada. A correção depende de configuração de Auth no painel, não disponível pelas ferramentas conectadas nesta sessão.
- Documentação consultada: changelog oficial até 23/12/2026 e guia atual de RLS. Não foi identificada mudança recente que invalide as políticas auditadas.

## Atualização do Agent — 24/12/2026

- Cadeia de engenharia `#9 → #33 → #36 → #39` conferida diretamente no GitHub: todas abertas, draft, não mescladas e marcadas como mergeable.
- PR #39 reporta CI aprovado com 215 testes; o executor permanece protegido por aprovações explícitas e ainda não foi executado para escrever no repositório.
- A cadeia de 48 especialistas (#10–#20), o adaptador OpenAI (#23/#24), a prévia do redesign (#8), a publicação Pages (#25) e a integração Skyscanner (#26–#32) permanecem em PRs dependentes e não mescladas.
- A homepage da branch `main` teve a camada de manutenção em tela cheia removida por PR #43, integrada em 24/12/2026; commits posteriores reintroduziram o selo visual MANUTENÇÃO. A correção desse selo está no PR #45, ainda em rascunho. A prévia VOEGO AIR 2.0 permanece isolada e não substitui a homepage oficial.
- O arquivo ZIP de redesign recebido contém apenas `index.html` e `README.txt`; o README declara que newsletter, contato, afiliados, privacidade e termos ainda exigem configuração/validação antes de publicação.

## Atualização da prévia VOEGO AIR 2.0 — 24/12/2026

- PR #8 segue aberta, draft, mergeable e não mesclada.
- Commits recentes: integração CMS `3ada19d`; validação `d56df39`; documentação `24c4c07`.
- Head validado: `b48f31121f56d248915323a952671351ad66af51`.
- Workflow #51508799410 (validação da prévia) e #51508799423 (qualidade geral do site) concluídos com sucesso.
- Uma execução anterior do validador geral falhou por exigir exatamente um `h1` enquanto a homepage de manutenção tem dois; a execução mais recente no head atualizado passou. Não foi necessário alterar a homepage principal.
- O catálogo Supabase é opcional e resiliente: em falha de conexão/consulta, os cards estáticos permanecem. Nenhuma gravação ou acesso a dados privados foi adicionado.

## Snapshot tipado do Supabase e catálogo CMS — 24/12/2026

- Tipos TypeScript gerados diretamente do schema remoto `public` e adicionados em `supabase/database.types.ts` na branch de redesign.
- `supabase/README.md` registra a identificação do projeto, tabelas públicas, histórico remoto das nove migrações e a ressalva de que os corpos SQL originais não foram recuperados; nenhum SQL foi inventado.
- O validador da prévia verifica a presença das cinco tabelas tipadas e a proveniência do histórico.
- Catálogo remoto: quatro destinos publicados (Lisboa, Paris, Rio de Janeiro e Tóquio), todos com resumo e imagem HTTPS; nenhum registro foi alterado.
- A consulta CMS da prévia retorna apenas conteúdo publicado, até cinco itens, usando chave publishable e RLS.
- Head mais recente da PR #8: `b4ed8081297075b0f9af902ac4bcda9e5a560638`. Workflows #51509025227 (prévia) e #51509025138 (qualidade geral) concluídos com sucesso. PR continua draft e não mesclada.

## Hardening do painel e publicação — 24/12/2026

- PR #40 (`fix/admin-recovery-redirect`) corrige o redirecionamento de recuperação de senha para a origem e o caminho da implantação atual, sem fixar o domínio Vercel.
- `ADMIN_SETUP.md` agora documenta a allowlist do Supabase Auth para GitHub Pages, o requisito TOTP/AAL2 e o alerta de proteção contra senhas vazadas.
- `scripts/validate_site.py` verifica a origem/caminho do redirect, o bloqueio por função administrativa + AAL2 e o uso exclusivo da chave publishable no navegador.
- CI PR #40: workflow #51648055420 passou no head atual `61acc53c4cb10ca633f7789133aae8590c8125aa`; PR continua draft, aberta e não mesclada.
- PR #25 foi reforçada para que o job de publicação só execute em `refs/heads/main`, inclusive em dispatch manual; teste automatizado e documentação foram atualizados. Workflow #51509273674 passou; PR permanece draft, aberta e não mesclada.
- Nenhuma senha, configuração de autenticação, segredo, publicação ou merge foi alterado/executado.

## Documentação de arquitetura e onboarding — 24/12/2026

- PR #41 adiciona `README.md` na raiz com arquitetura atual, estrutura, comandos locais, limites de segurança e distinção entre branches de desenvolvimento e produção.
- PR #41 está aberta, draft e não mesclada; o head atual `2d87e1f8f93da448cf7c9e2359c593fe6d0b05ba` passou no workflow #51647838861.
- PRs #25, #40 e #41 permanecem draft e não mescladas. PRs #25, #40 e #41 estão mergeable; os workflows #51509273674 (PR #25), #51648055420 (PR #40) e #51647838861 (PR #41) passaram nos heads registrados.
- Nenhuma dessas mudanças foi publicada em produção.

## Hardening adicional do Agent — 24/12/2026

- PR #39 agora falha fechado quando o modelo envia mais de uma proposta de engenharia na mesma tarefa: a proposta anterior é descartada e nenhuma branch, gravação ou PR é criada.
- Teste de regressão comprova ausência de operações de escrita para múltiplas propostas.
- Workflow #51509533381 passou: 216 testes, 0 falhas, sintaxe JavaScript, gates de aprovação, permissões e isolamento de secrets aprovados.
- PR #39 continua draft, aberta e não mesclada; a cadeia #9 → #33 → #36 → #39 continua sem integração na branch principal.
- PR #42 adiciona o checklist mestre de 12 fases à raiz; o head atual também foi validado com sucesso no workflow #51650236974. PR segue draft e não mesclada.

## Revalidação final da prévia CMS — 24/12/2026

- PR #8 head `a82c0ce69b5fa61ba3052f58c0a9ead498f54027` validado por workflow #51509780168 (push) e #51509789028 (pull request), ambos aprovados.
- Workflow #51509789159 também passou nas verificações gerais do site.
- O teste adicional comprova que até a criação do cliente Supabase ocorre dentro do bloco de fallback; se a inicialização do SDK falhar, o catálogo estático permanece disponível sem rejeição não tratada.
- PR #8 continua draft, aberta e não mesclada. Nenhuma alteração foi publicada.

## Hardening de cancelamento do executor — 24/12/2026

- O executor de engenharia agora verifica cancelamento também depois da última gravação e imediatamente antes de abrir a PR.
- Novo teste simula cancelamento durante a última gravação e comprova que nenhuma PR é aberta, mesmo quando uma gravação parcial já ocorreu.
- Workflow #51509922999 aprovado: 217 testes, 0 falhas; sintaxe, executor, isolamento de secrets e gates aprovados.
- PR #39 permanece draft, aberta e não mesclada.

## Bloqueios que ainda exigem configuração, acesso ou autorização

- **Integração do Agent:** a cadeia #9 → #33 → #36 → #39 precisa de revisão e autorização de merge. A chave `ANTHROPIC_API_KEY` ainda precisa ser configurada como secret antes de executar o workflow pago; as aprovações por execução continuam obrigatórias.
- **Agenda recorrente:** permanece desligada por padrão; ativar exige autorização expressa e pode gerar custo de API.
- **Voos:** acesso comercial e chave Skyscanner válidos, além de parâmetros reais de teste e autorização das duas gates do workflow #32.
- **Reservas e pagamentos:** contratos de domínio neutros foram preparados na PR #48; isso não significa reserva nem pagamento operacional. Faltam fornecedor aprovado, sandbox, credenciais server-side, persistência transacional, webhooks autenticados, idempotência durável, reconciliação e homologação. Nenhuma reserva, cobrança, captura ou restituição foi executada.
- **Segurança Supabase:** o Advisor mantém o alerta Leaked Password Protection Disabled. A organização está no plano Free e a documentação atual do Supabase informa que o recurso requer Pro ou superior. Resolver exige decisão de plano/custo e habilitação no Auth Dashboard; nada foi alterado.
- **Publicação/host legado:** o repositório de engenharia executou os workflows de qualidade e GitHub Pages com sucesso no commit 347ec09, mas o fluxo novo e oficial da organização está no repositório separado VOEGO-air/voegoair.github.io. A PR #25 do repositório legado continua draft; não mesclar versões concorrentes sem comparação.
- **Integração final:** revisar/mesclar PRs dependentes na ordem correta e executar homologação ponta a ponta antes de marcar qualquer fase como concluída.

## Auditoria de PRs legadas e integridade da branch principal — 24/12/2026

- Na subauditoria histórica, a branch `main` estava em `1ed6dc85877f9157ab3e99604fb205c1d55b8473`. A consulta atual confirma `main` em `347ec09e0dab2e92096127107a5ce95d25cc86da`; nesta retomada, nenhuma PR foi mesclada nem deploy executado.
- PR #1 (preparação de lançamento) e PR #5 (aviso de manutenção) estão abertas, não draft e com conflito de merge (`mergeable_state=dirty`). Exigem reconciliação manual do diff antes de qualquer integração.
- PR #6 (workflow Pages antigo) está aberta e mergeable, mas é uma proposta anterior. PR #25 é a implementação mais recente, com allowlist de publicação e job bloqueado fora de `main`; não integrar as duas versões sem comparação.
- PR #7 (provider Claude) está aberta e mergeable, mas depende da PR #3; a fundação atual do Agent usa a cadeia #9 → #33 → #36 → #39.
- As PRs #8, #25, #39, #40, #41 e #42 seguem abertas, draft e não mescladas. CI aprovado não equivale a integração nem a produção.
- PR #41 (README) recebeu correção de precisão; head `48fc25b` passou no workflow #51509709199.
- PR #42 (checklist) continua draft/open/mergeable. Head atual `638bef398a2f85b8cf344bef7763cbbe4f3b5ab1`; o workflow #51650236974 passou no head anterior `eb63ebcb5c61f6974d0c0227ee2587f30757751e`, e não cobre os commits posteriores.

## Proteção adicional do teste real Skyscanner — 24/12/2026

- O workflow manual `.github/workflows/skyscanner-live-validation.yml` só executa em `refs/heads/main`, com duas aprovações independentes. A branch live também fixa Actions em SHA, desativa persistência de credenciais e aplica timeout por requisição; alterações recentes permanecem sem execução de testes.
- O validador CI exige o bloqueio por branch, ambas as aprovações, segredo injetado somente na etapa final e gates repetidos no runner.
- Workflow #51510153631 aprovado no head `6116560a69e2b4e969eb2a73a24a347e30111694`; a execução de push #51510144436 também passou.
- Nenhuma chamada real Skyscanner foi executada. PR #32 permanece draft, aberta e não mesclada.


## Revalidação da cadeia do Agent — 24/12/2026

- A cadeia de dependências foi consultada novamente no GitHub: PR #9 (fundação), #33 (revisão recorrente), #36 (executor isolado) e #39 (integração do executor) continuam abertas, draft, não mescladas e mergeable.
- PR #9: workflow de validação do runtime aprovado no head `bdbb94e92ec0b773655fa1015a153f8a5c06f4f0`.
- PR #33: workflow #51506552733 aprovado no head `112089d08c279a9ce2965d09882a6dfc06d4655a`; execução manual/recorrente permanece limitada, com agenda desligada por padrão.
- PR #36: workflows #51507081131 e #51507093423 aprovados; executor isolado valida a proposta antes de qualquer escrita e limita arquivos e caminhos.
- PR #39: workflow #51509922999 (run #804) aprovado no head `26fbcad212b566a4760c6db3799722fdda0e2a0f`; todos os passos passaram, incluindo testes, sintaxe, gates de aprovação, isolamento de secrets e validação do workflow de engenharia.
- O workflow de engenharia só inicia em `main` com duas aprovações independentes (chamada paga e escrita no repositório), injeta segredos na etapa final, cria PR draft e não faz merge/deploy. Nenhuma execução paga ou gravação real pelo Agent foi realizada.
- Próximo bloqueio: revisão e autorização humana para integrar a cadeia na ordem #9 → #33 → #36 → #39; antes de executar o modo pago, configurar `ANTHROPIC_API_KEY` como GitHub Actions secret e autorizar explicitamente cada execução.
- As quatro PRs continuam não mescladas. Nenhuma alteração em `main`, publicação ou operação externa foi realizada nesta atualização.

## Critério de progresso

Não publicar percentual global baseado apenas em arquivos criados ou testes isolados. Atualizar cada fase conforme merge, validação integrada, acesso real aos fornecedores e homologação operacional forem comprovados.

## Correção prioritária da homepage — atualização de 24/12/2026

- PR #43 (fix/homepage-maintenance-and-analytics-consent) foi integrada à branch main em 2026-12-24T05:02:56Z; merge commit 1a6c36cbb5f2319543d4d6ec9a7879a280c161e0.
- A integração removeu a camada de manutenção em tela cheia e condicionou o carregamento do Google Analytics ao consentimento explícito, com opções de aceitar/recusar e persistência da escolha no navegador.
- Validação de site no merge commit: workflow 51514222676 concluído com sucesso. Deploy Pages do mesmo commit: 51514221404 concluído com sucesso.
- Commits posteriores adicionaram novamente o selo visual vermelho MANUTENÇÃO à hero da homepage. O main atual é 347ec09e0dab2e92096127107a5ce95d25cc86da e ainda contém o selo; por isso a correção do PR #43 não é considerada suficiente para resolver o aviso contraditório.
- PR #45 (remover selo) foi aberta na branch fix/remove-maintenance-stamp. Ela remove apenas o selo e seus estilos responsivos e acrescenta uma regressão ao validador. Head 4fd27af1e7ec49de94cca61442c302267cb0cc91; a validação ainda estava em execução na última consulta (workflow 51643222695). PR permanece draft, não mesclada.
- O PR #3 do repositório oficial da organização faz a mesma remoção na cópia de publicação e passou no workflow 51642561557.
- Não foi feito merge nem publicação do PR #45.

## Publicação oficial da organização — 24/12/2026

- Repositório de publicação: https://github.com/VOEGO-air/voegoair.github.io; domínio configurado: https://voego-air.github.io/.
- PR #1 corrigiu canonical, Open Graph e Schema.org nas oito páginas internas e foi integrado no commit 350eb5cbc363861b626e2289a9f12777909afead.
- Site quality checks do commit: run 51641815468, sucesso.
- GitHub Pages build/deploy do commit: run 51641815437, sucesso.
- PR #2 (README + PROJECT-STATUS do repositório de publicação) segue draft; head atualizado e quality check aprovado em run 51642926898.
- PR #3 (remover selo de manutenção na cópia publicada) segue draft e passou em run 51642561557.
- PR #4 (validar âncoras internas e links mailto vazios) segue draft e passou em run 51642826701.
- As alterações dos PRs #2, #3 e #4 não foram mescladas. A confirmação de deploy é do GitHub Actions; a validação HTTP independente do domínio não foi concluída nesta sessão.

## Estado atual dos PRs essenciais — 24/12/2026

- Cadeia do Agent #9 → #33 → #36 → #39: continua aberta, draft e não mesclada; dependências e gates devem ser preservados. Testes automatizados em workflows anteriores passaram nos heads registrados, mas isso não equivale à homologação integrada. Os checks auxiliares Vercel de #9/#33/#36/#39 e da prévia #8 retornaram falha `upgradeToPro=build-rate-limit`, indicando limite de build da conta/plano Vercel; os previews Supabase foram ignorados em algumas execuções. Vercel não é a hospedagem canônica e não foi feito upgrade.
- PR #8 (redesign VOEGO AIR 2.0): continua aberta, draft e isolada em /design-preview/; validação da prévia e validação geral do site passaram. A integração na homepage continua condicionada a revisão humana.
- PR #42 (este checklist): continua draft, sem merge. O head atual `eb63ebcb5c61f6974d0c0227ee2587f30757751e` passou no workflow #51650236974 (`Site quality checks`); isso valida a documentação e as referências estáticas, não a integração do produto.
- PR #45: correção do selo de manutenção no repositório de engenharia; o workflow Validate static website passou no run 51643222695. O check Vercel do projeto auxiliar `voego-air-agent` falha antes da compilação porque o Root Directory configurado (`agent-runtime`) não existe nessa branch de site; Netlify e preview Vercel do site passaram. Não é falha do validador nem do GitHub Pages.
- PR #46: proteção do validador contra âncoras internas inexistentes e links mailto sem destinatário; workflow Validate static website aprovado no run 51643551446. PR segue draft, sem merge.
- PR #47: canonical, Open Graph, Schema.org, sitemap e robots do host legado alinhados ao domínio oficial; workflow Validate static website aprovado no run 51643954717. PR segue draft, sem merge.
- PR #43 está integrada. Não deve mais ser descrita como aberta/draft.

## Escopo desta sessão — implementação sem testes finais ou integração

- O trabalho desta etapa cobre preparação de contratos e documentação nas fases 1, 8, 9 e 10.
- Por solicitação do usuário, os testes finais, testes integrados, integração/merge das PRs dependentes e homologação ponta a ponta permanecem para etapa posterior.
- PRs #48 e #49 estão em draft e não foram mescladas. PR #48 reporta mergeable; PR #49 reporta `mergeable=false` depois de a branch-base avançar, e a atualização da branch está reservada para a fase de integração. A consulta de workflows não encontrou runs associados aos heads atuais #48 e #49; os testes desta etapa não foram executados.
- A fase 11 permanece pendente e não deve ser marcada como concluída.
- A Leaked Password Protection segue bloqueada pelo plano Free da organização Supabase; a documentação atual consultada informa requisito Pro ou superior. Nenhuma alteração de plano ou configuração foi realizada.


## Retomada de execução — auditoria e preparação de schema — 24/12/2026

- Reconsulta ao GitHub confirmou o estado atual do repositório legado: PR #40 (head `61acc53c4cb10ca633f7789133aae8590c8125aa`), #41 (head `2d87e1f8f93da448cf7c9e2359c593fe6d0b05ba`) e #42 (branch do checklist) continuam abertas, draft e sem merge.
- PR #48 continua aberta/draft/mergeable, head `cd9cb1d166a2e166ba50f9d660f7a99c61634428`; PR #49 continua aberta/draft, head `0c8904bd6f7dfe00c6c52b126210347a4af39902`, com `mergeable=false` por avanço da base. A atualização/rebase da branch pertence à integração e não foi executada.
- Consulta read-only atual confirmou cinco tabelas, 17 policies, 26 constraints de negócio/PK/UNIQUE (sem contar os NOT NULL internos), 13 índices, quatro triggers, a função `public.set_updated_at()`, grants por role e nove migrations remotas.
- Novo artefato `supabase/SCHEMA-SNAPSHOT.sql`: DDL do schema público observado, com tabelas, constraints, índices normalizados, função, triggers, RLS, policies e grants. O artefato é um snapshot de catálogo, não migração histórica nem backup de dados; sua aplicação foi deliberadamente evitada.
- `supabase/SCHEMA-REFERENCE.md` agora contém expressões RLS detalhadas, matriz de grants e limitações do snapshot.
- O Advisor de segurança foi consultado novamente e ainda reporta somente o aviso `auth_leaked_password_protection` nesta categoria. A documentação oficial atual confirma que a proteção contra senhas vazadas requer Pro ou superior: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection. A organização está no Free; upgrade/habilitação depende de autorização de custo e não foi feito.
- A documentação oficial confirma que redirects precisam estar em Auth > URL Configuration: https://supabase.com/docs/guides/auth/redirect-urls. O allowlist do projeto não é exposto pelas ferramentas conectadas; o valor pretendido continua `https://voego-air.github.io/admin.html`, mas não está confirmado no Dashboard.
- Os testes finais, a restauração do snapshot em ambiente temporário, testes integrados, rebase/merge das PRs dependentes e homologação ponta a ponta continuam deliberadamente reservados para a etapa posterior.
- Nenhuma alteração foi feita na branch `main`, em produção, nas configurações de Auth, no plano Supabase, ou em fornecedores externos.


## Atualização de hardening dos contratos — 24/12/2026

- PR #48 foi ampliada: validações auxiliares em contratos e DDL rejeitam padrões de e-mail, CPF/CNPJ, cartões, Bearer, JWT, Google, Slack, Stripe, GitHub, AWS AKIA/ASIA, PEM e atribuições genéricas de segredo em referências, localizadores, descrições, chaves de idempotência, IDs de eventos e códigos selecionados. A função SQL compartilhada tem `search_path` vazio e EXECUTE apenas para `service_role`. Os casos de regressão e invariantes SQL foram especificados, sem execução.
- PR #49 foi ampliada no head `0c8904bd6f7dfe00c6c52b126210347a4af39902`: suporte, marketing e planos operacionais rejeitam padrões comuns de e-mail, CPF/CNPJ, cartão, Bearer, JWT, Google, Slack, Stripe, GitHub, AWS, PEM e atribuições genéricas de segredo em campos selecionados. README e contratos documentam que essa filtragem não é DLP completa.
- PR #48 permanece aberta, draft e mergeable, empilhada sobre PR #39. PR #49 permanece aberta, draft e não mergeable porque sua base é a PR #48 que avançou; não fazer rebase nesta etapa reservada à integração.
- Não foram executados testes unitários/finais, chamadas de fornecedores, alterações de produção, merges, deploys nem operações financeiras.


## Diagnóstico dos checks de preview da PR #45 — 24/12/2026

- O workflow GitHub Actions `Site quality checks` do head `4fd27af1e7ec49de94cca61442c302267cb0cc91` concluiu com sucesso no run `51643222695`.
- Os checks Netlify dos previews do site e o preview Vercel do projeto `voego-air` reportaram sucesso.
- O check Vercel do projeto separado `voego-air-agent` falhou no estágio de inicialização do build, antes de compilar: `NOW_SANDBOX_WORKER_ROOTDIR_NOT_EXIST`. O log confirma que a configuração do projeto Vercel aponta Root Directory `agent-runtime`, diretório ausente na branch `fix/remove-maintenance-stamp`, que contém apenas a correção da homepage.
- Isso é incompatibilidade da configuração externa do projeto auxiliar, não falha do código do site nem dos checks GitHub Pages. O projeto oficial usa GitHub Pages; não alterar o Root Directory ou transformar Vercel em hospedagem primária sem decisão arquitetural expressa.


## Hardening de privacidade da revisão cruzada — 24/12/2026

- PR #24 (`feat/claude-openai-review`) recebeu uma camada de mascaramento antes do envio ao segundo provedor: Bearer, JWT, chaves `sk-`, Google API keys, Slack/Stripe/GitHub tokens, AWS AKIA/ASIA, blocos PEM, e-mails, CPF/CNPJ, cartões e atribuições genéricas de segredo são substituídos por marcadores.
- O mascaramento é aplicado somente à cópia enviada ao revisor; a resposta principal ao operador permanece inalterada. O revisor continua sem ferramentas, payloads de ferramentas ou segredos de execução.
- O opt-in `enable_model_review` agora informa claramente que contexto e resposta candidata são encaminhados ao segundo provedor e que haverá uma segunda chamada paga. A aprovação paga principal continua obrigatória e independente.
- README e `OPERATIONS-READINESS.md` documentam as categorias mascaradas e as limitações: a filtragem por padrões não é DLP completa e pode não identificar nomes, telefones, endereços, documentos atípicos ou dados sensíveis indiretos.
- Novos casos de regressão foram adicionados a `model-collaboration.test.mjs`, mas nenhum teste foi executado nesta etapa. O CI #638 é histórico do head anterior às mudanças e não cobre o head atual `5288c05ceb2a17f4b13904201b309956b7475374`.
- PR #24 permanece draft e dependente da PR #23. Não foi realizado rebase, merge, chamada paga ou chamada real a provedor.


## Menor privilégio do token GitHub no Agent — 24/12/2026

- PR #23 (`feat/openai-provider-adapter`) e sua dependente #24 passaram a exigir simultaneamente aprovação de chamada paga e aprovação de conectores externos antes de injetar `GITHUB_TOKEN` no passo de execução.
- A validação estática em `.github/workflows/agent-validation.yml` agora verifica os dois gates e exige permissões de workflow exclusivamente `read` para `contents`, `issues` e `pull-requests`.
- O README do runtime documenta a fronteira: ferramentas do GitHub são somente leitura neste workflow; o cliente de escrita preparado não está conectado ao fluxo manual.
- PR #23 head atual: `6ba2bedb64aec91655dcb0ab32ea03416eef99d7`, draft/open/mergeable.
- PR #24 head atual: `5e392a845507a3631d03f257b543eb9abccfce6b`, draft/open; ficou não-mergeable após a atualização da branch-base #23. O rebase permanece reservado à fase de integração.
- Nenhum teste foi executado após a alteração. Os workflows históricos #729 (PR #23) e #638 (PR #24) cobrem heads anteriores e não são evidência de validação dos heads atuais.


## Supply chain e least privilege dos workflows — 24/12/2026

- PR #23 head atual: `d99a21c5f01785af53b5a9453539483e49e5a037`, draft/open/mergeable.
- PR #24 head atual: `5e392a845507a3631d03f257b543eb9abccfce6b`, draft/open/não mergeable enquanto a base #23 avança; atualização de base reservada à integração.
- Actions externas nos quatro workflows do runtime/site/extensão foram fixadas em commits oficiais: checkout v5.0.0 `08c6903cd8c0fde910a37f88322edcfb5dd907a8`, setup-node v5.0.0 `a0853c24544627f65ddf259abe73b1d18a591444`, upload-artifact v4.6.2 `ea165f8d65b6e75b540449e92b4886f43607fa02`, checkout v4.2.2 `11bd71901bbe5b1630ceea73d27597364c9af683`, setup-python v5.6.0 `a26af69be951a213d495a4c3e4e4022e16d87065`.
- O workflow `agent-validation.yml` passou a conter uma verificação estática para exigir SHA de 40 caracteres em todas as Actions externas e evitar retorno acidental a tags móveis.
- `GITHUB_TOKEN` passou a ser disponibilizado somente com aprovação simultânea de chamada paga e de conectores externos. Permissões do workflow continuam estritamente read-only para `contents`, `issues` e `pull-requests`; o cliente de escrita continua fora do workflow manual.
- As alterações atuais em #23/#24 não foram executadas em CI por solicitação de reservar testes finais; os workflows históricos citados nos PRs cobrem commits anteriores e não atestam esses heads.


## Correções de segurança e recuperação no repositório oficial Pages — 24/12/2026

- O repositório `VOEGO-air/voegoair.github.io` recebeu a PR #6 (`security/pin-actions-and-gate-live-smoke`), draft/open, sem merge. Head `853ce2f9f0e57d8e19f65a3d3778c486c93f1ef6`.
- O fluxo de recuperação de senha em `admin.html` foi corrigido para usar `https://voego-air.github.io/admin.html`, eliminando o antigo destino Vercel. A mudança está somente na PR; a branch principal não foi alterada.
- `ADMIN_SETUP.md` agora distingue o Site URL (`https://voego-air.github.io/`) da entrada exata da Redirect URL (`https://voego-air.github.io/admin.html`), documenta MFA TOTP/AAL2 e mantém explícito que a allowlist real ainda deve ser confirmada no Supabase Dashboard.
- O README do repositório oficial foi corrigido para descrever o site, CMS, painel, PWA, extensão, runtime Claude e o fato de que configurações específicas de Netlify/Vercel não são automaticamente aplicadas pelo GitHub Pages.
- As Actions externas no site oficial foram fixadas em SHAs imutáveis; todos os checkouts foram configurados com `persist-credentials: false`.
- O workflow Claude exige disparo manual em `main`, pedido do smoke test e aprovação paga separados, checkout explícito de `main`, timeout e segredo somente na etapa final. Não houve chamada paga.
- `scripts/validate_workflows.py` foi adicionado ao workflow de qualidade. Run #51652353157 passou no head #6 `853ce2f9f0e57d8e19f65a3d3778c486c93f1ef6`, incluindo validação de site e workflow; extensão #51652353154 e testes unitários Claude #51652353164 também passaram. O smoke test pago foi ignorado.
- PR #6 continua draft; nenhum merge, deploy, alteração do projeto Supabase ou configuração Auth foi realizado.


### Resultado do CI isolado da PR #6 oficial — 24/12/2026

- PR #6 do repositório Pages executou no head `853ce2f9f0e57d8e19f65a3d3778c486c93f1ef6`.
- Run #51652353157 — Site quality checks: sucesso. Incluiu `validate_site.py` e o novo `validate_workflows.py`.
- Run #51652353154 — Extension quality and package: sucesso.
- Run #51652353164 — Claude API validation: sucesso nos testes unitários do cliente Claude; job de smoke test real ficou `skipped`. Nenhuma credencial Anthropic foi usada.
- PR #6 permanece draft/open/mergeable. Esses checks cobrem a branch de segurança do site oficial, não integração Supabase nem homologação ponta a ponta.


## Hardening da integração Skyscanner — 24/12/2026

- PR #32 (`feat/skyscanner-live-validation`) foi atualizada e permanece draft/open, base na PR #31, com `mergeable=false` enquanto a cadeia não for integrada/rebaseada.
- Actions externas nos cinco workflows da branch foram fixadas em SHA oficial imutável; todos os checkouts desativam persistência de credenciais.
- `.github/workflows/agent-validation.yml` verifica estáticamente todos os hashes de Action, `persist-credentials: false`, branch `main`, ambas as aprovações e escopo restrito de `SKYSCANNER_API_KEY`.
- `.github/workflows/skyscanner-live-validation.yml` continua exigindo `live_smoke_test` e `approve_external_connectors`, ambos false por padrão; a chave é injetada somente no passo que realiza uma busca e um refresh. Não há criação de reserva ou captura de pagamento.
- `agent-runtime/src/skyscanner-flights-adapter.mjs` passou a impor timeout HTTP de 30 segundos por padrão, configurável entre 1–120 s, combinado com cancelamento do chamador. Testes de regressão foram escritos, sem execução.
- `SKYSCANNER-ONBOARDING.md` documenta a nova proteção e limitações. Nenhuma credencial, aprovação comercial ou chamada real foi usada.
- Head atual PR #32: `1d39c68dbbde566c80641f872e561295be1293ce`. Nenhuma integração foi feita.


## Continuidade — hardening de workflows e persistência comercial — 24/12/2026

### Workflows e cadeia de credenciais

- Branch foundation PR #9: head `8e930ff20ae3780fcac4a21d4aa5b18a7465d6aa`. Checkout manual normalizado com `ref: main`, uma única entrada `persist-credentials: false`; token GitHub read-only exige aprovações paga e do conector. CI estático passou a verificar SHA imutável e isolamento do checkout.
- Branch PR #39: head `a50dfc4a38edf7ed365ee145f0ebc20cddfc622c`. Além dos gates independentes para revisão recorrente, corrigido o mapeamento da autorização para a variável plural `VOEGO_AGENT_ALLOW_PAID_CALLS`, exatamente a variável lida pelo runner. Validador impede SHA móvel e duplicação/ausência de `persist-credentials: false`.
- Branch PR #23 (head `d99a21c5f01785af53b5a9453539483e49e5a037`) e #24 (head `5e392a845507a3631d03f257b543eb9abccfce6b`): todos os checkouts agora desativam persistência de credenciais; CI estático verifica hashes e credenciais.
- Branch PR #31 (head `d7edaf2e63f4d7376689a2ec6d98557c432829d9`) e #32 (head `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1`): mesma normalização de checkout e verificação estática; o workflow live continua em `main`, com duas aprovações e a chave Skyscanner somente no passo autorizado.
- Nenhum teste foi executado após essas alterações, conforme a reserva dos testes finais. As PRs seguem draft. Divergências `mergeable=false` em #24, #31, #32 e #39 decorrem de bases empilhadas que avançaram; rebase permanece para a integração.

### Proposta de persistência de reservas e pagamentos

- PR #48 head atual: `cd9cb1d166a2e166ba50f9d660f7a99c61634428`; continua draft/open.
- Adicionado `supabase/COMMERCE-LEDGER-PROPOSAL.sql` com DDL aditivo proposto para `commerce_reservations`, `commerce_payment_intents` e `commerce_provider_events`.
- Chaves idempotentes têm unicidade e hash SHA-256 do pedido; eventos têm unicidade por fornecedor/ID e hash do payload, sem armazenamento de payload bruto. Constraints protegem estado, versão, valores monetários e padrões comuns de e-mail, CPF/CNPJ e cartão.
- RLS habilitado, sem policies públicas. Privilégios padrão revogados inclusive de `service_role`, seguido de concessão mínima: SELECT/INSERT/UPDATE para reservas/intents e SELECT/INSERT para ledger append-only.
- `agent-runtime/COMMERCE-CONTRACTS.md` descreve algoritmo transacional, deduplicação por `ON CONFLICT`, bloqueio `SELECT FOR UPDATE`, controle de versão e rollback.
- **Não aplicado:** esse DDL é proposta, não migração histórica, não foi restaurado em ambiente de teste nem executado no Supabase remoto. A implementação do adaptador transacional, restauração e comparação do catálogo ficam para integração/homologação.

### Estado das PRs empilhadas

- #9 e #33 continuam draft e mergeable no último estado consultado; #36 continua draft/mergeable.
- #39 continua draft e depende da atualização/rebase da base #36.
- #23 e #31 continuam draft; #24 e #32 dependem de suas bases (#23 e #31) e permanecem não mergeable até integração/rebase.
- #48 continua draft/mergeable no head acima; #49 continua draft e depende da base #48, sem rebase nesta etapa.
- Não houve merge, alteração de `main`, deploy, chamada paga, chamada real a fornecedor, alteração do plano Supabase ou execução de SQL no banco.


## Fechamento da preparação técnica não integrada — 24/12/2026

A preparação implementável nas branches abertas foi consolidada: workflows com gates independentes, Actions imutáveis, checkouts sem credenciais persistentes, verificadores de regressão, runtime multiárea, adaptadores de IA e Skyscanner, contratos de operações, documentação e proposta transacional de reservas/pagamentos. Isso **não** marca fases como integradas ou homologadas. Os itens de teste final e integração continuam desmarcados por instrução do usuário.

As únicas frentes restantes fora dessa reserva são dependências externas ou decisões não delegáveis nesta sessão:
1. Confirmar no Supabase Dashboard o Site URL/Redirect URL; a allowlist não é exposta pelas ferramentas conectadas.
2. Aprovar eventual upgrade Pro do Supabase para Leaked Password Protection.
3. Obter aprovação comercial e credencial oficial Skyscanner antes do smoke test.
4. Escolher/aprovar fornecedor de reservas e PSP; provisionar sandbox, credenciais e requisitos contratuais.
5. Provisionar o bridge OpenSEO e credencial própria, caso se mantenha essa integração.
6. Aprovar a ativação de monitoramento/backup e plataformas externas de suporte/marketing no ambiente de produção.

Nenhuma dessas pendências foi simulada como concluída. Não houve merge, rebase, chamada paga, reserva, pagamento, alteração do Auth/Plano Supabase ou execução do DDL.


## Verificação estática final de workflows — 24/12/2026

A varredura estrutural após as correções conferiu as branches atuais, sem disparar Actions:
- PR #9 foundation: 4 workflows, 4 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #33 execução recorrente: 5 workflows, 5 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #36 executor de engenharia: 5 workflows, 5 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #39 workflow final do Agent: 6 workflows, 6 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #23 OpenAI: 4 workflows, 4 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #24 revisão cruzada: 4 workflows, 4 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #31 Skyscanner readiness: 4 workflows, 4 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- PR #32 Skyscanner live validation: 5 workflows, 5 checkouts isolados, nenhuma Action externa sem SHA de 40 caracteres.
- O commit oficial fixado para `actions/checkout@v5.0.0` foi confirmado diretamente no repositório oficial `actions/checkout`: `08c6903cd8c0fde910a37f88322edcfb5dd907a8` (40 caracteres). A referência truncada e a variante duplicada foram corrigidas.
- Essas verificações foram feitas por leitura dos arquivos; não substituem a execução de CI/testes, que permanece reservada. As branches empilhadas não foram rebaseadas nem integradas.


## Sanitização expandida para revisão cruzada — 24/12/2026

- PR #24 head atual: `5e392a845507a3631d03f257b543eb9abccfce6b`. A PR permanece draft e empilhada sobre #23.
- A cópia enviada ao revisor secundário passa a remover padrões comuns de JWT, Google API keys, Slack tokens, Stripe secret/restricted keys, AWS access-key IDs AKIA/ASIA e blocos PEM de chave privada, além das categorias anteriormente cobertas.
- Novos casos de regressão foram adicionados e incluídos em `npm run check`. A suíte não foi executada nesta etapa.
- A sanitização é defesa por padrões, não DLP completa; conteúdo confidencial/sensível continua fora do escopo recomendado da revisão cruzada. As mesmas classes de credenciais são filtradas nos contratos draft-only e na proposta SQL comercial.
- Nenhuma chamada paga ou envio real a provedor ocorreu.


## Estado consolidado dos repositórios — 24/12/2026

### Repositório de engenharia

- PR #9 — `8e930ff20ae3780fcac4a21d4aa5b18a7465d6aa`, draft/open, base `main`, mergeable.
- PR #33 — `5f385b9b2f6c6eebe83a8abaeb1d14191e896ed2`, draft/open, base #9; mergeability requer atualização da base na integração.
- PR #36 — `a34049fa1e0e94a8ed21cb9c9cc86a7b6f45bd2c`, draft/open, base #33, mergeable.
- PR #39 — `a50dfc4a38edf7ed365ee145f0ebc20cddfc622c`, draft/open, base #36; mergeability requer atualização da base na integração.
- PR #23 — `d99a21c5f01785af53b5a9453539483e49e5a037`, draft/open, base `agent/travel-inventory-contract`, mergeable.
- PR #24 — `5e392a845507a3631d03f257b543eb9abccfce6b`, draft/open, base #23; rebase reservado à integração.
- PR #31 — `d7edaf2e63f4d7376689a2ec6d98557c432829d9`, draft/open, base ranking de voos; atualização de base reservada.
- PR #32 — `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1`, draft/open, base #31; atualização de base reservada.
- PR #48 — `cd9cb1d166a2e166ba50f9d660f7a99c61634428`, draft/open, base #39; contratos e proposta SQL não aplicada.
- PR #49 — `0c8904bd6f7dfe00c6c52b126210347a4af39902`, draft/open, base #48; atualização de base reservada.
- PR #42 (este checklist) — head `b677eda40709116351a376fa76050d266c3a3f0c`, draft/open/mergeable.

### Repositório oficial GitHub Pages

- PR #2 documentação — `3a09b3e90ee4a257ef9a714ef10c9b5d5cd2bbd9`, draft/open/mergeable.
- PR #3 selo de manutenção — `0b1dadbe0fa9b8bf8bb82757ac0a31137e5b38bc`, draft/open/mergeable.
- PR #4 validador de âncoras/mailto — `af3ad2ee97b8920b6bdcc3d3c400f741836bd2bf`, draft/open/mergeable.
- PR #5 domínio oficial da extensão — `db7d4957d50f4f1047ed29982e534f1d70cc9e3c`, draft/open/mergeable.
- PR #6 segurança de Actions, recuperação e smoke test Claude — `853ce2f9f0e57d8e19f65a3d3778c486c93f1ef6`, draft/open/mergeable.

As PRs #3–#5 do site foram alinhadas ao baseline de segurança da PR #6: Actions externas pinadas, todos os checkouts com exatamente um `persist-credentials: false`, smoke test Claude limitado a `main` com aprovação paga independente e validador estático executado pelo workflow de qualidade. A varredura estrutural leu quatro workflows por branch e encontrou cinco checkouts isolados, sem Actions externas sem SHA.

Essas PRs continuam em draft e não foram integradas. Os resultados de CI anteriores não cobrem os commits mais recentes; nenhum teste foi executado depois das últimas alterações. Não houve merge, publicação adicional ou chamada paga.


### Verificação final da documentação oficial

- A branch da PR #2 foi atualizada com o baseline completo de segurança da PR #6 e com uma tabela de heads atuais e contagens verificadas.
- Head da PR #2: `3a09b3e90ee4a257ef9a714ef10c9b5d5cd2bbd9`; a atualização posterior do inventário ficou no commit de documentação `c57f84411717f1fabaefdec5cdcc1f7682cb9f64`.
- As cinco branches oficiais (#2–#6) têm quatro workflows, cinco checkouts isolados, SHA completo em todas as Actions externas e smoke test pago com as duas aprovações. A validação foi estrutural por leitura, não CI.
- Não houve merge ou publicação.


### Validador de checkout por passo individual — atualização final

- O repositório oficial agora exige exatamente uma configuração `persist-credentials: false` no bloco de cada passo `actions/checkout`; ausência, duplicação ou checkout fora de passo nomeado são rejeitados.
- A versão reforçada do `validate_workflows.py` está nas branches #2–#6. Heads atuais: #2 `8a37aed4a5511b84af53564cff0e828e804c84d7`; #3 `0b1dadbe0fa9b8bf8bb82757ac0a31137e5b38bc`; #4 `af3ad2ee97b8920b6bdcc3d3c400f741836bd2bf`; #5 `db7d4957d50f4f1047ed29982e534f1d70cc9e3c`; #6 `853ce2f9f0e57d8e19f65a3d3778c486c93f1ef6`.
- A verificação estrutural encontrou cinco checkouts, todos isolados, em cada uma das cinco branches; sem Actions externas sem SHA completo, sem duplicações e sem gates ausentes.
- O validador e os workflows não foram executados depois desta mudança. Nenhuma integração ocorreu.


## Hardening de credenciais nos contratos comerciais e operacionais — 24/12/2026

- PR #48 head atual cd9cb1d166a2e166ba50f9d660f7a99c61634428. Os contratos de reservas/pagamentos e a proposta SQL passaram a detectar padrões de Bearer, JWT, Google, Slack, Stripe, GitHub, AWS AKIA/ASIA e PEM, além de dados pessoais/pagamento.
- O DDL proposto define helper imutável public.commerce_contains_common_sensitive_data(text), com search_path vazio e EXECUTE concedido somente a service_role; doze constraints o usam nos campos sensíveis. O teste estático verifica a função, ACL e referências.
- PR #49 head atual 0c8904bd6f7dfe00c6c52b126210347a4af39902. Os contratos de suporte, marketing e operações agora verificam os mesmos formatos conhecidos em campos textuais.
- As novas especificações não foram executadas; o SQL continua proposta não aplicada e as PRs permanecem draft. Nenhuma chamada real ou integração ocorreu.


### Invariantes finais da proposta SQL comercial

- PR #48 head atual `cd9cb1d166a2e166ba50f9d660f7a99c61634428`.
- A especificação estática do DDL agora rejeita qualquer criação de policy nas três tabelas privadas, confirma RLS habilitado, grants mínimos e ausência de permissões DELETE/TRUNCATE para o ledger append-only.
- A função SQL de detecção de dados sensíveis cobre credenciais conhecidas e tem EXECUTE restrito a `service_role`.
- A proposta não foi aplicada nem restaurada em homologação; teste final e integração permanecem reservados.


## Segredos em atribuições genéricas — 24/12/2026

- PR #24 adiciona sanitização de atribuições longas de chaves/tokens na cópia enviada ao segundo provedor; head atual 5e392a845507a3631d03f257b543eb9abccfce6b.
- PR #49 amplia os contratos draft-only de atendimento, marketing e operações para rejeitar valores atribuídos a nomes de campos de segredo; head atual 0c8904bd6f7dfe00c6c52b126210347a4af39902.
- PR #48 aplica a mesma detecção em reservas/pagamentos e no helper SQL compartilhado, com especificação estática; head atual cd9cb1d166a2e166ba50f9d660f7a99c61634428.
- Nenhuma suíte foi executada; o SQL segue proposta não aplicada e nenhum conteúdo foi enviado a provedores externos.


### Cabeças finais após os filtros de segredo genéricos

- PR #24 (revisão cruzada): `5e392a845507a3631d03f257b543eb9abccfce6b`.
- PR #48 (ledger comercial e contratos): `cd9cb1d166a2e166ba50f9d660f7a99c61634428`.
- PR #49 (suporte/marketing/operações): `0c8904bd6f7dfe00c6c52b126210347a4af39902`.
- As três PRs continuam draft. Nenhuma suíte foi executada, nenhum provedor foi chamado e o DDL não foi aplicado.


## Fechamento da documentação de sanitização e testes preparados — 24/12/2026

- PR #24 (head `5e392a845507a3631d03f257b543eb9abccfce6b`): sanitização da revisão cruzada cobre credenciais de provedores conhecidas e atribuições genéricas de segredo. Os testes estão incluídos em `node --test`; não foram executados.
- PR #48 (head `cd9cb1d166a2e166ba50f9d660f7a99c61634428`): contratos de reserva/pagamento, helper SQL de credenciais e especificação estática no pacote. `npm run check` inclui a sintaxe de `commerce-schema-proposal.test.mjs`; nenhum teste ou SQL foi executado.
- PR #49 (head `0c8904bd6f7dfe00c6c52b126210347a4af39902`): contratos de suporte, marketing e operações cobrem credenciais conhecidas e atribuições genéricas; README e OPERATIONS-CONTRACTS atualizados. Testes não executados.
- As três PRs continuam draft; PR #24 e #49 seguem dependentes de suas bases empilhadas e não foram rebaseadas. Nenhuma integração, chamada paga, conexão de fornecedor ou alteração Supabase ocorreu.


## Retomada autônoma — inventário verificado em 24/12/2026 17:23 (-03:00)

Esta seção prevalece sobre inventários anteriores deste arquivo quando houver divergência de SHA ou estado.

### Pull requests de engenharia e operação

| PR | Branch | Head verificado | Estado | Observação |
|---|---|---|---|---|
| #39 | `agent/continuous-code-workflow-final` | `a50dfc4a38edf7ed365ee145f0ebc20cddfc622c` | draft/open, não mergeável | Executor de engenharia e workflows manuais; correção do mapeamento para `VOEGO_AGENT_ALLOW_PAID_CALLS` já consta no corpo da PR. |
| #40 | `fix/admin-recovery-redirect` | `61acc53c4cb10ca633f7789133aae8590c8125aa` | draft/open, mergeável | Documenta redirect de recuperação no domínio GitHub Pages; allowlist real do Supabase ainda precisa de confirmação operacional. |
| #41 | `docs/project-readme` | `2d87e1f8f93da448cf7c9e2359c593fe6d0b05ba` | draft/open, mergeável | README e limites arquiteturais. |
| #42 | `docs/project-status-checklist` | `93a931ad8cf655cb3d4b901f5cd7c7f610174716` | draft/open, mergeável | Este checklist mestre. |
| #48 | `feat/reservation-payment-contracts` | `cd9cb1d166a2e166ba50f9d660f7a99c61634428` | draft/open, mergeável | Contratos e proposta de ledger SQL; DDL não aplicado e testes não executados. |
| #49 | `feat/customer-ops-draft-contracts` | `0c8904bd6f7dfe00c6c52b126210347a4af39902` | draft/open, não mergeável | Contratos de suporte/marketing/operações; base #48 avançou, rebase permanece para integração. |

### Restrições desta retomada

- Nenhuma PR foi integrada, nenhum deploy/publicação adicional foi feito e nenhuma configuração de produção foi alterada.
- A ordem do projeto é concluir implementação, documentação, revisão estática e preparação operacional; os testes finais e a integração permanecem expressamente reservados para a etapa posterior.
- As especificações de testes podem ser preparadas e revisadas estaticamente, mas não executar a suíte final nem declarar aprovação de CI para heads que não tenham evidência correspondente.
- A proposta `supabase/COMMERCE-LEDGER-PROPOSAL.sql` continua não aplicada; não executar SQL de escrita.
- O smoke test Skyscanner continua desativado até credenciais comerciais e dupla aprovação explícita.
- A proteção Leaked Password Protection continua dependente de decisão de plano/custo; não alterar assinatura.
- O domínio de recuperação está documentado como `https://voego-air.github.io/admin.html`, mas a allowlist efetiva do Supabase Auth não foi confirmada nem modificada.

### Próximas tarefas seguras, antes da integração

1. Continuar revisão estática de workflows, contratos, adaptadores e documentação nas branches draft, sem executar os testes finais.
2. Fechar inconsistências documentais entre os heads atuais e o histórico de validações, mantendo cada evidência vinculada ao SHA exato.
3. Completar documentação operacional e critérios de configuração dos conectores sem inventar credenciais, fornecedores ou aprovações.
4. Deixar rebase, integração, execução final das suítes e homologação para a fase expressamente reservada.



## Inventário completo das PRs draft — conferência de 24/12/2026 17:25 (-03:00)

Heads e metadados consultados diretamente no GitHub nesta retomada. A coluna "mergeável" é apenas o estado informado pela API no momento da leitura; não equivale a aprovação técnica nem autorização para merge.

### Repositório de engenharia — `jamesalifhh-cmyk/VOEGO-AIR`

| PR | Escopo | Head SHA | Base | Draft | Mergeável |
|---|---|---|---|---|---|
| #9 | Fundação Agent GitHub-first | `8e930ff20ae3780fcac4a21d4aa5b18a7465d6aa` | main | sim | sim |
| #23 | Adaptador OpenAI provider-neutral | `d99a21c5f01785af53b5a9453539483e49e5a037` | agent/travel-inventory-contract | sim | sim |
| #24 | Revisão isolada Claude/OpenAI | `5e392a845507a3631d03f257b543eb9abccfce6b` | feat/openai-provider-adapter | sim | não |
| #26 | Adaptador Skyscanner Flights Live Prices v3 | `630fddd56fe2ce09c9d920020eb8bc4325f402ea` | agent/travel-inventory-contract | sim | sim |
| #27 | Autosuggest Skyscanner | `3c20d3727a9ed9bbbcd5dd0182b1e63694cc72ff` | feat/skyscanner-flights-adapter | sim | não |
| #28 | Refresh de preços por itinerário | `f58f09352b9dc97c90e23b33e11b964ecd70d5c5` | feat/skyscanner-autosuggest | sim | não |
| #29 | Detalhes de voo e trechos | `12e216b0dd9c32a07f30c757bfe7842c6db97b26` | feat/skyscanner-refresh-prices | sim | não |
| #30 | Ranking determinístico de voos | `d5eb0a9ee63d25e3d481d8c3ef565e0b11b8d564` | feat/skyscanner-flight-details | sim | não |
| #31 | Prontidão de acesso Skyscanner | `d7edaf2e63f4d7376689a2ec6d98557c432829d9` | feat/travel-flight-ranking | sim | não |
| #32 | Smoke test Skyscanner com dupla aprovação | `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1` | feat/skyscanner-access-readiness | sim | não |
| #33 | Execução recorrente limitada | `5f385b9b2f6c6eebe83a8abaeb1d14191e896ed2` | agent/github-actions-runtime | sim | não |
| #36 | Executor de código aprovado e validação | `a34049fa1e0e94a8ed21cb9c9cc86a7b6f45bd2c` | agent/continuous-execution | sim | sim |
| #39 | Integração manual do executor de engenharia | `a50dfc4a38edf7ed365ee145f0ebc20cddfc622c` | agent/continuous-code-execution-final | sim | não |
| #40 | Redirect de recuperação admin | `61acc53c4cb10ca633f7789133aae8590c8125aa` | main | sim | sim |
| #41 | README do projeto | `2d87e1f8f93da448cf7c9e2359c593fe6d0b05ba` | main | sim | sim |
| #42 | Checklist mestre | [head atual na PR](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/pull/42) | main | sim | sim |
| #48 | Contratos de reserva/pagamento e proposta de ledger | `cd9cb1d166a2e166ba50f9d660f7a99c61634428` | agent/continuous-code-workflow-final | sim | sim |
| #49 | Contratos de suporte/marketing/operações | `0c8904bd6f7dfe00c6c52b126210347a4af39902` | feat/reservation-payment-contracts | sim | não |

### Repositório oficial do GitHub Pages — `VOEGO-air/voegoair.github.io`

| PR | Escopo | Head SHA | Base | Draft | Mergeável |
|---|---|---|---|---|---|
| #2 | Documentação e status | `d935f864fa42415cc1d8bd7457d37fe1d5ca09e9` | main | sim | sim |
| #3 | Remoção do selo de manutenção | `0b1dadbe0fa9b8bf8bb82757ac0a31137e5b38bc` | main | sim | sim |
| #4 | Verificação de âncoras e contatos | `af3ad2ee97b8920b6bdcc3d3c400f741836bd2bf` | main | sim | sim |
| #5 | Links oficiais da extensão | `db7d4957d50f4f1047ed29982e534f1d70cc9e3c` | main | sim | sim |
| #6 | Segurança dos workflows e smoke test Claude | `853ce2f9f0e57d8e19f65a3d3778c486c93f1ef6` | main | sim | sim |

### Observações de execução

- Todas as PRs acima permanecem abertas em draft; nenhuma foi integrada nesta retomada.
- Heads mais recentes não herdam automaticamente o resultado de CI de commits anteriores. Não atribuir aprovação de CI ao head atual sem consultar o run correspondente.
- PRs #24, #31, #32, #33, #39 e #49 informam dependências de branches empilhadas e/ou estado não mergeável. Seus rebases ficam reservados à integração, conforme a ordem definida.
- O repositório oficial Pages tem PRs independentes do repositório de engenharia; manter os dois históricos e domínios distintos.
- Nenhum teste final foi executado por esta atualização documental. O CI que possa ser acionado automaticamente pelo evento de atualização da PR é evidência separada e deve ser consultado pelo SHA antes de qualquer afirmação.
- Não houve chamada paga, acesso comercial Skyscanner, operação de reserva/pagamento, alteração de configuração Supabase, merge ou publicação.


## Atualização da cadeia Skyscanner — heads finais consultados em 24/12/2026

| PR | Head SHA atual | Base | Estado GitHub |
|---|---|---|---|
| #26 | `630fddd56fe2ce09c9d920020eb8bc4325f402ea` | agent/travel-inventory-contract | draft / mergeable |
| #27 | `b853734705119151ba9458bac34527d40537c1fb` | feat/skyscanner-flights-adapter | draft / dependente |
| #28 | `16782e2f23d7b213b495e53c3b48597f8cf71449` | feat/skyscanner-autosuggest | draft / dependente |
| #29 | `d8d59d35726a6b1e14b757813b517ed4b438133f` | feat/skyscanner-refresh-prices | draft / dependente |
| #30 | `5b2e16d0a0add1c4f4a087fce1f9e91d70dffacc` | feat/skyscanner-flight-details | draft / dependente |
| #31 | `d7edaf2e63f4d7376689a2ec6d98557c432829d9` | feat/travel-flight-ranking | draft / dependente |
| #32 | `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1` | feat/skyscanner-access-readiness | draft / dependente |

As sete branches passaram pela verificação estrutural por leitura dos arquivos: timeout configurável por requisição, combinação do AbortSignal, validação de links HTTPS seguros, quatro casos novos de regressão e checagem de sintaxe dos arquivos no pacote. Essa leitura **não executou** `npm test`, `npm run check` nem GitHub Actions. Os resultados históricos (runs #762–#758) se referem aos heads anteriores e não cobrem as alterações desta retomada.

O fluxo real continua bloqueado até aprovação comercial/credencial Skyscanner e autorização específica do smoke test. Nenhuma chamada real, reserva ou cobrança foi realizada. As PRs continuam draft e não foram rebaseadas/mescladas.


## Correção adicional do gate de conectores — 24/12/2026

- Revisão estática do workflow `.github/workflows/agent-continuous.yml` identificou que a aprovação manual `approve_external_connectors` era armazenada em `AGENT_APPROVE_EXTERNAL_CONNECTORS`, mas não era propagada para a variável que o runtime realmente consulta: `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS`.
- Corrigido na branch da PR #39: o job agora mapeia explicitamente `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: ${{ env.AGENT_APPROVE_EXTERNAL_CONNECTORS }}` na etapa de execução. O gate continua desligado por padrão; a variável só recebe `true` quando a entrada de aprovação for marcada. O token GitHub permanece condicionado à aprovação paga e à aprovação de conectores.
- Documentação `agent-runtime/ENGINEERING-AUTOMATION.md` atualizada para registrar o contrato entre workflow e runtime.
- Commits desta correção: workflow `c0cdc59a77953464c94417ef8d398b0dbbca0dee`; documentação `9013fb5975b94249330ab96b902c3c642e300c2e`.
- PR #39 head após as alterações: `9013fb5975b94249330ab96b902c3c642e300c2e`; continua draft/open e não mergeável segundo a leitura da API. Nenhum teste foi executado nesta correção, por permanecerem reservados os testes finais. Nenhuma chamada paga ou conector externo foi acionado.


## Hardening do adaptador OpenStreetMap — 24/12/2026

- Revisão encontrou que a validação de perfil/coordinates existia no catálogo, mas os handlers exportados podiam ser chamados diretamente sem a mesma proteção.
- O adaptador agora valida perfil estritamente em `car|bike|foot`, latitude entre -90 e 90, longitude entre -180 e 180 e consulta de geocodificação de 2–200 caracteres antes de qualquer requisição.
- Adicionados casos de regressão em `openstreetmap-adapter.test.mjs` para perfil com path traversal, coordenadas fora do intervalo e consulta vazia.
- Commits: adaptador `1212546d5402e6cfdf9d9256f767983039aeb07e`; casos de regressão `7e71b5f388eb3d491d20650e70498a41332ef91d`; documentação `0de8ea277a30bdd403b225e8e48745f72c99afc5`.
- PR #39 head verificado nesta atualização: `7e71b5f388eb3d491d20650e70498a41332ef91d`. Testes não executados; integração permanece reservada.


## Hardening de rede e cadeia de suprimentos da Skyscanner — 24/12/2026

### Proteções do adaptador propagadas

Nas sete branches #26–#32, o adaptador agora aplica:
- Timeout HTTP por chamada: 30 segundos por padrão, configurável entre 1 e 120 segundos.
- Combinação de `AbortSignal.timeout(timeoutMs)` com o sinal do chamador via `AbortSignal.any`; sinais de tipo inválido são rejeitados.
- Deep links de itinerários analisados pela API `URL`; somente HTTPS válido, sem usuário/senha, hostname local/interno ou IP literal é aceito.
- Quatro casos novos de regressão: timeout, cancelamento, limites de configuração e rejeição de links inseguros.
- `npm run check` inclui os arquivos do adaptador e teste; `npm test` continua com execução automática dos testes do Node.

### CI de regressão do adaptador

O workflow `agent-validation.yml` de todas as branches #26–#32 ganhou verificações Ruby estáticas para timeout, cancelamento, deep links, testes de regressão e sintaxe do pacote. Os sete heads finais passaram esses guardas em CI automático. A validação adicional de Actions/checkout por passo também passou em #26–#32.

### Actions externas fixadas e checkout isolado

As branches #26–#30 foram atualizadas para SHA imutável. A auditoria estrutural dos sete conjuntos de workflows ficou assim:

| PR | Workflows | Actions externas | Checkouts isolados | Actions sem SHA | Configuração duplicada/ausente |
|---|---:|---:|---:|---:|---:|
| #26 | 4 | 9 | 4/4 | 0 | 0 |
| #27 | 4 | 9 | 4/4 | 0 | 0 |
| #28 | 4 | 9 | 4/4 | 0 | 0 |
| #29 | 4 | 9 | 4/4 | 0 | 0 |
| #30 | 4 | 9 | 4/4 | 0 | 0 |
| #31 | 4 | 9 | 4/4 | 0 | 0 |
| #32 | 5 | 11 | 5/5 | 0 | 0 |

SHAs oficiais consultados diretamente nos repositórios das Actions:
- `actions/checkout@v5.0.0`: `08c6903cd8c0fde910a37f88322edcfb5dd907a8`.
- `actions/checkout@v4.2.2`: `11bd71901bbe5b1630ceea73d27597364c9af683`.
- `actions/setup-node@v5.0.0`: `a0853c24544627f65ddf259abe73b1d18a591444`.
- `actions/upload-artifact@v4.6.2`: `ea165f8d65b6e75b540449e92b4886f43607fa02`.
- `actions/setup-python@v5.6.0`: `a26af69be951a213d495a4c3e4e4022e16d87065`.

### Heads e estado atual

| PR | Head SHA | Base | Draft | Mergeável |
|---|---|---|---|---|
| #26 | `0f981458bc33b60a15e033b98932eea4365606c7` | agent/travel-inventory-contract | sim | sim |
| #27 | `da1c34b9ba6bbad797b8fd427ff061e2afdada6f` | feat/skyscanner-flights-adapter | sim | não |
| #28 | `da29ed55096c6f101dabb2c3abbd2e95ef1fdd5d` | feat/skyscanner-autosuggest | sim | não |
| #29 | `72e6366c3ddd4b62496fbbbe3385e70bbcaaa045` | feat/skyscanner-refresh-prices | sim | não |
| #30 | `cd9cdb0920b83443266bfef7a30cbaffa6fcda73` | feat/skyscanner-flight-details | sim | não |
| #31 | `d7edaf2e63f4d7376689a2ec6d98557c432829d9` | feat/travel-flight-ranking | sim | não |
| #32 | `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1` | feat/skyscanner-access-readiness | sim | não |

A auditoria foi somente por leitura de arquivos. Nenhum `npm test`, `npm run check`, workflow GitHub, smoke test real, reserva ou pagamento foi executado após estes commits. Os PRs permanecem draft; rebase e integração continuam reservados.


## CI automático final após correção dos validadores — 24/12/2026

As atualizações de workflow dispararam execuções automáticas de push/pull_request. A primeira rodada detectou dois falsos negativos nos verificadores: a comparação do nome do teste não considerava a vírgula de testes assíncronos e, em #31/#32, a validação ainda procurava a variável singular `VOEGO_AGENT_ALLOW_PAID_CALL`. Ambos foram corrigidos; a gate operacional usa o nome plural `VOEGO_AGENT_ALLOW_PAID_CALLS`.

### Evidências dos heads finais

| PR | Head final | Agent runtime validation | Testes / sintaxe / guardas |
|---|---|---|---|
| #26 | `0f981458bc33b60a15e033b98932eea4365606c7` | [51662357489](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662357489) | sucesso |
| #27 | `da1c34b9ba6bbad797b8fd427ff061e2afdada6f` | [51662364655](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662364655) | sucesso |
| #28 | `da29ed55096c6f101dabb2c3abbd2e95ef1fdd5d` | [51662371021](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662371021) | sucesso |
| #29 | `72e6366c3ddd4b62496fbbbe3385e70bbcaaa045` | [51662387940](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662387940) | sucesso |
| #30 | `cd9cdb0920b83443266bfef7a30cbaffa6fcda73` | [51662395120](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662395120) | sucesso |
| #31 | `d7edaf2e63f4d7376689a2ec6d98557c432829d9` | [51662578698](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662578698) | sucesso |
| #32 | `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1` | [51662586822](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662586822) | sucesso |

Os sete workflows concluíram com sucesso nos passos de `npm test`, `npm run check` e novo validador estático. Em #31/#32 também passou a validação de YAML/gates do workflow manual/live. A execução automática testou os mocks e contratos locais; não fez chamada de rede à Skyscanner.

As PRs continuam draft. #26 é a única que a API informa como mergeable neste momento; #27–#32 continuam dependentes de suas bases empilhadas. Não houve rebase, merge ou integração. O smoke test real, que exigiria credencial comercial e duas aprovações, continua sem execução.


## Confirmação final da cadeia Skyscanner e guardas CI — 24/12/2026

### Heads atuais e CI

| PR | Head final | Run Agent runtime validation | Resultado |
|---|---|---|---|
| #26 | `f0076531ad8e00b059ffc23d722f5a53fcb9d952` | [51662974033](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662974033) | sucesso |
| #27 | `b853734705119151ba9458bac34527d40537c1fb` | [51662980555](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662980555) | sucesso |
| #28 | `16782e2f23d7b213b495e53c3b48597f8cf71449` | [51662987013](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662987013) | sucesso |
| #29 | `d8d59d35726a6b1e14b757813b517ed4b438133f` | [51662993338](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662993338) | sucesso |
| #30 | `5b2e16d0a0add1c4f4a087fce1f9e91d70dffacc` | [51663000142](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51663000142) | sucesso |
| #31 | `d7edaf2e63f4d7376689a2ec6d98557c432829d9` | [51663294239](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51663294239) | sucesso |
| #32 | `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1` | [51663303752](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51663303752) | sucesso |

Todos os sete runs concluíram `npm test`, `npm run check`, validador de timeout/AbortSignal/deep links e validador de SHA/checkout. #31/#32 também passaram pela validação de gate de chamadas pagas e conectores; #32 passou pela validação do workflow live. Os runs executaram testes locais/mocks, não chamaram o fornecedor.

### Correções dos validadores

- Corrigida a comparação Ruby que não reconhecia a vírgula em declarações de teste assíncronas.
- Corrigida a validação do nome real da variável runtime `VOEGO_AGENT_ALLOW_PAID_CALLS` nas branches #31/#32.
- Corrigido o método de string Ruby `splitlines` para `lines`.
- As versões finais dos validadores passaram em todos os sete heads listados acima.

### Estado de integração e dependências externas

As sete PRs seguem draft. #26 é a única que a API indica como mergeable; #27–#32 permanecem não mergeable por dependências de base empilhada. Nenhuma branch foi rebaseada, mesclada ou publicada. O smoke test comercial Skyscanner não foi executado, pois ainda depende de aprovação comercial, credencial oficial e autorização explícita para a chamada real. Não houve reserva ou cobrança.


## Correção de consistência do inventário Skyscanner — 24/12/2026

Ajustados os parágrafos de estado e a tabela histórica de branches para não confundir heads intermediários com os heads finais. As evidências finais permanecem:
- #26 `f0076531ad8e00b059ffc23d722f5a53fcb9d952` — run [51662974033](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662974033), sucesso.
- #27 `b853734705119151ba9458bac34527d40537c1fb` — run [51662980555](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662980555), sucesso.
- #28 `16782e2f23d7b213b495e53c3b48597f8cf71449` — run [51662987013](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662987013), sucesso.
- #29 `d8d59d35726a6b1e14b757813b517ed4b438133f` — run [51662993338](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51662993338), sucesso.
- #30 `5b2e16d0a0add1c4f4a087fce1f9e91d70dffacc` — run [51663000142](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51663000142), sucesso.
- #31 `d7edaf2e63f4d7376689a2ec6d98557c432829d9` — run [51663294239](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51663294239), sucesso.
- #32 `6e9675af769f05ac5cd91d7f71e7c2377eb2e5f1` — run [51663303752](https://github.com/jamesalifhh-cmyk/VOEGO-AIR/actions/runs/51663303752), sucesso.

Os sete runs concluíram os testes automatizados com mocks, a sintaxe, o guard de timeout/deep link e a validação de Actions/checkout. Isso não representa smoke test comercial: nenhuma chamada real à Skyscanner foi feita. As PRs permanecem draft; a cadeia não foi rebaseada nem integrada.
