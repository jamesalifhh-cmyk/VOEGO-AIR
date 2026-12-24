# Contrato de inventário de viagens

Este módulo define o formato interno para normalizar resultados futuros de fornecedores de voos, hospedagem, experiências e aluguel de veículos. É uma fronteira de dados, não um conector.

- Origem obrigatória: tipo, identificador/nome do fornecedor e horário UTC de coleta.
- Fontes `supplier_api` exigem URL HTTPS de origem; importações manuais e fixtures são identificadas separadamente.
- Cada item possui ID único, título, preço e moeda ISO, disponibilidade e link HTTPS.
- Preço desconhecido permanece `null`; disponibilidade desconhecida permanece `unknown`.
- Até 30 itens por resposta. IDs duplicados, moedas incompatíveis, valores negativos, links inseguros e campos desconhecidos são rejeitados.
- Frescor padrão de 15 minutos, configurável até 24 horas. Dados antigos são marcados `stale`.
- Toda resposta exige revalidação antes do checkout. O contrato nunca cria reservas nem captura pagamentos.

## Estado atual

Nenhum fornecedor está conectado. Não há credenciais, chamadas HTTP, consulta de inventário ou confirmação real de preço/disponibilidade. O próximo adaptador deve ser implementado apenas após selecionar fornecedor autorizado e validar documentação, autenticação, limites e política de dados. Todos os adaptadores futuros deverão produzir este contrato e ter testes com respostas simuladas.

## Validação

```sh
cd agent-runtime
node --test src/travel-inventory-contract.test.mjs
npm test
npm run check
```
