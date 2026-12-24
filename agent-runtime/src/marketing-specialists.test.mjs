import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateMarketingMetrics,
  createCreativeTestPlan,
  createCreativeBriefBatch,
  createMarketingCampaignBlueprint,
  getMarketingSpecialistInstruction,
  listMarketingSpecialists,
  resolveMarketingSpecialist,
} from "./marketing-specialists.mjs";

test("registers the six Marketing specialists with distinct responsibilities", () => {
  const specialists = listMarketingSpecialists();
  assert.equal(specialists.length, 6);
  assert.equal(new Set(specialists.map((item) => item.id)).size, 6);
  assert.ok(specialists.every((item) => item.name && item.responsibilities.length >= 3));
});

test("routes paid media tasks to the traffic manager", () => {
  assert.equal(resolveMarketingSpecialist("Analisar campanhas Meta Ads e CPA").id, "traffic_manager");
});

test("routes competitive research to market intelligence", () => {
  assert.equal(resolveMarketingSpecialist("Pesquisar concorrentes na Biblioteca de Anúncios").id, "market_intelligence");
});

test("routes copy requests to the copywriter", () => {
  assert.equal(resolveMarketingSpecialist("Criar headline, gancho e CTA").id, "copywriter");
});

test("routes visual production to the creative producer", () => {
  assert.equal(resolveMarketingSpecialist("Criar vídeo 3D e narração").id, "creative_producer");
});

test("routes funnel and revenue analysis to performance analyst", () => {
  assert.equal(resolveMarketingSpecialist("Analisar conversões, reembolsos e margem").id, "performance_analyst");
});

test("routes scaling requests to optimizer", () => {
  assert.equal(resolveMarketingSpecialist("Planejar escala vertical e novos testes").id, "optimizer");
});

test("uses an explicit specialist and rejects unknown specialists", () => {
  assert.equal(resolveMarketingSpecialist("qualquer tarefa", "copywriter").confidence, "explicit");
  assert.throws(() => resolveMarketingSpecialist("teste", "unknown"), /Unknown Marketing specialist/);
});

test("uses a safe fallback for ambiguous Marketing tasks", () => {
  assert.equal(resolveMarketingSpecialist("Analisar uma atividade").confidence, "fallback");
});

test("specialist instructions prohibit copying, unapproved spend and unsupported promises", () => {
  const instruction = getMarketingSpecialistInstruction("traffic_manager");
  assert.match(instruction, /Não publique/);
  assert.match(instruction, /Não copie/);
  assert.match(instruction, /Não prometa/);
});

test("calculates media and funnel metrics with explicit formulas", () => {
  const result = calculateMarketingMetrics({
    spend: 100, impressions: 10000, clicks: 200, conversions: 5,
    grossRevenue: 600, upsellRevenue: 100, downsellRevenue: 0,
    refunds: 50, variableCosts: 200,
  });
  assert.equal(result.ctrPercent, 2);
  assert.equal(result.cpc, 0.5);
  assert.equal(result.cpm, 10);
  assert.equal(result.cpa, 20);
  assert.equal(result.roas, 7);
  assert.equal(result.netRevenue, 650);
  assert.equal(result.contributionAfterAds, 350);
});

test("returns null for metrics with zero denominators instead of inventing values", () => {
  const result = calculateMarketingMetrics({ spend: 0, impressions: 0, clicks: 0, conversions: 0 });
  assert.equal(result.ctrPercent, null);
  assert.equal(result.cpc, null);
  assert.equal(result.cpm, null);
  assert.equal(result.cpa, null);
  assert.equal(result.roas, null);
});

test("rejects invalid or unexpected metric values", () => {
  assert.throws(() => calculateMarketingMetrics({ spend: -1 }), /finite non-negative/);
  assert.throws(() => calculateMarketingMetrics({ clicks: "200" }), /finite non-negative/);
  assert.throws(() => calculateMarketingMetrics({ unknownMetric: 1 }), /Unsupported marketing metric field/);
});

test("flags refunds exceeding gross receipts for review", () => {
  assert.equal(calculateMarketingMetrics({ grossRevenue: 10, refunds: 20 }).dataQuality, "review_required");
});

test("creates a creative test plan without authorizing production or publication", () => {
  const plan = createCreativeTestPlan({ targetCount: 36 });
  assert.equal(plan.status, "draft_plan");
  assert.equal(plan.targetCount, 36);
  assert.equal(plan.productionAuthorized, false);
  assert.equal(plan.publicationAuthorized, false);
});

test("does not assume creative production resources are available", () => {
  const plan = createCreativeTestPlan({ availableResources: false });
  assert.equal(plan.status, "resource_check_required");
  assert.equal(plan.targetCount, 0);
});

