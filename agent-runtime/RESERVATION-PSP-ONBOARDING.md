# Checklist de seleção e onboarding de fornecedores

**Estado:** requisitos de seleção definidos; nenhum fornecedor de reserva ou PSP foi escolhido ou contratado.

Este documento não representa recomendação comercial nem autorização de conexão. O objetivo é evitar integrar um fornecedor antes que requisitos técnicos, contratuais, operacionais e de segurança estejam documentados.

## 1. Fornecedor de reservas e inventário de viagens

Antes da escolha, solicitar e registrar:

- Produtos e mercados cobertos: voos, hospedagem, veículos, experiências e pacotes; países, moedas e idiomas.
- Acesso sandbox separado de produção, documentação oficial versionada, política de rate limits, limites de concorrência e processo de suporte a incidentes.
- Contrato de pesquisa, preço final, impostos/taxas, moeda, bagagem, regras tarifárias, disponibilidade e validade da cotação.
- Fluxo formal de criação/hold/confirmação, expiração do hold, idempotência e comportamento em timeout ou resposta incerta.
- APIs específicas de consulta, alteração, cancelamento e status; regras de elegibilidade, multas, prazos e reembolsos.
- Webhooks com assinatura verificável, timestamp, identificador único do evento, política de repetição e procedimento de replay seguro.
- Exportação de transações e relatórios para conciliação com referências do fornecedor.
- Política de dados pessoais, retenção, suboperadores, localização de dados, incidentes, SLA, suporte 24/7 quando aplicável e encerramento contratual.

**Critérios mínimos de bloqueio:** não implementar compra se o fornecedor não documentar idempotência, estado da reserva, confirmação do inventário, política de cancelamento e mecanismo de conciliação. Não tratar retorno de busca ou atualização de tarifa como reserva concluída.

## 2. Provedor de pagamentos (PSP)

Antes da escolha, solicitar e registrar:

- Entidade contratante, países aceitos, moedas, métodos de pagamento e disponibilidade de sandbox.
- Checkout hospedado/tokenização oferecidos pelo PSP; evitar receber ou armazenar PAN, CVV ou dados completos do titular na VOEGO AIR.
- Fluxo documentado de criação de sessão, autorização, captura, cancelamento/void, reembolso total/parcial, disputa e chargeback.
- Idempotency keys em criação, captura e refund, com regras claras para retry e consulta de operação de resultado incerto.
- Webhooks assinados, rotação de segredo, timestamp, event ID, proteção contra replay e retries.
- Suporte a autenticação reforçada quando exigida pelo mercado, regras antifraude, retenções, chargeback e conciliação.
- Relatórios de liquidação, taxas, estornos, saldo e referências do PSP; calendário de liquidação e tratamento de divergência.
- Termos, taxas, reserva financeira, SLA, suporte, requisitos de segurança e privacidade, suboperadores e processo de encerramento.

**Critérios mínimos de bloqueio:** não habilitar cobrança sem sandbox funcional, checkout/tokenização adequada, verificação server-side de webhook, idempotência durável, conciliação e procedimento operacional para falhas/estornos.

## 3. Contrato de integração esperado

Cada adaptador deverá implementar uma interface específica do fornecedor, isolada do frontend e do domínio:

- Credenciais exclusivamente server-side, em secret manager; nunca em HTML, JavaScript público, logs ou artefatos.
- Timeout, AbortSignal, retries limitados e tratamento explícito de resultado incerto.
- Chave de idempotência durável e única por operação.
- Registro mínimo de cada tentativa, correlation ID, referência externa, transição de estado e erro sanitizado, sem armazenar payloads sensíveis.
- Webhook autenticado e validado antes de chamar `applyReservationEvent` ou `applyPaymentEvent`. O booleano de verificação desses contratos representa uma pré-condição do adaptador confiável; ele **não** executa validação criptográfica.
- Persistência transacional de estado e evento para impedir concorrência e reprocessamento.
- Fila/reconciliação para eventos perdidos, fora de ordem ou com resposta incerta.
- Feature flags independentes para sandbox, produção, reserva, captura, cancelamento e reembolso.

## 4. Aprovações e limites

1. Aprovar por escrito o fornecedor, contrato, mercado e modelo comercial antes de provisionar credenciais.
2. Autorizar separadamente uso de conector externo e operação comercial; a autorização para chamada de IA não autoriza reserva nem pagamento.
3. Testar primeiro em sandbox, com dados sintéticos e contas de teste identificadas.
4. Executar revisão de segurança/privacidade, conciliação e runbook de rollback antes de solicitar produção.
5. Obter aprovação explícita do usuário para qualquer chamada real, reserva, cancelamento ou movimentação financeira.
6. Registrar a decisão de produção e o responsável operacional. Sem aprovação, os módulos de domínio devem continuar fail-closed.

## 5. Situação atual observada

- Skyscanner: há adaptador e fluxo de prontidão em PRs #26–#32, mas o acesso comercial e a chave válida não foram verificados. Nenhuma busca real foi executada.
- Reservas: contratos neutros preparados na PR #48; nenhum fornecedor, booking API ou webhook foi conectado.
- Pagamentos: intenção/estados neutros preparados na PR #48; nenhum PSP, checkout ou webhook foi conectado.
- Nenhuma reserva, captura, estorno ou reembolso foi executado.
