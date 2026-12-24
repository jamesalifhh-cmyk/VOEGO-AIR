# VOEGO AIR Agent — checklist de prontidão operacional

Este documento define as verificações necessárias antes de habilitar conectores reais ou ampliar a autonomia do Agent. É um plano de controle, não uma autorização para ativar integrações.

## 1. Estado atual e regra de ativação

- O runtime e os conectores devem ser integrados pela cadeia de PRs em ordem, revisados e testados antes de qualquer uso operacional.
- O workflow operacional `.github/workflows/agent-task.yml` é manual. Não existe agendamento automático para executar tarefas do Agent.
- A aprovação de chamada paga ao modelo e a aprovação de conectores externos são controles independentes. Os dois começam desativados.
- Os adaptadores de anúncios e pesquisa são somente leitura. Não existe neste catálogo uma integração para criar, editar, ativar, pausar ou alterar orçamento de campanhas.
- O adaptador de escrita no GitHub é uma capacidade preparada e protegida, mas não está habilitado no workflow comum do Agent.
- Testes automatizados usam mocks. Nenhuma credencial real ou chamada externa é considerada validada por um teste mockado.
- Nenhuma credencial deve ser enviada em conversa, issue, pull request, arquivo do repositório, saída de terminal compartilhada ou artefato.

**Regra:** não habilitar um conector até que o responsável confirme a finalidade, a conta, o escopo de leitura, as permissões, o limite de uso, o tratamento de dados, a observabilidade e o procedimento de desativação.

## 2. Controles comuns obrigatórios

### Código e cadeia de integração

- [ ] Revisar a cadeia de PRs base e confirmar que cada PR está aberta, não mesclada indevidamente, sem conflitos e com CI aprovado.
- [ ] Integrar PRs na ordem de dependência. Não mesclar uma PR empilhada antes de sua base.
- [ ] Confirmar que a branch principal contém apenas a versão revisada e aprovada.
- [ ] Manter GitHub como fonte de verdade do código e das automações compatíveis.
- [ ] Usar GitHub Pages como destino principal do site e GitHub Actions para automações compatíveis.
- [ ] Não introduzir Vercel como dependência de desenvolvimento; considerar alternativa somente se todas as opções GitHub-first falharem.
- [ ] Verificar permissões mínimas de workflow, revisão obrigatória e proteção de branch antes de liberar alterações.
- [ ] Confirmar que os workflows de validação não recebem segredos e não executam chamadas pagas.

### Segredos e identidades

- [ ] Criar credenciais dedicadas por integração e ambiente; não reutilizar credenciais pessoais de uso geral.
- [ ] Guardar segredos somente no GitHub Actions Secrets ou no gerenciador de segredos do serviço que hospeda o adaptador.
- [ ] Nunca guardar tokens em Git, variáveis públicas, frontend, HTML, issues, logs ou artefatos.
- [ ] Aplicar menor privilégio e allowlist explícita de contas, tabelas, colunas, países e operações.
- [ ] Definir responsável, data de expiração/rotação e procedimento de revogação para cada credencial.
- [ ] Confirmar que a aprovação de conectores externos é independente da aprovação de chamada paga ao modelo.
- [ ] Executar primeiro em ambiente de teste ou conta de teste, quando o fornecedor oferecer esse recurso.
- [ ] Registrar a aprovação humana fora do payload da tarefa e antes de qualquer chamada real.

### Limites, dados e auditoria

- [ ] Definir orçamento de chamadas, limite de requisições, timeout, tamanho máximo de resposta e janela de dados.
- [ ] Verificar que cancelamento e timeout são propagados até o adaptador.
- [ ] Confirmar que resultados incompletos, paginação pendente e campos ausentes continuam explicitamente identificados.
- [ ] Não transformar valores ausentes em zero, não misturar contas/moedas/períodos incompatíveis e não inferir disponibilidade.
- [ ] Confirmar que logs e auditoria guardam apenas metadados permitidos; nunca a tarefa original, resposta do modelo, payload de ferramenta ou credenciais.
- [ ] Definir retenção dos artefatos e registros conforme a política aplicável.
- [ ] Testar falhas de autenticação, rate limit, timeout, resposta inválida e indisponibilidade.
- [ ] Documentar como desativar cada conector sem alterar o restante do runtime.

## 3. Checklist por conector

### OpenStreetMap — geocodificação e rotas

- [ ] Definir endpoint Nominatim compatível e endpoint de roteamento OSRM compatível.
- [ ] Usar HTTPS e um User-Agent descritivo com nome/versão da aplicação e contato monitorado.
- [ ] Revisar as políticas de uso do provedor de geocodificação, incluindo identificação, taxa e cache.
- [ ] Configurar limite de requisições e cache compatíveis com as regras do serviço.
- [ ] Não depender do endpoint público de demonstração do OSRM como infraestrutura com SLA de produção.
- [ ] Se a capacidade pública não atender ao uso previsto, contratar ou hospedar serviço de roteamento adequado.
- [ ] Validar resultados e rotas em cenários de teste; não tratar distância/tempo estimados como garantia.
- [ ] Confirmar a configuração completa de `VOEGO_OSM_NOMINATIM_URL`, `VOEGO_OSM_ROUTING_URL` e `VOEGO_OSM_USER_AGENT` no ambiente protegido.

