# Acesso e prontidão da integração Skyscanner

## Estado

A implementação técnica do adaptador Flights Live Prices v3 está preparada e validada com respostas simuladas. Isso não significa que a VOEGO AIR tenha acesso comercial à API. A aprovação da Skyscanner e uma credencial autorizada continuam sendo pré-requisitos externos.

O recurso `skyscanner_connector_status` é uma verificação local: informa se a aprovação do conector e a presença da variável de ambiente estão configuradas. Ele **não** faz uma chamada à Skyscanner e não comprova que a credencial foi aceita.

## Checklist de habilitação

1. Solicitar acesso ao programa de parceiros/API da Skyscanner e obter aprovação explícita para Flights Live Prices v3.
2. Confirmar os termos de uso, requisitos de atribuição/deep link e a finalidade de gerar reservas para os fornecedores.
3. Depois da aprovação, cadastrar `SKYSCANNER_API_KEY` como secret do ambiente de execução no GitHub. Nunca colocar a chave em código, HTML, Git, issues, logs, artefatos públicos ou conversas.
4. Manter `VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS` desativado por padrão e habilitá-lo apenas em uma execução operacional aprovada.
5. Conferir `skyscanner_connector_status`. O resultado `ready_for_operator_test` indica apenas presença da chave e do gate; ainda não é prova de acesso real.
6. Só então solicitar a execução controlada do workflow manual de validação real preparado na PR #32, disponível na branch principal apenas após integração da cadeia dependente. O operador deverá informar origem, destino e datas exatas e marcar duas aprovações independentes: `live_smoke_test=true` e `approve_external_connectors=true`; ambas começam desativadas.
7. O smoke test autorizado realiza uma única busca e uma atualização individual de tarifa (`skyscanner_refresh_prices`). Não cria reserva, não emite bilhete, não captura pagamento e não altera dados da VOEGO AIR.
8. Validar a tarifa selecionada antes de encaminhar o viajante ao deep link de reserva; informar que preço e disponibilidade podem mudar no site do fornecedor.
9. Monitorar respostas HTTP, limites de uso, precisão de preço e conversão de deep links sem registrar credenciais ou tokens de sessão. Não executar o workflow de validação real em branches de PR nem contornar as duas aprovações.

## Guardrails

- A chave é usada exclusivamente no servidor e enviada no header `x-api-key`.
- A chave nunca é enviada ao modelo, navegador ou site estático.
- Pesquisas Live Prices devem ocorrer por solicitação explícita do viajante, com origem, destino e datas definidos; não executar pesquisas automatizadas sem intenção do usuário.
- Horários retornados são locais a cada aeroporto. Não adicionar sufixo UTC, converter fuso sem dados confiáveis nem recalcular a duração fornecida.
- Refresh reduz o risco de exibir uma tarifa antiga, mas preço e disponibilidade podem mudar no site do fornecedor.
- O adaptador apenas pesquisa, normaliza, atualiza preços e encaminha ao fornecedor. Não cria, altera ou cancela reservas e não captura pagamentos.
- CI utiliza exclusivamente respostas simuladas. Nenhuma chamada real deve ser introduzida em testes automatizados.

## Referências oficiais

- [Skyscanner Flights Live Prices — Usage Guidelines](https://developers.skyscanner.net/docs/getting-started/usage-guidelines)
- [Skyscanner Flights Live Prices — Refresh Prices](https://developers.skyscanner.net/docs/flights-live-prices/refresh-prices)
- [Skyscanner Flights API — FAQ sobre horários locais e precisão de preços](https://developers.skyscanner.net/docs/faqs)
