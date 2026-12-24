# Runbook operacional — VOEGO AIR

**Estado:** procedimento proposto; nenhum sistema de incidentes, fila, alerta ou comunicação operacional foi conectado nesta etapa.

Este runbook orienta a resposta humana a incidentes. Não autoriza o Agent a executar mudanças de produção, cancelar reservas, movimentar dinheiro, enviar notificações ou publicar comunicados.

## 1. Classificação de severidade

| Nível | Exemplos | Tratamento inicial |
|---|---|---|
| P1 — crítico | Exposição de dados pessoais/credenciais; cobrança duplicada; reserva confirmada sem inventário; alteração administrativa não autorizada; perda de integridade financeira. | Interromper a operação afetada, preservar evidências, envolver segurança/engenharia e responsável de negócio. Não tentar corrigir por escrita em produção sem autorização. |
| P2 — alto | Fornecedor indisponível; divergência relevante de preço/status; fila de webhooks atrasada; falhas generalizadas no login administrativo. | Suspender somente o fluxo afetado, confirmar impacto e acionar responsável técnico/fornecedor. |
| P3 — moderado | Conteúdo desatualizado, falha isolada de imagem ou problema limitado de navegação sem impacto em dados ou transações. | Registrar ocorrência, reproduzir em ambiente controlado e priorizar correção. |
| P4 — baixo | Ajustes de texto, melhorias de interface ou inconsistências cosméticas sem impacto operacional. | Registrar como melhoria e planejar em backlog. |

Os exemplos orientam triagem; a classificação final deve considerar impacto real, extensão e risco de agravamento. Não definir metas de SLA ou limites de alerta sem uma linha de base operacional e aprovação dos responsáveis.

## 2. Papéis e responsabilidades

- **Incident commander / responsável de operações:** coordena a ocorrência, define severidade e registra decisões.
- **Engenharia:** investiga código, disponibilidade, integridade e segurança; prepara correções e rollback.
- **Segurança e privacidade:** lidera incidentes de credenciais, acesso indevido e dados pessoais; define contenção e comunicação obrigatória.
- **Responsável financeiro:** reconcilia operações e relatórios do PSP; não autoriza movimentações por inferência.
- **Responsável de viagens:** reconcilia status e referências do fornecedor; não presume confirmação por uma busca ou cotação.
- **Atendimento:** prepara rascunhos factuais, sem solicitar senhas, dados de cartão ou documentos em canais não autorizados.

## 3. Fluxo padrão de resposta

1. **Detectar e registrar:** anotar horário, serviço, referência opaca, origem do alerta e evidência técnica mínima.
2. **Classificar:** determinar severidade, impacto conhecido, sistemas envolvidos e se há risco de ampliação.
3. **Conter:** suspender apenas a funcionalidade afetada por mecanismo aprovado. Se isso exigir produção, segredo, credencial, cancelamento ou alteração de permissões, solicitar autorização humana específica.
4. **Preservar evidência:** guardar IDs de execução, event IDs, request/correlation IDs, timestamps e logs sanitizados. Não copiar payloads com dados pessoais, tokens, senhas ou informações de cartão para issues, PRs ou chats.
5. **Investigar:** comparar logs, estados internos e referências do fornecedor. Diferenciar operação confirmada, falha confirmada e resultado desconhecido.
6. **Recuperar:** executar correção em ambiente não produtivo, obter revisão e autorização, definir rollback e só então propor a mudança operacional.
7. **Comunicar:** preparar rascunho claro com fatos confirmados, impacto conhecido, medidas em andamento e próxima atualização. Não afirmar prazo, reembolso, disponibilidade ou resolução sem confirmação.
8. **Encerrar e aprender:** registrar causa raiz, impacto, ações preventivas, responsável e evidências não sensíveis.

## 4. Incidentes de viagem e reservas

