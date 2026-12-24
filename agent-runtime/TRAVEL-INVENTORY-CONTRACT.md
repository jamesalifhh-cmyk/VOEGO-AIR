# Contrato de inventário de viagens

Este módulo define o formato interno para normalizar resultados de fornecedores de voos, hospedagem, experiências e aluguel de veículos. É uma fronteira de dados compartilhada pelos adaptadores.

- Origem obrigatória: tipo, identificador/nome do fornecedor e horário UTC de coleta.
- Fontes `supplier_api` exigem URL HTTPS de origem; importações manuais e fixtures são identificadas separadamente.
- Cada item possui ID único, título, preço e moeda ISO, disponibilidade e link HTTPS.
- Preço desconhecido permanece `null`; disponibilidade desconhecida permanece `unknown`.
- Até 30 itens por resposta. IDs duplicados, moedas incompatíveis, valores negativos, links inseguros e campos desconhecidos são rejeitados.
- Frescor padrão de 15 minutos, configurável até 24 horas. Dados antigos são marcados `stale`.
- Toda resposta exige revalidação antes do checkout. O contrato nunca cria reservas nem captura pagamentos.

## Adaptador Skyscanner — voos

`src/skyscanner-flights-adapter.mjs` implementa o fluxo oficial Flights Live Prices v3:

- `POST /search/create` inicia a pesquisa e `POST /search/poll/{sessionToken}` coleta resultados progressivos.
- Autenticação por `x-api-key`, exclusivamente no servidor, via variável `SKYSCANNER_API_KEY`.
- A ferramenta de autosuggest resolve nomes de cidades/aeroportos para entity IDs oficiais; a pesquisa aceita um IATA ou entity ID por ponta da rota. Datas, passageiros, crianças, classe, mercado, idioma e moeda são validados antes da chamada.
- Até oito consultas de polling da busca e até oito consultas de atualização individual de tarifa, com intervalo configurável e suporte a AbortSignal.
- Cada busca gera um `searchRef` opaco; o token original do fornecedor e a relação entre itinerários ficam em memória no servidor por até uma hora. A atualização aceita somente um ID de itinerário pertencente àquela sessão.
- A atualização usa `POST /itineraryrefresh/create/{sessionToken}` e `GET /itineraryrefresh/poll/{refreshSessionToken}`. O resultado informa preços e links retornados pelo fornecedor, sem prometer disponibilidade contínua ou checkout final.
- Respostas são convertidas ao contrato de inventário; links de reserva precisam ser HTTPS.
- Para voos, o contrato preserva cada trecho, aeroportos, horários locais, duração, escalas, companhias e segmentos/números de voo, com validação estrita e limites de tamanho. Os resultados são ordenados por menor preço, depois menos escalas e, por fim, menor duração total; métricas ausentes ficam por último. Os horários permanecem no horário local de cada aeroporto; não são convertidos para UTC nem têm duração recalculada.
- O adaptador não reserva, não cobra e não confirma disponibilidade final. Os indicadores `liveAvailabilityVerified` e `pricesVerified` continuam `false`.
- O token da sessão é opaco, permanece no servidor e não é escrito em logs; a referência de busca exposta ao agente não revela esse token. Erros externos não propagam o corpo de resposta nem a chave.
- Testes usam fetch simulado e não fazem chamadas externas.

### Configuração

Defina `SKYSCANNER_API_KEY` como secret no ambiente de execução apenas depois da aprovação comercial da Skyscanner. Nunca configure essa chave em GitHub Pages, HTML, JavaScript de navegador, artefatos públicos ou logs.

A API exige candidatura e aprovação da equipe de parcerias. A implementação está pronta para credencial autorizada, mas o acesso real não está presumido nem verificado.

Exemplo de uso server-side:

```js
import { createSkyscannerFlightsClient } from "./src/skyscanner-flights-adapter.mjs";

const skyscanner = createSkyscannerFlightsClient();
const results = await skyscanner.searchUntilComplete({
  originIata: "GRU",
  destinationIata: "LIS",
  outboundDate: "2027-03-10",
  inboundDate: "2027-03-20",
  adults: 1,
  market: "BR",
  locale: "pt-BR",
  currency: "BRL",
});
```

## Estado atual

O contrato está implementado e possui um adaptador Skyscanner de voos com autenticação server-side. Não há chave comercial configurada, pesquisa real, preço confirmado, reserva ou pagamento. Hospedagem, experiências e aluguel de veículos ainda não possuem adaptadores Skyscanner nesta entrega.

## Validação

```sh
cd agent-runtime
node --test src/travel-inventory-contract.test.mjs
npm test
npm run check
```


## Limites de rede e validação de deep links

Cada chamada HTTP do adaptador recebe timeout próprio de 30 segundos por padrão, configurável entre 1 e 120 segundos. O timeout é combinado ao AbortSignal do chamador, e sinais com tipo inválido são rejeitados antes da requisição. O limite é aplicado tanto à criação/polling da busca quanto a operações auxiliares que reutilizam o mesmo cliente.

Deep links retornados pelo fornecedor são analisados com a API URL. São aceitos somente HTTPS válido, sem usuário/senha embutidos e sem hostname local, domínio interno ou endereço IP literal. Itinerários sem deep link seguro não são expostos no snapshot. Essa validação é uma defesa de navegação; não substitui revalidação de preço/disponibilidade no fornecedor.