### OpenSEO — ponte externa dedicada

- [ ] Definir quem hospeda e mantém a ponte HTTPS independente.
- [ ] Provisionar credencial própria do serviço OpenSEO para essa ponte.
- [ ] Configurar `VOEGO_OPENSEO_BRIDGE_URL` e `VOEGO_OPENSEO_BRIDGE_TOKEN` somente no ambiente de servidor.
- [ ] Confirmar que a ponte aceita somente as operações documentadas de visão geral do site e pesquisa de palavras-chave.
- [ ] Validar novamente os argumentos na ponte; não encaminhar nomes arbitrários de ferramentas, URLs, SQL ou cabeçalhos enviados pelo usuário.
- [ ] Aplicar autenticação, quotas, timeouts, limites de resposta e logs sem conteúdo sensível na ponte.
- [ ] Testar a ponte com dados não sensíveis e credencial de teste.
- [ ] Não presumir que a conexão MCP do OpenSEO dentro do ChatGPT transfere credenciais para o runtime do Agent. São conexões separadas e exigem configuração própria.

### Supabase — leitura restrita

- [ ] Criar usuário Auth dedicado de menor privilégio para o Agent.
- [ ] Habilitar RLS e conceder somente SELECT nas tabelas necessárias.
- [ ] Configurar allowlist exata de tabelas e colunas em `VOEGO_SUPABASE_TABLES_JSON`.
- [ ] Usar publishable/anon key, nunca service-role ou secret key.
- [ ] Configurar `VOEGO_SUPABASE_URL`, `VOEGO_SUPABASE_PUBLISHABLE_KEY`, `VOEGO_SUPABASE_READONLY_JWT`, `VOEGO_SUPABASE_READONLY_USER_ID` e a allowlist de tabelas.
- [ ] Confirmar identidade, expiração e permissões do JWT dedicado.
- [ ] Planejar rotação do JWT: renovação automática ainda não está implementada.
- [ ] Testar leitura limitada e negar tabela/coluna fora da allowlist.
- [ ] Confirmar que nenhuma operação SQL arbitrária, RPC, escrita ou alteração de schema está exposta.

### Meta Ads Insights — relatórios de leitura

- [ ] Confirmar elegibilidade do aplicativo Meta e permissão mínima `ads_read`.
- [ ] Criar token dedicado e allowlist explícita de contas de anúncio.
- [ ] Configurar `VOEGO_META_ACCESS_TOKEN`, `VOEGO_META_GRAPH_API_VERSION` e `VOEGO_META_AD_ACCOUNT_IDS_JSON`.
- [ ] Verificar a versão Graph API suportada antes da ativação.
- [ ] Validar moeda, fuso horário, período, janela de atribuição e paginação da conta real.
- [ ] Confirmar que resultados com páginas pendentes são tratados como parciais.
- [ ] Não inferir lucro a partir de ROAS atribuído pela plataforma.
- [ ] Manter criação, edição, ativação, pausa e alteração de orçamento fora do adaptador de leitura.

### Meta Ad Library — pesquisa pública de anúncios

- [ ] Confirmar elegibilidade do aplicativo/token para Ads Archive antes de qualquer consulta real.
- [ ] Usar token separado do token de Insights.
- [ ] Configurar `VOEGO_META_AD_LIBRARY_ACCESS_TOKEN`, `VOEGO_META_GRAPH_API_VERSION` e `VOEGO_META_AD_LIBRARY_COUNTRIES_JSON`.
- [ ] Definir países permitidos e termos de pesquisa compatíveis com idioma e escopo.
- [ ] Validar limites de resposta e paginação.
- [ ] Não tratar presença, duração ou texto de um anúncio arquivado como prova de gasto, conversão, receita ou rentabilidade.
- [ ] Manter a operação somente leitura.

### Google Ads — relatórios de leitura

- [ ] Confirmar que o Google Cloud project correto tem Google Ads API habilitada e nível de acesso aprovado para o uso pretendido.
- [ ] Confirmar que a identidade OAuth está autorizada nas contas de cliente permitidas.
- [ ] Configurar OAuth client ID, client secret, refresh token e allowlist de customer IDs no ambiente de segredos.
- [ ] Configurar `VOEGO_GOOGLE_ADS_CLIENT_ID`, `VOEGO_GOOGLE_ADS_CLIENT_SECRET`, `VOEGO_GOOGLE_ADS_REFRESH_TOKEN`, `VOEGO_GOOGLE_ADS_API_VERSION`, `VOEGO_GOOGLE_ADS_CUSTOMER_IDS_JSON` e, quando aplicável, `VOEGO_GOOGLE_ADS_LOGIN_CUSTOMER_ID`.
- [ ] Confirmar o escopo OAuth `https://www.googleapis.com/auth/adwords`.
- [ ] Verificar moeda, fuso horário, janelas de relatório, paginação e integridade dos valores.
- [ ] Confirmar que a consulta é reporting-only e que nenhum endpoint de mutação está presente.
- [ ] Não habilitar gestão de campanhas ou orçamento por meio deste adaptador.

