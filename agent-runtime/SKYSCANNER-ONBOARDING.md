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
6. Só então realizar um teste real de pesquisa com rota, datas exatas e intenção explícita do usuário, respeitando a aprovação e os limites do parceiro. O workflow manual `Skyscanner live smoke test` só executa a partir de `main`, exige duas confirmações independentes (`live_smoke_test` e `approve_external_connectors`) e executa uma busca e uma atualização de tarifa; sem qualquer gate ou fora de `main`, nenhuma requisição é feita.
7. Validar a tarifa selecionada com `skyscanner_refresh_prices` antes de encaminhar o viajante ao deep link de reserva.
8. Monitorar respostas HTTP, limites de uso, precisão de preço e conversão de deep links sem registrar credenciais ou tokens de sessão.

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


## Timeouts e cadeia de suprimentos

Cada requisição HTTP do adaptador tem timeout configurável (padrão de 30 segundos, limitado entre 1 e 120 segundos) e combina o timeout com o sinal de cancelamento do chamador. O workflow live limita o job a dez minutos e só injeta o segredo no passo aprovado. As Actions externas ficam fixadas em SHA imutável e o checkout desativa persistência de credenciais. A validação estática do Agent verifica essas condições e a ausência de exposição da chave em escopo de job.

Os novos casos de timeout foram adicionados às especificações de teste; a suíte não foi executada nesta atualização. Nenhuma chamada real à Skyscanner foi feita.