test("rejects unreasonable creative plan sizes", () => {
  assert.throws(() => createCreativeTestPlan({ targetCount: 41 }), /between 1 and 40/);
});


test("builds an ordered campaign blueprint across all six specialists without authorizing execution", () => {
  const blueprint = createMarketingCampaignBlueprint({
    objective: "Gerar reservas qualificadas",
    offer: "Consultoria de viagem personalizada",
    targetAudience: "Pessoas planejando viagens internacionais",
    budgetCap: 500,
    currency: "BRL",
  });
  assert.equal(blueprint.status, "blueprint_only");
  assert.equal(blueprint.stages.length, 6);
  assert.deepEqual(blueprint.stages.map((stage) => stage.specialist), [
    "market_intelligence", "copywriter", "creative_producer",
    "traffic_manager", "performance_analyst", "optimizer",
  ]);
  assert.equal(blueprint.budgetCap, 500);
  assert.equal(blueprint.spendAuthorized, false);
  assert.equal(blueprint.executionAuthorized, false);
  assert.equal(blueprint.approvals.campaignActivation, true);
});

test("requires valid objective, offer, audience and currency-bound budget", () => {
  assert.throws(() => createMarketingCampaignBlueprint({ offer: "Oferta", targetAudience: "Público" }), /objective/);
  assert.throws(() => createMarketingCampaignBlueprint({ objective: "Objetivo", offer: "Oferta", targetAudience: "Público", budgetCap: 10 }), /ISO currency/);
  assert.throws(() => createMarketingCampaignBlueprint({
    objective: "Objetivo", offer: "Oferta", targetAudience: "Público", budgetCap: -1, currency: "BRL",
  }), /non-negative/);
  assert.throws(() => createMarketingCampaignBlueprint({
    objective: "Objetivo", offer: "Oferta", targetAudience: "Público", conversionEvent: "Bad Event",
  }), /safe lowercase identifier/);
});


test("generates 36 distinct VOEGO AIR creative briefs across six angles and six formats", () => {
  const batch = createCreativeBriefBatch({
    objective: "Gerar visitas qualificadas ao site",
    offer: "Planejamento e pesquisa de viagens",
    targetAudience: "Pessoas organizando viagens nacionais e internacionais",
  });
  assert.equal(batch.brand, "VOEGO AIR");
  assert.equal(batch.targetCount, 36);
  assert.equal(batch.briefs.length, 36);
  assert.equal(new Set(batch.briefs.map((brief) => brief.id)).size, 36);
  assert.equal(new Set(batch.briefs.map((brief) => brief.angleId)).size, 6);
  assert.equal(new Set(batch.briefs.map((brief) => brief.format)).size, 6);
  assert.equal(batch.productionAuthorized, false);
  assert.equal(batch.publicationAuthorized, false);
  assert.ok(batch.briefs.every((brief) => brief.assetCreated === false));
  assert.ok(batch.briefs.every((brief) => brief.proofRequirement));
});

test("creative brief batch enforces 30-40 range and required campaign context", () => {
  assert.throws(() => createCreativeBriefBatch({ objective: "Objetivo", offer: "Oferta", targetAudience: "Público", targetCount: 29 }), /between 30 and 40/);
  assert.throws(() => createCreativeBriefBatch({ objective: "Objetivo", offer: "Oferta", targetAudience: "Público", targetCount: 41 }), /between 30 and 40/);
  assert.throws(() => createCreativeBriefBatch({ objective: "Teste" }), /offer/);
  const maximumBatch = createCreativeBriefBatch({
    objective: "Objetivo", offer: "Oferta", targetAudience: "Público", targetCount: 40,
  });
  assert.equal(maximumBatch.briefs.length, 40);
  assert.equal(new Set(maximumBatch.briefs.map((brief) => brief.angleId + ":" + brief.format)).size, 40);
  assert.equal(maximumBatch.uniqueAngles, 7);
});


test("creative producer and copywriter instructions define complete reviewable deliverables", () => {
  const producer = getMarketingSpecialistInstruction("creative_producer");
  const copywriter = getMarketingSpecialistInstruction("copywriter");
  assert.match(producer, /30 a 40 briefings distintos/);
  assert.match(producer, /Briefing não é arquivo de imagem\/vídeo/);
  assert.match(copywriter, /variações originais/);
  assert.match(copywriter, /não invente depoimentos/);
});


test("optimizer instructions require explicit sample and efficiency thresholds", () => {
  const instruction = getMarketingSpecialistInstruction("optimizer");
  assert.match(instruction, /CPA-alvo e ROAS-alvo explicitamente configurados/);
  assert.match(instruction, /Nunca pause, ative ou altere orçamento automaticamente/);
});
