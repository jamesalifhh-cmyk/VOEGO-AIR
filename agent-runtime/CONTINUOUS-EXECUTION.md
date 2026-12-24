# Execução contínua do VOEGO AIR Agent

## O que esta automação faz

O workflow `.github/workflows/agent-continuous.yml` acrescenta duas formas de continuidade ao runtime GitHub-first:

- **Execução manual:** recebe uma tarefa e exige confirmações separadas para chamada paga e leitura GitHub somente leitura.
- **Revisão recorrente:** agenda uma análise a cada seis horas, mas só inicia quando as três variáveis independentes `VOEGO_AGENT_SCHEDULE_ENABLED=true`, `VOEGO_AGENT_SCHEDULE_PAID_CALL_APPROVED=true` e `VOEGO_AGENT_SCHEDULE_EXTERNAL_CONNECTORS_ENABLED=true` estão definidas.

Cada execução é um job finito do GitHub Actions, com timeout máximo de 60 minutos, testes antes da chamada ao modelo e orçamento global limitado a 33 chamadas. A revisão agendada usa no máximo 12 chamadas, quatro departamentos e não habilita conectores externos.

## Limites importantes

Esta automação não mantém um processo ativo entre jobs e não garante trabalho ininterrupto por horas. Ela cria execuções independentes e recorrentes, com histórico, logs e resumo de auditoria no GitHub Actions.

O runtime atual é de análise e planejamento. Ele não recebe permissão de escrita no repositório, não altera código, não cria branches ou PRs, não faz merge e não publica. A proposta de mudança de código continua exigindo uma etapa de implementação isolada e revisão humana. O workflow também não chama APIs externas de viagem, mapas, Supabase ou OpenSEO.

## Como habilitar

1. Integre primeiro a PR de fundação do Agent (#9) e esta PR dependente, após revisão e CI aprovado.
2. Cadastre `ANTHROPIC_API_KEY` como GitHub Actions secret. Nunca coloque a chave em arquivos, variáveis públicas, issues ou logs.
3. Para habilitar somente execuções manuais, mantenha `VOEGO_AGENT_SCHEDULE_ENABLED` ausente ou diferente de `true`. Abra Actions → **VOEGO AIR Agent — continuous review** → Run workflow. Marque a aprovação de chamadas pagas apenas quando desejar autorizar aquela execução.
4. Para habilitar revisões recorrentes, configure `VOEGO_AGENT_SCHEDULE_ENABLED=true`; separadamente, `VOEGO_AGENT_SCHEDULE_PAID_CALL_APPROVED=true` autoriza o custo de IA e `VOEGO_AGENT_SCHEDULE_EXTERNAL_CONNECTORS_ENABLED=true` autoriza somente a leitura GitHub. Sem as três variáveis, o job não inicia. A revisão agendada permanece limitada a 12 chamadas e quatro departamentos.
5. Acompanhe cada execução em Actions. O resumo contém somente metadados de auditoria permitidos; não registra a tarefa original, respostas do modelo, payloads de ferramentas ou credenciais.

## Controles de segurança

- O job só executa na branch confiável `main`; nunca executa código de uma branch de PR com segredos.
- Checkout usa `persist-credentials: false`.
- Token GitHub com permissões somente de leitura para conteúdo, issues e pull requests; somente é fornecido quando as aprovações de custo e conector estão simultaneamente ativas.
- Segredos são injetados somente na etapa de execução aprovada.
- Conectores externos não são habilitados neste workflow.
- Chamadas pagas são bloqueadas por padrão na execução manual; o agendamento só funciona com a variável explícita de opt-in.
- O fluxo termina em caso de erro, cancelamento, limite de tempo ou orçamento.
- Merge, publicação, transações, billing e operações destrutivas continuam fora do escopo.

## Evolução necessária para execução de código

A próxima fase será conectar propostas de alteração a um executor isolado que crie branch e PR draft, mantendo testes obrigatórios e revisão humana. A automação atual não deve ser descrita como agente que modifica o próprio repositório.