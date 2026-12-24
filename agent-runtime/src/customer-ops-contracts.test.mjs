import test from "node:test";
import assert from "node:assert/strict";
import {
  createSupportReplyDraft,
  evaluateSupportOperation,
  createMarketingDraft,
  evaluateMarketingOperation,
  createOperationsChangePlan,
  evaluateOperationsAction,
} from "./customer-ops-contracts.mjs";

test("support replies are drafts and reject common sensitive identifiers", () => {
  const draft = createSupportReplyDraft({
    caseReference: "case-2026-0001",
    category: "reservation",
    priority: "normal",
    language: "pt-BR",
    subject: "Atualização sobre sua solicitação",
    body: "Olá! Estamos revisando sua solicitação e retornaremos com informações verificadas.",
    nextStep: "Aguardar a confirmação da equipe responsável.",
  });
  assert.equal(draft.status, "draft");
  assert.equal(draft.deliveryEnabled, false);
  assert.equal(evaluateSupportOperation(draft, "send_reply").allowed, false);
  assert.throws(() => createSupportReplyDraft({
    caseReference: "case-2026-0002",
    category: "billing",
    priority: "high",
    language: "pt-BR",
    subject: "Retorno",
    body: "Envie para cliente@example.com",
  }), /must not contain/);
  assert.throws(() => createSupportReplyDraft({
    caseReference: "12345678901",
    category: "general",
    priority: "normal",
    language: "pt-BR",
    subject: "Retorno",
    body: "Mensagem sem identificadores.",
  }), /opaque, non-personal/);
});

test("support draft rejects personal fields outside its allowlist", () => {
  assert.throws(() => createSupportReplyDraft({
    caseReference: "case-2026-0003",
    category: "general",
    priority: "low",
    language: "pt-BR",
    subject: "Resposta",
    body: "Resposta genérica.",
    customerEmail: "private@example.com",
  }), /unsupported field/);
});

test("marketing draft requires affiliate disclosure and never publishes", () => {
  const input = {
    campaignName: "Inspiração para viajar",
    channel: "website",
    objective: "Apresentar destinos publicados e conteúdo verificado.",
    content: "Descubra destinos e planeje sua próxima viagem com informações claras.",
    isAffiliate: true,
    affiliateDisclosure: "Alguns links podem gerar comissão para a VOEGO AIR.",
    destinationUrl: "https://voego-air.github.io/",
  };
  const draft = createMarketingDraft(input);
  assert.equal(draft.publicationEnabled, false);
  assert.equal(evaluateMarketingOperation(draft, "publish").allowed, false);
  assert.throws(() => createMarketingDraft({ ...input, affiliateDisclosure: "" }), /explicit disclosure/);
  assert.throws(() => createMarketingDraft({ ...input, destinationUrl: "javascript:alert(1)" }), /HTTPS/);
});

test("marketing and operations drafts reject common personal and payment patterns", () => {
  const marketing = {
    campaignName: "Campanha",
    channel: "website",
    objective: "Apresentar conteúdo público.",
    content: "Conheça nossos destinos.",
    isAffiliate: false,
  };
  assert.throws(
    () => createMarketingDraft({ ...marketing, content: "Contato cliente@example.com" }),
    /must not contain common/,
  );
  assert.throws(
    () => createOperationsChangePlan({
      title: "Plano operacional",
      objective: "Executar mudança segura.",
      riskLevel: "low",
      ownerRole: "operations",
      preconditions: ["Backup"],
      steps: ["Contatar admin@example.com"],
      rollbackSteps: ["Restaurar"],
    }),
    /must not contain common/,
  );
});

test("operations plans require prerequisites, implementation and rollback steps", () => {
  const plan = createOperationsChangePlan({
    title: "Atualizar configuração de serviço",
    objective: "Planejar alteração reversível em ambiente controlado.",
    riskLevel: "medium",
    ownerRole: "operations",
    preconditions: ["Backup verificado", "Janela aprovada"],
    steps: ["Aplicar configuração em homologação", "Observar métricas"],
    rollbackSteps: ["Restaurar configuração anterior", "Confirmar recuperação"],
  });
  assert.equal(plan.executionEnabled, false);
  assert.equal(evaluateOperationsAction(plan, "execute").allowed, false);
});

test("operations plans reject empty rollback procedures and unsafe fields", () => {
  assert.throws(() => createOperationsChangePlan({
    title: "Alteração",
    objective: "Objetivo",
    riskLevel: "high",
    ownerRole: "database",
    preconditions: ["Backup"],
    steps: ["Alterar schema"],
    rollbackSteps: [],
  }), /rollbackSteps/);
  assert.throws(() => createOperationsChangePlan({
    title: "Alteração",
    objective: "Objetivo",
    riskLevel: "high",
    ownerRole: "database",
    preconditions: ["Backup"],
    steps: ["Alterar schema"],
    rollbackSteps: ["Restaurar"],
    sql: "DROP TABLE users",
  }), /unsupported field/);
});


test("marketing and operations drafts reject common provider credentials and private keys", () => {
  const marketing = {
    campaignName: "Campanha",
    channel: "website",
    objective: "Informar conteúdo público.",
    isAffiliate: false,
  };
  const slackToken = ["xoxb", "1234567890", "abcdefghijklmnop"].join("-");
  const stripeKey = ["sk", "live", "1234567890abcdefghijklmnop"].join("_");
  const googleKey = ["AIza", "0123456789abcdefghijklmnopqrstuv"].join("");
  const privateKey = "-----BEGIN PRIVATE KEY-----\nredacted-test-material\n-----END PRIVATE KEY-----";
  for (const secret of [slackToken, stripeKey, googleKey, privateKey]) {
    assert.throws(
      () => createMarketingDraft({ ...marketing, content: "Referência " + secret }),
      /must not contain common/,
    );
  }
  assert.throws(
    () => createOperationsChangePlan({
      title: "Plano operacional",
      objective: "Executar alteração segura.",
      riskLevel: "low",
      ownerRole: "operations",
      preconditions: ["Backup"],
      steps: ["Usar token " + slackToken],
      rollbackSteps: ["Restaurar"],
    }),
    /must not contain common/,
  );
});


test("operations drafts reject long generic secret assignments", () => {
  const secretValue = ["db", "secret", "value1234567890"].join("_");
  assert.throws(
    () => createMarketingDraft({
      campaignName: "Campaign",
      channel: "website",
      objective: "Public information.",
      content: "service_role_key=" + secretValue,
      isAffiliate: false,
    }),
    /must not contain common/,
  );
});
