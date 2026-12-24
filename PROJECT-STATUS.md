# VOEGO AIR — checklist mestre do projeto

Este arquivo é a referência contínua das 12 fases. Uma fase só é marcada como concluída quando a implementação estiver integrada na branch principal e a validação correspondente estiver comprovada. PR em rascunho, CI isolado ou teste com mocks não equivalem a homologação de produção.

## Legenda

- [x] Concluído e integrado na branch principal, com validação comprovada.
- [ ] Em andamento, pendente, bloqueado ou aguardando integração.
- **Parcial** indica que há código e testes em branches/PRs, mas a fase ainda não está concluída.

## Fases

### 1. Fundação e arquitetura
- [ ] Arquitetura final integrada e aprovada na branch principal.
- [ ] Contratos entre site, Agent, serviços e dados homologados.
- [ ] Ambientes de desenvolvimento, homologação e produção comprovados.

**Estado:** parcial. Há fundação de runtime e contratos implementados em branches; a cadeia ainda depende de integração e homologação.

### 2. Redesign VOEGO AIR 2.0
- [ ] Redesign integrado na branch principal.
- [ ] Responsividade e acessibilidade validadas nos dispositivos-alvo.
- [ ] Navegação e fluxos reais conectados aos serviços.

**Estado:** em andamento; PR #8 permanece em rascunho e não mesclada. A prévia recebeu correções de categorias e datas; workflow #45 validou a implementação isolada, sem integrar a homepage oficial.

### 3. Motor Super Agent
- [ ] Runtime completo integrado e executável no ambiente oficial.
- [ ] Planejamento, roteamento, ferramentas, memória operacional e execução multi-etapas homologados.
- [x] Cliente Anthropic nativo integrado na branch principal por PR #21.
- [ ] Seleção e colaboração entre provedores de IA homologadas; o adaptador OpenAI em PR #23 ainda é dependente e não mesclado. O head atualizado passou no workflow #728 com 444 testes, incluindo continuidade do estado de raciocínio no ciclo Responses/tool calling.

**Estado:** parcial. Integração do cliente Anthropic foi mesclada; o runtime completo e a integração multi-provedor ainda não estão concluídos.

### 4. Oito departamentos e 48 especialistas
- [ ] Catálogo completo integrado na branch principal.
- [ ] Roteamento, permissões departamentais e execução de especialistas homologados.
- [ ] Testes integrados de ponta a ponta após merge.

**Estado:** parcial; implementação e testes existem em PRs de fundação, mas ainda aguardam integração.

### 5. Segurança, permissões e auditoria
- [ ] Modelo de permissões e aprovações integrado e homologado.
- [ ] Auditoria e trilhas operacionais validadas no ambiente real.
- [ ] Gestão e rotação de credenciais testadas sem exposição de segredos.

**Estado:** parcial; há guardrails e testes em branches, mas a cadeia de segurança permanece pendente de merge e homologação.

### 6. Pesquisa de viagens
- [ ] Pesquisa de voos conectada à experiência do site e integrada na branch principal.
- [ ] Autosuggest de cidades/aeroportos homologado com acesso real.
- [ ] Atualização de tarifas e apresentação de itinerários homologadas.
- [ ] Pesquisa de hospedagem, veículos e experiências integrada.

**Estado:** parcial. A cadeia Skyscanner implementa busca, autosuggest, refresh de tarifa, detalhes dos voos e ordenação; PRs #26–#30 permanecem em rascunho e não mescladas. As correções de documentação da cadeia foram validadas nos workflows #762 (PR #26), #763 (PR #27) e #765 (PR #28), todos aprovados. PR #29 foi reforçada contra referências malformadas e limites excessivos; workflows #732 e #740 passaram com 457 testes. PR #30 recebeu desempate lexical independente de localidade e testes de duração/métricas ausentes; workflows #734 e #741 passaram com 457 testes. PR #31 passou no workflow #757 com 459 testes; a verificação de prontidão agora informa presença da chave sem acionar a regra de redação de segredos e prova que não há chamada de rede.

### 7. Integrações com fornecedores e inventário
- [ ] Acesso comercial Skyscanner aprovado e credencial válida confirmada.
- [ ] Teste real de busca e atualização de tarifa concluído.
- [ ] Contratos de fornecedores adicionais e fallback homologados.
- [ ] Monitoramento de preço, disponibilidade, limites e erros em produção.

**Estado:** parcial/bloqueado por acesso externo. Adaptador e workflow de teste estão preparados; nenhuma chamada real à Skyscanner foi executada. PRs #26–#32 permanecem em rascunho.

### 8. Reservas, alterações e cancelamentos
- [ ] Fornecedor de reservas aprovado e integrado.
- [ ] Criação, consulta, alteração e cancelamento homologados.
- [ ] Idempotência, reconciliação e tratamento de falhas testados.

**Estado:** não iniciado. O adaptador atual apenas pesquisa, atualiza preços e encaminha ao fornecedor; não cria reservas.

### 9. Pagamentos e reembolsos
- [ ] Provedor de pagamentos aprovado e integrado.
- [ ] Autorização, captura, estorno e reembolso homologados.
- [ ] Reconciliação financeira, antifraude e trilha de auditoria validadas.

**Estado:** não iniciado. Nenhum pagamento é processado.

### 10. Suporte, marketing e operações
- [ ] Fluxos reais de suporte integrados e homologados.
- [ ] Marketing conectado às plataformas autorizadas, com publicação controlada.
- [ ] Operações, filas, incidentes e escalonamento validados.

**Estado:** parcial; existem módulos e especialistas em branches, mas a integração operacional final ainda não foi comprovada.

### 11. Integração e homologação
- [ ] Cadeia de PRs dependentes integrada na ordem correta.
- [ ] Testes integrados entre site, Agent, fornecedores e dados aprovados.
- [ ] Homologação funcional, segurança, privacidade e resiliência concluídas.
- [ ] Testes reais externos autorizados e documentados.

**Estado:** pendente. CI de branches comprova testes automatizados, não homologação ponta a ponta nem disponibilidade real dos fornecedores.

### 12. Lançamento, monitoramento e expansão
- [ ] Aprovação de lançamento e publicação em produção.
- [ ] Monitoramento, alertas, métricas, backups e resposta a incidentes ativos.
- [ ] Plano de suporte, continuidade e expansão aprovado.

**Estado:** não iniciado; não há declaração de lançamento 100% concluído.

## Evidências recentes — outras frentes

| PR | Entrega | Evidência / estado |
|---|---|---|
| #8 | Prévia VOEGO AIR 2.0 | Workflow #45 aprovado; draft, isolada e não mesclada |
| #23 | Adaptador OpenAI Responses e seleção de provider | Workflow #728 aprovado; 444 testes, incluindo continuidade de raciocínio; draft e dependente |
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

## Critério de progresso

Não publicar percentual global baseado apenas em arquivos criados ou testes isolados. Atualizar cada fase conforme merge, validação integrada, acesso real aos fornecedores e homologação operacional forem comprovados.
