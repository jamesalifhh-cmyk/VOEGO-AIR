# Contratos de reservas e pagamentos — base neutra de fornecedor

**Branch:** `feat/reservation-payment-contracts`  
**Dependência:** PR #39 / `agent/continuous-code-workflow-final`  
**Estado:** biblioteca de domínio e contratos, sem integração operacional.

## Decisão arquitetural

O projeto ainda não aprovou um fornecedor de reservas nem um provedor de pagamentos. Por isso, esta etapa implementa contratos neutros e máquinas de estado locais, mas não tenta chamar APIs, criar reservas, cobrar, estornar ou processar dados de cartão.

- O fluxo de viagens pode preparar uma solicitação de reserva com critérios mínimos e chave de idempotência.
- Toda operação de fornecedor é explicitamente retornada como bloqueada até existir adaptador aprovado, configuração server-side e aprovações humanas independentes.
- Eventos de fornecedor só podem ser aplicados após verificação de assinatura no servidor. O contrato não verifica assinaturas nem processa webhooks. O parâmetro `providerEventVerified` é apenas uma pré-condição declarativa para ser fornecida por um adaptador server-side confiável após validação criptográfica real; nunca deve ser controlado pelo navegador, pelo usuário ou por dados do evento.
- Versão esperada em cada transição evita aplicar eventos sobre um estado desatualizado.
- Eventos repetidos são reconhecidos pelo ID dentro da janela local limitada de 64 IDs; a produção ainda precisará de deduplicação durável e constraint única no banco.
- Allowlist estrita rejeita campos dedicados a nome, e-mail, telefone, documento, endereço, cartão, CVV e token do PSP. Além disso, chaves de idempotência, IDs de eventos, referências, localizadores, códigos de fornecedor e descrição da intenção verificam padrões comuns de e-mail, CPF/CNPJ e cartão de 13–19 dígitos. Essa verificação é uma defesa auxiliar, não DLP completa: não detecta todo nome, telefone, dado indireto ou formato de documento; revisão de privacidade continuará obrigatória.

## Fase 8 — reservas

`src/reservation-contract.mjs` define tipos de produto, solicitação mínima, estados, transições permitidas, eventos verificados e um avaliador que bloqueia todas as operações externas enquanto não houver adaptador. A confirmação exige uma referência do fornecedor verificada. Alterações e cancelamentos retornam ao estado confirmado se o fornecedor reportar falha.

Estados:
`draft → quote_pending → quoted → confirmation_pending → confirmed`.

A partir de `confirmed`, o contrato também permite `change_pending` e `cancellation_pending`, com retorno seguro para `confirmed` em caso de falha ou encerramento em `cancelled` quando o cancelamento for confirmado.

**Não implementado nesta etapa:** inventário real, hold de assento/quarto/veículo, emissão, cancelamento no fornecedor, reconciliação, gestão de viajantes, política de alteração, reembolso ou persistência transacional.

## Fase 9 — pagamentos

`src/payment-contract.mjs` prepara uma intenção de pagamento vinculada a uma reserva, com valor em unidade monetária mínima inteira e moeda em formato de três letras. A moeda é validada sintaticamente; não há conversão cambial nem catálogo de moedas configurado.

- O contrato aceita apenas metadados mínimos da intenção.
- Campos adicionais de cartão, CVV, credenciais, tokens do PSP e dados do titular são rejeitados por allowlist estrita. IDs de reserva, chaves de idempotência, IDs de eventos, referências do fornecedor e descrição também passam por detecção auxiliar de e-mail, CPF/CNPJ e números de cartão comuns; a validação não substitui DLP ou revisão humana.
- Operações de checkout, autorização, captura, void e refund permanecem bloqueadas.
- Eventos de sessão, autorização, captura, falha, cancelamento e reembolso exigem verificação de assinatura externa no servidor e controle otimista de versão.
- Captura total é exigida nesta versão do contrato; reembolsos parciais usam total acumulado, e o total não pode exceder o valor capturado.

