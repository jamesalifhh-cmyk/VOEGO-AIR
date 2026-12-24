# VOEGO AIR Agent — engenharia com aprovação explícita

## Fluxo

O workflow `.github/workflows/agent-engineering-task.yml` permite uma execução manual do departamento Engineering. O modelo não recebe ferramentas de escrita. Ele só pode apresentar uma proposta estruturada por meio de `github_review_change_proposal`.

Quando a execução é iniciada com as duas aprovações independentes, o runtime valida a proposta, cria uma branch de tarefa a partir de `main`, grava os módulos permitidos e abre uma Pull Request como draft. O executor nunca faz merge nem deploy.

## Duas aprovações obrigatórias

- `approve_paid_call=true`: autoriza uma chamada paga ao provedor de IA nesta execução.
- `approve_repository_writes=true`: autoriza criação de branch, escrita nos caminhos allowlisted e abertura de PR draft nesta execução.

As duas entradas começam em `false`. O job não inicia se uma delas estiver desmarcada ou se o workflow for iniciado fora de `main`.

## Pré-requisitos

- Integrar a cadeia de PRs que contém o runtime e este workflow, após revisão e CI aprovado.
- Configurar `ANTHROPIC_API_KEY` como GitHub Actions secret.
- O workflow usa o `github.token` temporário, com permissões de job limitadas a `contents: write` e `pull-requests: write`.
- Os segredos só são injetados na etapa final, depois do checkout, testes e verificações de sintaxe.
- Checkout usa `persist-credentials: false`.
- Nenhuma integração externa de viagem, mapas, Supabase ou OpenSEO é habilitada.
- No workflow de revisão contínua, a aprovação `approve_external_connectors` é propagada explicitamente para `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS`; sem essa variável o runtime mantém todos os conectores desativados, mesmo que a entrada manual esteja marcada.

## Limites do executor

- Até seis arquivos por proposta e limites de tamanho do validador.
- Uma única proposta por tarefa; se o Agent enviar uma segunda proposta, o runtime descarta a primeira e falha fechado sem criar branch, gravar arquivos ou abrir PR.
- Somente módulos `.mjs` em `agent-runtime/src/` ou `agent-runtime/docs/`.
- Caminhos normalizados; arquivos de credenciais, padrões comuns de segredo e conteúdo suspeito são rejeitados.
- Branch de tarefa criada exclusivamente a partir de `main`.
- PR sempre draft e direcionada a `main`.
- Cancelamento é verificado antes de cada gravação e novamente antes de abrir a PR; uma branch parcial pode permanecer para auditoria e limpeza manual.
- CI completo deve ser executado na PR antes de qualquer revisão de merge.
- Falha no provedor, no GitHub ou na validação interrompe a execução; não há retry automático de escrita.

## Custos e operações proibidas

A agenda de revisão recorrente não habilita este workflow. A execução de engenharia é somente manual e requer as duas aprovações por execução. Não faz merge, publicação, deploy, reserva, pagamento, reembolso, alteração de billing nem operação destrutiva.

Os jobs são finitos, com timeout máximo de 60 minutos. Isso não é um daemon 24/7 nem garante execução ininterrupta entre jobs.
