# Contratos de atendimento, marketing e operações

**Estado:** artefatos de rascunho e planejamento; sem conectores de produção.

## Atendimento ao cliente

`createSupportReplyDraft` cria uma resposta de suporte com referência opaca de caso iniciada por letra (evitando referências numéricas que possam ser identificadores pessoais), categoria, prioridade, idioma, assunto e corpo. A allowlist rejeita campos pessoais extras e a validação bloqueia padrões comuns de e-mail, CPF/CNPJ, cartão, JWT, Google API keys, Slack/Stripe/GitHub tokens, AWS keys, PEM e atribuições longas a campos de segredo. Isso é uma defesa de minimização, não uma solução completa de DLP: nomes e outros dados indiretos ainda exigem revisão humana.

`evaluateSupportOperation` bloqueia envio de resposta, encerramento de caso, alteração de conta e emissão de reembolso. Nenhuma mensagem é enviada.

## Marketing

`createMarketingDraft` prepara conteúdo para os canais suportados, valida URL HTTPS e exige declaração explícita quando o material é afiliado. A redação não reescreve links nem parâmetros de rastreamento. Campos de texto e URLs também rejeitam padrões comuns de e-mail, CPF/CNPJ, cartão e credenciais conhecidas, inclusive atribuições longas de campos de segredo; essa filtragem auxiliar não é DLP completa, pode não detectar formatos desconhecidos e exige revisão humana. Todo conteúdo mantém `factualReviewRequired` e `requiresHumanReview`; publicação, agendamento, campanhas e anúncios permanecem bloqueados.

A camada não cria campanhas em provedores, não publica posts, não envia e-mail e não ativa monetização.

## Operações

`createOperationsChangePlan` exige risco, responsável, pré-condições, passos e plano de rollback. Um plano sem reversão não é aceito. `evaluateOperationsAction` bloqueia execução, deploy, migrations, rotação de segredo e alterações de permissões.

## Limites e integração posterior

Esses contratos não estão conectados ao runtime, a plataformas de atendimento/marketing, a filas, a notificações ou a infraestrutura. Antes de uma implementação operacional será necessário escolher fornecedores, provisionar credenciais server-side, aprovar escopos e permissões, definir retenção de dados e testar em ambientes próprios. As operações sensíveis continuarão sujeitas a aprovação humana.

Os testes de unidade foram adicionados para especificar invariantes, mas não foram executados nesta etapa. Não há integração ponta a ponta.