**Não implementado nesta etapa:** PSP, checkout hospedado, tokenização, webhooks, assinatura, antifraude, ledger, conciliação, disputa, chargeback e reembolso real.

## Controles necessários antes de produção

1. Aprovar fornecedor de reservas e provedor de pagamento, revisar termos, cobertura, tarifas, SLA e requisitos regulatórios.
2. Definir sandbox e credenciais server-side; nunca inserir segredos no site estático ou em branches públicas.
3. Persistir idempotência e provider event IDs com constraints únicas no banco; transições precisam ser transacionais.
4. Implementar autenticação de webhooks, rotação de segredo, replay protection, reconciliação e trilha de auditoria.
5. Exigir dupla aprovação apropriada para ações que movimentem dinheiro e aprovação operacional para reservas/cancelamentos.
6. Executar a etapa posterior de integração e homologação em sandbox antes de qualquer produção.

## Limite de execução

A biblioteca não está conectada ao `runner.mjs`, ao catálogo de ferramentas, ao Supabase ou a qualquer fornecedor. Essa integração fica deliberadamente para a fase 11, fora do escopo solicitado nesta etapa. Os testes de unidade foram adicionados como especificação executável, mas a suíte final e os testes de integração não foram executados aqui.


## Proposta de persistência durável (24/12/2026)

O arquivo `supabase/COMMERCE-LEDGER-PROPOSAL.sql` é um DDL aditivo proposto e **não aplicado**. Ele define três tabelas isoladas:

- `commerce_reservations`: estado de reservas, versão otimista, chave idempotente única e hash SHA-256 dos parâmetros originais.
- `commerce_payment_intents`: intenção vinculada à reserva, valores em unidade mínima inteira, moeda, totais capturados/reembolsados, estado e chave idempotente única.
- `commerce_provider_events`: ledger append-only com unicidade por fornecedor/ID de evento, referência à reserva ou intenção, versão esperada e hash do payload; não armazena payload bruto.

As três tabelas ativam RLS e não possuem policies públicas. Grants são removidos de `PUBLIC`, `anon` e `authenticated`; apenas o backend com `service_role` recebe acesso, e a tabela de eventos não recebe UPDATE/DELETE. A proposta também inclui constraints para versões, transições de estado permitidas, valores monetários, hash, chaves, IDs de evento e padrões comuns de dados sensíveis.

### Algoritmo transacional requerido ao futuro adaptador

1. Calcular hash canônico SHA-256 do pedido já normalizado.
2. Iniciar uma transação; inserir a reserva/intenção com a chave idempotente e o hash.
3. Em conflito de chave, carregar o registro existente. Se o hash for diferente, retornar conflito de idempotência; nunca tratar como repetição válida.
4. Para evento de fornecedor, validar assinatura fora do banco; inserir o ID e hash no ledger com `ON CONFLICT DO NOTHING`.
5. Se o evento já existir, comparar o hash armazenado: hash igual é repetição idempotente; hash diferente para o mesmo fornecedor/ID é anomalia de integridade e deve ser rejeitada e auditada. Nunca reaplicar automaticamente a transição.
6. Bloquear a linha da entidade com `SELECT ... FOR UPDATE`, comparar a versão esperada, validar a transição e atualizar estado/versão na mesma transação que grava o evento.
7. Se qualquer etapa falhar, reverter a transação inteira.

A camada SQL não substitui a assinatura de webhook, o adaptador server-side ou a política de dupla aprovação. A implementação do cliente transacional, a restauração em ambiente descartável e a comparação do catálogo permanecem para a integração/homologação posterior. O DDL não foi executado em nenhum projeto Supabase.


### Especificação estática do DDL

`src/commerce-schema-proposal.test.mjs` foi adicionado à suíte como especificação executável dos invariantes do arquivo SQL: três tabelas previstas, unicidade/hash de idempotência, ledger por ID/hash, RLS, ausência de policies públicas, grants mínimos e constraints de dados sensíveis. O `package.json` também inclui a verificação de sintaxe desse arquivo. Nem a suíte nem o DDL foram executados nesta atualização, conforme a reserva dos testes finais e da integração.