## 4. Aprovações independentes no GitHub Actions

Antes de um operador disparar o workflow manual:

- [ ] Confirmar que a execução é realmente necessária e que o escopo da tarefa está claro.
- [ ] Se a tarefa exige o modelo pago, aprovar explicitamente a chamada paga; sem essa aprovação, nenhuma tarefa é enviada ao provedor principal.
- [ ] Se a revisão cruzada for habilitada, aprovar conscientemente o envio do contexto do usuário e da resposta candidata ao provedor secundário, ciente de que a redação automática cobre apenas padrões comuns de credenciais, e-mail, CPF/CNPJ e cartão; não é DLP completa.
- [ ] Se a tarefa exige conectores externos, aprovar separadamente o uso desses conectores.
- [ ] Não marcar aprovação de conectores apenas porque a chamada ao modelo foi aprovada.
- [ ] Verificar que somente os segredos estritamente necessários serão injetados na etapa de execução.
- [ ] Conferir conta/allowlist e ambiente antes da execução.
- [ ] Após a execução, revisar status, departamento, especialista, uso, duração e avisos de paginação sem expor dados privados.
- [ ] Se houver falha ou resultado parcial, interromper e revisar antes de repetir; não repetir automaticamente chamadas pagas.

## 5. Critérios de aceite para primeira ativação

A primeira integração real só pode ser considerada pronta quando todos os itens aplicáveis estiverem comprovados:

1. PRs-base integradas na ordem e validação CI verde na revisão final.
2. Responsável operacional e finalidade de negócio documentados.
3. Credencial dedicada, escopo mínimo, allowlist e rotação definidos.
4. Aprovação de chamada paga e aprovação de conectores verificadas separadamente.
5. Teste de ambiente controlado concluído sem exposição de segredos.
6. Logs, limites, cancelamento, timeout e comportamento de paginação verificados.
7. Procedimento de revogação e desativação testado.
8. Resultado revisado por pessoa autorizada antes de qualquer decisão operacional.

## 6. Desativação e resposta a incidentes

Se houver uso inesperado, vazamento, excesso de chamadas ou comportamento fora do escopo:

1. Desabilitar a aprovação de conectores no workflow.
2. Revogar ou rotacionar a credencial afetada no provedor.
3. Remover o segredo do ambiente de execução; não tentar “corrigir” credencial vazada apenas apagando o log.
4. Preservar os metadados de auditoria permitidos e registrar o incidente sem copiar payloads ou segredos.
5. Verificar o alcance e as contas afetadas no painel oficial do provedor.
6. Corrigir a causa, adicionar teste de regressão e exigir nova revisão humana antes de reativar.

## 7. Estado de prontidão

Este checklist foi criado para orientar a ativação futura. A existência dos adaptadores e o sucesso dos testes automatizados não significam que contas reais, permissões, credenciais, quotas ou serviços externos estejam conectados e aprovados. A primeira ativação real continua pendente de validação operacional e autorização humana explícita.


## Travel search and booking boundary

- [x] Local outbound search preparation is validated and department-scoped.
- [x] Search handoff makes no provider API request and does not claim current availability or prices.
- [ ] Select contracted flight, lodging, car and experience providers; verify commercial terms and API permissions.
- [ ] Implement separate read-only inventory adapters with freshness timestamps, source attribution, rate limits, cancellation and timeout behavior.
- [ ] Add supplier-specific booking adapters only after idempotency, price revalidation, traveler consent, approval, cancellation/refund handling and audit requirements are reviewed.
- [ ] Keep payment processing in a separate PCI-compliant provider flow; never collect raw card data in the Agent or GitHub Actions.
- [ ] Complete privacy impact review, data minimization, retention/deletion and customer-support escalation before storing traveler details.


## Revisão cruzada entre modelos — fronteira de privacidade

A revisão cruzada é desligada por padrão e possui duas autorizações independentes no workflow: chamada paga normal e opt-in específico para encaminhamento ao segundo provedor. Antes do envio, o runtime mascara padrões comuns de credenciais Bearer, chaves de API conhecidas, tokens GitHub, access keys AWS, e-mail, CPF, CNPJ e números de cartão no texto do usuário e na resposta candidata. A sanitização não identifica com segurança todos os dados pessoais ou confidenciais; não substitui DLP, avaliação de impacto ou revisão humana. O revisor não recebe ferramentas nem resultados de ferramentas. Não habilitar revisão cruzada em tarefas com conteúdo confidencial, sigilo profissional ou dados sensíveis sem a autorização e avaliação cabíveis.