- Se a busca ou atualização de preço falhar, não exibir um preço antigo como atual; sinalizar indisponibilidade ou exigir nova cotação.
- Se a resposta da criação de reserva expirar, tratar o resultado como **desconhecido**, não como falha nem sucesso. Consultar a referência/idempotency key no fornecedor antes de qualquer retry.
- Se houver divergência de inventário, confirmação ou cancelamento, suspender novas tentativas daquela operação e reconciliar o estado com o fornecedor.
- Não criar uma nova reserva automaticamente para “compensar” uma operação incerta.
- Não prometer disponibilidade, emissão, cancelamento, alteração ou reembolso com base apenas em estado local.
- Escalar alterações com multa, perda de inventário ou impacto financeiro ao responsável humano de viagens/finanças.

## 5. Incidentes de pagamento

- Diante de cobrança duplicada, captura desconhecida, webhook inválido ou divergência de liquidação, interromper novas tentativas automáticas da operação afetada.
- Não repetir captura ou refund após timeout sem consultar o PSP com a mesma chave de idempotência e referência externa.
- Conciliar intenção, autorização, captura, refund e liquidação usando IDs do PSP, valores em unidade mínima da moeda e timestamps.
- Nunca coletar ou registrar PAN, CVV, senha, token do PSP ou credenciais no Agent, site, logs ou chamados comuns.
- Reembolsos, estornos, voids e ajustes de ledger requerem aprovação específica e execução no fluxo oficial do PSP; este runbook não autoriza transações.

## 6. Incidentes de segurança e privacidade

- Suspeita de credencial exposta: restringir uso pelo procedimento aprovado do provedor, solicitar rotação/revogação ao responsável e inspecionar o alcance. Não copiar o segredo para o relatório.
- Acesso administrativo suspeito: revisar sessões, eventos de autenticação, papel em `app_metadata` e nível MFA; bloquear acesso apenas via procedimento autorizado.
- Exposição de dados: preservar evidência mínima, limitar acessos, identificar categorias e escopo afetados e acionar responsáveis de privacidade/jurídico para avaliar obrigações de notificação.
- Não apagar logs ou evidências para “limpar” a ocorrência. Respeitar retenção e acesso mínimo.
- A proteção contra senhas vazadas no Supabase permanece pendente do requisito de plano Pro+ e decisão do titular da organização.

## 7. Observabilidade e indicadores a estabelecer

Antes de ativar alertas, definir baseline, janela de medição, limiar, responsável e procedimento. Indicadores candidatos:

- taxa de sucesso/erro/timeout por fornecedor e operação;
- divergência entre status local e estado confirmado pelo fornecedor;
- idade de cotações e quantidade de preços não atualizados;
- idade de webhooks pendentes, eventos inválidos e eventos duplicados;
- operações com resultado desconhecido e tempo até reconciliação;
- divergência de capturas, reembolsos e liquidações;
- falhas de login administrativo, MFA e alterações de papel;
- erros de frontend, disponibilidade de páginas e falhas do CMS.

Não há SLO, threshold, retenção ou canal de alerta aprovado nesta etapa; não inventar metas numéricas.

## 8. Retomada e pós-incidente

Uma funcionalidade suspensa só deve ser retomada após:
- causa identificada ou risco residual explicitamente aceito;
- estado reconciliado com o fornecedor/banco, quando aplicável;
- correção revisada e rollback disponível;
- credenciais e permissões validadas por responsável;
- autorização específica para reativar a operação;
- registro da decisão e do responsável.

O relatório posterior deve conter linha do tempo, impacto confirmado, causa, contenção, recuperação, lacunas, tarefas preventivas e evidências sanitizadas.

## Limite do estado atual

Este arquivo é apenas uma referência operacional proposta. Não existem aqui serviços de alerta, filas de incidentes, integrações com helpdesk, monitoramento financeiro contínuo, escalonamento automático ou comunicação a clientes. Nada neste documento modifica a produção ou concede autorização para ações sensíveis.
