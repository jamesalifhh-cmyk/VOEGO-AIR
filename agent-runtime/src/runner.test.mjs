import test from "node:test";
import assert from "node:assert/strict";
import { runTask, runWorkflow, runAutonomousWorkflow, runCli, main } from "./runner.mjs";

test("routes a task without making a paid model call by default", async () => {
  let called = false;
  const result = await runTask({
    task: "Corrigir um bug no site",
    client: { createMessage: async () => { called = true; return { text: "unexpected" }; } },
  });
  assert.equal(called, false);
  assert.equal(result.status, "approval_required");
  assert.equal(result.department, "engineering");
  assert.match(result.message, /Nenhum dado foi enviado à Anthropic/);
});

test("calls an injected provider only when explicitly enabled", async () => {
  let request;
  const result = await runTask({
    task: "Analisar custos e receitas",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Plano financeiro.", model: "test-model", usage: { input_tokens: 10, output_tokens: 5 } };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.department, "finance");
  assert.equal(result.result, "Plano financeiro.");
  assert.match(request.system, /não possui autorização para executar ações externas/);
  assert.match(request.system, /Organize custos, receitas, projeções e indicadores/);
});

test("rejects empty tasks", async () => {
  await assert.rejects(runTask({ task: " " }), /A non-empty task is required/);
});

test("rejects oversized task descriptions before provider invocation", async () => {
  let called = false;
  await assert.rejects(
    runTask({ task: "x".repeat(5001), allowPaidCall: true, client: { createMessage: async () => { called = true; } } }),
    /limited to 5000 characters/,
  );
  assert.equal(called, false);
});

test("rejects an unknown department before provider invocation", async () => {
  let called = false;
  await assert.rejects(
    runTask({ task: "Teste", requestedDepartment: "sales", allowPaidCall: true, client: { createMessage: async () => { called = true; } } }),
    /not one of the eight official departments/,
  );
  assert.equal(called, false);
});

test("does not allow a programmatic paid call with only the CLI approval flag", async () => {
  let called = false;
  const result = await runTask({
    task: "Analisar custos",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "false" },
    client: { createMessage: async () => { called = true; return { text: "unsafe" }; } },
  });
  assert.equal(called, false);
  assert.equal(result.status, "approval_required");
});

test("does not allow a programmatic paid call with only the environment opt-in", async () => {
  let called = false;
  const result = await runTask({
    task: "Analisar custos",
    allowPaidCall: false,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async () => { called = true; return { text: "unsafe" }; } },
  });
  assert.equal(called, false);
  assert.equal(result.status, "approval_required");
});

import { formatCliOutput } from "./runner.mjs";

test("redacts model response content from GitHub Actions logs", () => {
  const output = JSON.parse(formatCliOutput({
    status: "completed",
    department: "engineering",
    result: "conteúdo potencialmente confidencial",
    model: "test-model",
  }, { githubActions: true }));
  assert.equal(output.resultRedacted, true);
  assert.equal("result" in output, false);
  assert.match(output.message, /omitido/);
});

test("keeps model response available in local CLI output", () => {
  const output = JSON.parse(formatCliOutput({
    status: "completed",
    department: "engineering",
    result: "resultado local",
  }, { githubActions: false }));
  assert.equal(output.result, "resultado local");
});


test("redacts autonomous workflow plan and per-department outputs from GitHub Actions logs", () => {
  const output = JSON.parse(formatCliOutput({
    status: "completed",
    modelCalls: 3,
    plan: [{ department: "research", task: "private task text" }],
    steps: [{ index: 1, department: "research", status: "completed", result: "private model answer", message: "private message" }],
    result: "private final answer",
  }, { githubActions: true }));
  const serialized = JSON.stringify(output);
  assert.doesNotMatch(serialized, /private task text|private model answer|private message|private final answer/);
  assert.deepEqual(output.plannedDepartments, ["research"]);
  assert.deepEqual(output.steps, [{ index: 1, department: "research", status: "completed" }]);
  assert.equal(output.resultRedacted, true);
});

test("uses the bounded tool loop only when a registry is explicitly injected", async () => {
  let request;
  const result = await runTask({
    task: "Leia o repositório e analise a configuração",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Análise pronta.", content: [{ type: "text", text: "Análise pronta." }], model: "mock", usage: null, stopReason: "end_turn" };
    } },
    toolRegistry: {
      listTools: () => [{ name: "github_get_repository", description: "Read repository", input_schema: { type: "object", properties: {}, additionalProperties: false } }],
      execute: async () => ({ data: {} }),
    },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.result, "Análise pronta.");
  assert.equal(result.steps, 1);
  assert.equal(result.toolCalls, 0);
  assert.equal(request.tools[0].name, "github_get_repository");
});

test("does not activate tool execution unless a registry is supplied", async () => {
  const result = await runTask({
    task: "Analisar o repositório",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async () => ({ text: "Somente análise.", model: "mock", usage: null }) },
  });
  assert.equal(result.result, "Somente análise.");
  assert.equal(result.steps, undefined);
});

test("automatically exposes read-only GitHub tools and the Engineering proposal reviewer", async () => {
  let request;
  const result = await runTask({
    task: "Corrigir um bug no repositório do site",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      GITHUB_TOKEN: "mock-token",
      GITHUB_REPOSITORY: "owner/repo",
    },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Análise sem leitura adicional.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(request.tools.map((tool) => tool.name), [
    "github_get_repository",
    "github_list_open_pull_requests",
    "github_list_open_issues",
    "github_review_change_proposal",
    "github_get_issue",
  ]);
  assert.ok(request.tools.every((tool) => tool.input_schema.additionalProperties === false));
});

test("does not create a GitHub tool registry without both repository credentials", async () => {
  let request;
  await runTask({
    task: "Analise o repositório",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      GITHUB_TOKEN: "mock-token",
    },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Análise.", model: "mock", usage: null };
    } },
  });
  assert.equal(request.tools, undefined);
});

test("does not expose repository tools to finance tasks", async () => {
  let request;
  await runTask({
    task: "Analisar custos e receitas",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      GITHUB_TOKEN: "mock-token",
      GITHUB_REPOSITORY: "owner/repo",
    },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Análise financeira.", model: "mock", usage: null };
    } },
  });
  assert.ok(request.tools.some((tool) => tool.name === "marketing_calculate_metrics"));
  assert.equal(request.tools.some((tool) => tool.name.startsWith("github_")), false);
});

test("does not activate injected external connectors without independent connector approval", async () => {
  let request;
  let handlerCalls = 0;
  await runTask({
    task: "Pesquisar destinos de viagem",
    requestedDepartment: "travel",
    allowPaidCall: true,
    connectorHandlers: {
      openstreetmap: {
        osm_geocode: async () => {
          handlerCalls += 1;
          return [{ displayName: "should not run" }];
        },
      },
    },
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "false" },
    client: { createMessage: async (payload) => { request = payload; return { text: "Sem conectores.", model: "mock", usage: null }; } },
  });
  assert.deepEqual(request.tools.map((tool) => tool.name), ["skyscanner_connector_status", "travel_prepare_search"]);
  assert.equal(handlerCalls, 0);
});

test("automatically composes department-scoped external connectors with GitHub tools", async () => {
  let request;
  const connectorHandlers = {
    openstreetmap: {
      osm_geocode: async ({ query }) => [{ displayName: query }],
      osm_route: async () => ({ distanceMeters: 1000 }),
    },
    openseo: {
      openseo_site_overview: async () => ({ clicks: 10 }),
      openseo_keyword_research: async ({ topic }) => ({ topic }),
    },
  };
  const result = await runTask({
    task: "Planejar uma viagem e pesquisar destino",
    requestedDepartment: "travel",
    allowPaidCall: true,
    connectorHandlers,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Pesquisa de viagem preparada.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.ok(request.tools.some((tool) => tool.name === "osm_geocode"));
  assert.ok(request.tools.some((tool) => tool.name === "osm_route"));
  assert.equal(request.tools.some((tool) => tool.name.startsWith("supabase_")), false);
  assert.equal(request.tools.some((tool) => tool.name.startsWith("openseo_")), false);
});

test("external providers remain absent without server-side handlers while local search stays available", async () => {
  let request;
  await runTask({
    task: "Pesquisar destinos de viagem",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Sem conectores ativos.", model: "mock", usage: null };
    } },
  });
  assert.deepEqual(request.tools.map((tool) => tool.name), ["skyscanner_connector_status", "travel_prepare_search"]);
});

test("connector tools remain scoped to the requested department in the model loop", async () => {
  let request;
  const connectorHandlers = {
    openstreetmap: { osm_geocode: async () => [{ displayName: "x" }], osm_route: async () => ({}) },
    openseo: { openseo_site_overview: async () => ({}), openseo_keyword_research: async () => ({}) },
    supabase: { supabase_list_allowed_tables: async () => [], supabase_read_table: async () => ({ rows: [] }) },
  };
  await runTask({
    task: "Pesquisar palavras-chave para o marketing",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    connectorHandlers,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Pesquisa pronta.", model: "mock", usage: null };
    } },
  });
  assert.deepEqual(request.tools.map((tool) => tool.name), ["marketing_create_campaign_blueprint", "marketing_create_creative_brief_batch", "marketing_calculate_metrics", "marketing_evaluate_campaign_optimization", "marketing_build_performance_report", "marketing_reconcile_revenue", "openseo_site_overview", "openseo_keyword_research"]);
});

test("executes an injected OpenStreetMap connector through the composed Agent tool loop", async () => {
  let modelCalls = 0;
  let connectorCalls = 0;
  const result = await runTask({
    task: "Pesquisar um destino para viagem",
    requestedDepartment: "travel",
    allowPaidCall: true,
    connectorHandlers: {
      openstreetmap: {
        osm_geocode: async ({ query }) => {
          connectorCalls += 1;
          assert.equal(query, "Guarulhos");
          return [{ displayName: "Guarulhos, São Paulo", lat: -23.46, lon: -46.53 }];
        },
      },
    },
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (request) => {
      modelCalls += 1;
      if (modelCalls === 1) {
        assert.ok(request.tools.some((tool) => tool.name === "osm_geocode"));
        return {
          text: "",
          content: [{ type: "tool_use", id: "osm-call-1", name: "osm_geocode", input: { query: "Guarulhos" } }],
          stopReason: "tool_use",
          model: "mock",
          usage: { input_tokens: 10, output_tokens: 3 },
        };
      }
      const toolResult = request.messages.at(-1).content[0];
      assert.equal(toolResult.type, "tool_result");
      assert.match(toolResult.content, /Guarulhos, São Paulo/);
      return {
        text: "Localização encontrada.",
        content: [{ type: "text", text: "Localização encontrada." }],
        stopReason: "end_turn",
        model: "mock",
        usage: { input_tokens: 12, output_tokens: 4 },
      };
    } },
  });
  assert.equal(connectorCalls, 1);
  assert.equal(modelCalls, 2);
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
  assert.deepEqual(result.usage, { input_tokens: 22, output_tokens: 7 });
  assert.equal(result.result, "Localização encontrada.");
});


test("automatically wires the configured OpenStreetMap HTTP adapter into the Agent loop", async () => {
  let calls = 0;
  let fetchCalls = 0;
  const result = await runTask({
    task: "Encontrar um destino para viagem",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_OSM_NOMINATIM_URL: "https://geo.example.test/search",
      VOEGO_OSM_ROUTING_URL: "https://route.example.test",
      VOEGO_OSM_USER_AGENT: "VOEGO-AIR-Agent/2.0 contact: ops@example.test",
    },
    connectorOptions: {
      openstreetmap: {
        minRequestIntervalMs: 0,
        fetchImpl: async () => {
          fetchCalls += 1;
          const body = JSON.stringify([{ lat: "-23.46", lon: "-46.53", display_name: "Guarulhos, São Paulo", type: "city" }]);
          return { ok: true, status: 200, headers: new Headers({ "content-length": String(Buffer.byteLength(body)) }), text: async () => body };
        },
      },
    },
    client: { createMessage: async (request) => {
      calls += 1;
      if (calls === 1) {
        assert.ok(request.tools.some((tool) => tool.name === "osm_geocode"));
        return { text: "", content: [{ type: "tool_use", id: "osm-auto-1", name: "osm_geocode", input: { query: "Guarulhos" } }], stopReason: "tool_use", model: "mock", usage: { input_tokens: 5, output_tokens: 2 } };
      }
      const resultBlock = request.messages.at(-1).content[0];
      assert.equal(resultBlock.type, "tool_result");
      assert.match(resultBlock.content, /Guarulhos, São Paulo/);
      return { text: "Destino localizado.", content: [{ type: "text", text: "Destino localizado." }], stopReason: "end_turn", model: "mock", usage: { input_tokens: 5, output_tokens: 2 } };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
  assert.equal(fetchCalls, 1);
  assert.equal(calls, 2);
  assert.equal(result.result, "Destino localizado.");
});

test("rejects partial OpenStreetMap environment configuration before invoking the model", async () => {
  let modelCalled = false;
  await assert.rejects(runTask({
    task: "Pesquisar destinos",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true", VOEGO_OSM_NOMINATIM_URL: "https://geo.example.test/search" },
    client: { createMessage: async () => { modelCalled = true; return { text: "unsafe" }; } },
  }), /configure .* together/);
  assert.equal(modelCalled, false);
});


function makeSupabaseReadOnlyJwt(userId) {
  const payload = Buffer.from(JSON.stringify({
    sub: userId,
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.mock-signature`;
}

test("automatically exposes only allowlisted Supabase read tools with dedicated server credentials", async () => {
  let request;
  const userId = "00000000-0000-4000-8000-000000000001";
  const tables = { destinations: ["id", "name"] };
  const result = await runTask({
    task: "Consultar dados de destinos no banco",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_SUPABASE_URL: "https://project-ref.supabase.co",
      VOEGO_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_mock_key",
      VOEGO_SUPABASE_READONLY_JWT: makeSupabaseReadOnlyJwt(userId),
      VOEGO_SUPABASE_READONLY_USER_ID: userId,
      VOEGO_SUPABASE_TABLES_JSON: JSON.stringify(tables),
    },
    connectorOptions: {
      supabase: {
        fetchImpl: async () => ({ ok: true, status: 200, headers: new Headers({ "content-length": "32" }), text: async () => JSON.stringify([{ id: 1, name: "Guarulhos" }]) }),
      },
    },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Leitura restrita configurada.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.deepEqual(request.tools.map((tool) => tool.name), ["supabase_list_allowed_tables", "supabase_read_table"]);
  assert.ok(request.tools.every((tool) => tool.input_schema.additionalProperties === false));
});

test("does not expose Supabase tools when server credentials are incomplete", async () => {
  let modelCalled = false;
  await assert.rejects(runTask({
    task: "Consultar dados no banco",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_SUPABASE_URL: "https://project-ref.supabase.co",
    },
    client: { createMessage: async () => { modelCalled = true; return { text: "unsafe" }; } },
  }), /configure .* together/);
  assert.equal(modelCalled, false);
});


test("executes an allowlisted Supabase Data API read through the Agent tool loop", async () => {
  let modelCalls = 0;
  let databaseCalls = 0;
  const userId = "00000000-0000-4000-8000-000000000001";
  const payload = Buffer.from(JSON.stringify({
    sub: userId,
    role: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })).toString("base64url");
  const token = `eyJhbGciOiJIUzI1NiJ9.${payload}.mock-signature`;
  const result = await runTask({
    task: "Consultar destinos cadastrados",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_SUPABASE_URL: "https://project-ref.supabase.co",
      VOEGO_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_mock_key",
      VOEGO_SUPABASE_READONLY_JWT: token,
      VOEGO_SUPABASE_READONLY_USER_ID: userId,
      VOEGO_SUPABASE_TABLES_JSON: JSON.stringify({ destinations: ["id", "name"] }),
    },
    connectorOptions: {
      supabase: {
        fetchImpl: async (_url, options) => {
          databaseCalls += 1;
          assert.equal(options.method, "GET");
          assert.equal(options.headers.get("Authorization"), `Bearer ${token}`);
          const body = JSON.stringify([{ id: 7, name: "Guarulhos" }]);
          return { ok: true, status: 200, headers: new Headers({ "content-length": String(Buffer.byteLength(body)) }), text: async () => body };
        },
      },
    },
    client: { createMessage: async (request) => {
      modelCalls += 1;
      if (modelCalls === 1) {
        assert.ok(request.tools.some((tool) => tool.name === "supabase_read_table"));
        return {
          text: "",
          content: [{ type: "tool_use", id: "supabase-read-1", name: "supabase_read_table", input: { table: "destinations", columns: ["id", "name"], limit: 5 } }],
          stopReason: "tool_use",
          model: "mock",
          usage: { input_tokens: 8, output_tokens: 3 },
        };
      }
      const toolResult = request.messages.at(-1).content[0];
      assert.equal(toolResult.type, "tool_result");
      assert.match(toolResult.content, /Guarulhos/);
      return { text: "Destino consultado.", content: [{ type: "text", text: "Destino consultado." }], stopReason: "end_turn", model: "mock", usage: { input_tokens: 9, output_tokens: 3 } };
    } },
  });
  assert.equal(databaseCalls, 1);
  assert.equal(modelCalls, 2);
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
  assert.equal(result.result, "Destino consultado.");
});


test("executes OpenSEO keyword research through the Agent tool loop using the configured bridge", async () => {
  let modelCalls = 0;
  let bridgeCalls = 0;
  const bridgeToken = "mock-open-seo-bridge-token-with-more-than-thirty-two-characters";
  const result = await runTask({
    task: "Pesquisar palavras-chave para passagens aéreas",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_OPENSEO_BRIDGE_URL: "https://agent-bridge.example.test",
      VOEGO_OPENSEO_BRIDGE_TOKEN: bridgeToken,
    },
    connectorOptions: {
      openseo: {
        fetchImpl: async (url, options) => {
          bridgeCalls += 1;
          assert.equal(new URL(url).pathname, "/v1/agent-tools/openseo_keyword_research");
          assert.equal(options.method, "POST");
          assert.equal(options.headers.Authorization, `Bearer ${bridgeToken}`);
          assert.deepEqual(JSON.parse(options.body), { topic: "passagens aéreas" });
          const body = JSON.stringify({ data: { keywords: ["passagens aéreas baratas", "voos nacionais"] } });
          return { ok: true, status: 200, headers: new Headers({ "content-length": String(Buffer.byteLength(body)) }), text: async () => body };
        },
      },
    },
    client: { createMessage: async (request) => {
      modelCalls += 1;
      if (modelCalls === 1) {
        assert.ok(request.tools.some((tool) => tool.name === "openseo_keyword_research"));
        return {
          text: "",
          content: [{ type: "tool_use", id: "openseo-kw-1", name: "openseo_keyword_research", input: { topic: "passagens aéreas" } }],
          stopReason: "tool_use",
          model: "mock",
          usage: { input_tokens: 7, output_tokens: 3 },
        };
      }
      const toolResult = request.messages.at(-1).content[0];
      assert.equal(toolResult.type, "tool_result");
      assert.match(toolResult.content, /passagens aéreas baratas/);
      return { text: "Pesquisa de palavras-chave concluída.", content: [{ type: "text", text: "Pesquisa de palavras-chave concluída." }], stopReason: "end_turn", model: "mock", usage: { input_tokens: 8, output_tokens: 3 } };
    } },
  });
  assert.equal(bridgeCalls, 1);
  assert.equal(modelCalls, 2);
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
  assert.equal(result.result, "Pesquisa de palavras-chave concluída.");
});

test("does not expose OpenSEO tools when bridge settings are incomplete", async () => {
  let modelCalled = false;
  await assert.rejects(runTask({
    task: "Pesquisar SEO",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      VOEGO_OPENSEO_BRIDGE_URL: "https://agent-bridge.example.test",
    },
    client: { createMessage: async () => { modelCalled = true; return { text: "unsafe" }; } },
  }), /configure .* together/);
  assert.equal(modelCalled, false);
});


test("runs a bounded workflow sequentially across official departments", async () => {
  const calls = [];
  const result = await runWorkflow({
    tasks: [
      { department: "research", task: "Pesquisar mercado" },
      { department: "marketing", task: "Planejar campanha" },
      { department: "finance", task: "Calcular orçamento" },
    ],
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async ({ messages }) => {
      const task = messages[0].content;
      calls.push(task);
      return { text: `Análise concluída ${calls.length}`, model: "mock", usage: { input_tokens: 4, output_tokens: 2 } };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.completedSteps, 3);
  assert.deepEqual(result.steps.map((step) => step.department), ["research", "marketing", "finance"]);
  assert.equal(calls.length, 3);
  assert.deepEqual(result.usage, { input_tokens: 12, output_tokens: 6 });
});

test("halts a multi-department workflow when paid model approval is missing", async () => {
  let calls = 0;
  const result = await runWorkflow({
    tasks: [
      { department: "research", task: "Pesquisar mercado" },
      { department: "marketing", task: "Planejar campanha" },
    ],
    allowPaidCall: false,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "false" },
    client: { createMessage: async () => { calls += 1; return { text: "not called" }; } },
  });
  assert.equal(result.status, "approval_required");
  assert.equal(result.completedSteps, 0);
  assert.equal(result.steps[0].department, "research");
  assert.equal(calls, 0);
});


test("does not plan or execute an autonomous workflow without paid-call approval", async () => {
  let calls = 0;
  const result = await runAutonomousWorkflow({
    task: "Criar estratégia de entrada em novo mercado",
    allowPaidCall: false,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "false" },
    client: { createMessage: async () => { calls += 1; return { text: "{}" }; } },
  });
  assert.equal(result.status, "approval_required");
  assert.equal(calls, 0);
});

test("plans and executes a validated multi-department workflow sequentially", async () => {
  const requests = [];
  const client = { createMessage: async (request) => {
    requests.push(request);
    if (request.system.includes("planejador de fluxo")) {
      return {
        text: JSON.stringify({ tasks: [
          { department: "research", task: "Pesquisar mercado e concorrentes" },
          { department: "finance", task: "Estimar custos e receitas" },
        ] }),
        model: "mock-planner",
        usage: { input_tokens: 10, output_tokens: 5 },
      };
    }
    return {
      text: `Etapa concluída ${requests.length - 1}`,
      model: "mock-agent",
      usage: { input_tokens: 4, output_tokens: 2 },
    };
  } };
  const result = await runAutonomousWorkflow({
    task: "Avaliar a entrada da VOEGO AIR em um novo mercado",
    maxDepartments: 3,
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client,
  });
  assert.equal(requests.length, 3);
  assert.equal(result.status, "completed");
  assert.deepEqual(result.plan.map((step) => step.department), ["research", "finance"]);
  assert.equal(result.completedSteps, 2);
  assert.equal(result.planning.model, "mock-planner");
  assert.deepEqual(result.usage, { input_tokens: 18, output_tokens: 9 });
});

test("does not execute any planned step when the model returns an invalid plan", async () => {
  let calls = 0;
  const result = await runAutonomousWorkflow({
    task: "Avaliar expansão",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async () => { calls += 1; return { text: "not-json", model: "mock" }; } },
  });
  assert.equal(result.status, "planning_failed");
  assert.equal(calls, 1);
  assert.match(result.message, /Nenhuma etapa do fluxo foi executada/);
});


test("enforces one shared model-call budget across planning and department execution", async () => {
  let calls = 0;
  const result = await runAutonomousWorkflow({
    task: "Planejar uma expansão",
    maxDepartments: 2,
    maxModelCalls: 2,
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async (request) => {
      calls += 1;
      if (request.system.includes("planejador de fluxo")) {
        return { text: JSON.stringify({ tasks: [
          { department: "research", task: "Pesquisar mercado" },
          { department: "finance", task: "Calcular custos" },
        ] }), model: "mock", usage: { input_tokens: 5, output_tokens: 3 } };
      }
      return { text: "Primeira etapa concluída.", model: "mock", usage: { input_tokens: 4, output_tokens: 2 } };
    } },
  });
  assert.equal(calls, 2);
  assert.equal(result.modelCalls, 2);
  assert.equal(result.status, "budget_exceeded");
  assert.equal(result.completedSteps, 1);
});

test("rejects an invalid global model-call budget before any provider call", async () => {
  let calls = 0;
  await assert.rejects(runAutonomousWorkflow({
    task: "Planejar",
    maxModelCalls: 1,
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async () => { calls += 1; return { text: "{}" }; } },
  }), /between 2 and 33/);
  assert.equal(calls, 0);
});


test("CLI selects autonomous multi-department mode only with both approvals", async () => {
  let calls = 0;
  const environment = { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" };
  const result = await runCli([
    "--task", "Avaliar oportunidade de mercado",
    "--autonomous-workflow",
    "--allow-paid-call",
  ], {
    environment,
    client: { createMessage: async (request) => {
      calls += 1;
      if (request.system.includes("planejador de fluxo")) {
        return { text: JSON.stringify({ tasks: [{ department: "research", task: "Pesquisar oportunidade" }] }), model: "mock", usage: { input_tokens: 2, output_tokens: 2 } };
      }
      return { text: "Pesquisa concluída.", model: "mock", usage: { input_tokens: 3, output_tokens: 2 } };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.modelCalls, 2);
  assert.equal(calls, 2);
});

test("CLI refuses autonomous workflow when the command-line approval flag is absent", async () => {
  let calls = 0;
  const result = await runCli([
    "--task", "Avaliar oportunidade de mercado",
    "--autonomous-workflow",
  ], {
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    client: { createMessage: async () => { calls += 1; return { text: "{}" }; } },
  });
  assert.equal(result.status, "approval_required");
  assert.equal(calls, 0);
});

test("returns cancelled without calling the model when runTask receives an aborted signal", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const result = await runTask({
    task: "Corrigir um bug no site",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    signal: controller.signal,
    client: { createMessage: async () => { calls += 1; return { text: "unexpected" }; } },
  });
  assert.equal(result.status, "cancelled");
  assert.equal(calls, 0);
});

test("converts an in-flight provider cancellation into a cancelled task result", async () => {
  const controller = new AbortController();
  const result = await runTask({
    task: "Corrigir um bug no site",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    signal: controller.signal,
    client: { createMessage: async ({ signal }) => {
      controller.abort(new Error("Caller cancelled."));
      throw signal.reason;
    } },
  });
  assert.equal(result.status, "cancelled");
  assert.doesNotMatch(JSON.stringify(result), /Caller cancelled/);
});

test("passes workflow cancellation signal into each department task", async () => {
  const controller = new AbortController();
  let receivedSignal;
  const result = await runWorkflow({
    tasks: [{ department: "research", task: "Pesquisar mercado" }],
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    signal: controller.signal,
    client: { createMessage: async ({ signal }) => {
      receivedSignal = signal;
      controller.abort();
      return { text: "cancelled", model: "mock" };
    } },
  });
  assert.equal(receivedSignal, controller.signal);
  assert.equal(result.status, "cancelled");
});

test("forwards CLI cancellation signal into the task runtime", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const result = await runCli(["--task", "Corrigir um bug no site", "--allow-paid-call"], {
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
    },
    signal: controller.signal,
    client: { createMessage: async () => { calls += 1; return { text: "unexpected" }; } },
  });
  assert.equal(result.status, "cancelled");
  assert.equal(calls, 0);
});


test("main writes a real line ending after its JSON CLI result", async () => {
  const chunks = [];
  const output = { write: (chunk) => { chunks.push(String(chunk)); return true; } };
  await main(["--task", "Verificar saída do terminal"], {
    environment: {},
    stdout: output,
    stderr: output,
  });
  const written = chunks.join("");
  assert.match(written, /\n$/);
  assert.equal(written.endsWith(String.fromCharCode(92) + "n"), false);
  assert.doesNotMatch(written, /Verificar saída do terminal/);
});


test("main redacts provider error details from CLI stderr", async () => {
  const chunks = [];
  const stderr = { write: (chunk) => { chunks.push(String(chunk)); return true; } };
  await assert.rejects(main([
    "--task", "Validar proteção de logs",
    "--allow-paid-call",
  ], {
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    stderr,
    stdout: { write: () => true },
    client: { createMessage: async () => { throw new Error("provider failed with secret sk-sensitive-token"); } },
  }));
  const written = chunks.join("");
  assert.match(written, /Detalhes internos foram omitidos/);
  assert.doesNotMatch(written, /sk-sensitive-token|provider failed/);
});


test("GitHub Actions formatter allowlists metadata and strips arbitrary sensitive fields", () => {
  const output = JSON.parse(formatCliOutput({
    status: "completed",
    department: "engineering",
    model: "mock-model",
    usage: { input_tokens: 4, output_tokens: 2, api_key: "secret-usage" },
    task: "private task",
    error: "private provider error",
    debug: { authorization: "Bearer secret" },
    message: "private message",
    steps: [{
      index: 1,
      department: "research",
      status: "completed",
      result: "private step result",
      message: "private step message",
      error: "private step error",
    }],
    audit: {
      executionId: "123.1",
      status: "completed",
      departments: ["engineering", "research", "PRIVATE-DEPARTMENT"],
      modelCalls: 2,
      durationMs: 100,
      usage: { input_tokens: 4, secret: "private" },
      startedAt: "2026-12-23T10:00:00.000Z",
      finishedAt: "2026-12-23T10:00:00.100Z",
      task: "private audit task",
    },
  }, { githubActions: true }));
  const serialized = JSON.stringify(output);
  assert.doesNotMatch(serialized, /private task|private provider error|Bearer secret|private message|private step result|private step error|secret-usage|private audit task/);
  assert.deepEqual(output.usage, { input_tokens: 4, output_tokens: 2 });
  assert.deepEqual(output.steps, [{ index: 1, department: "research", status: "completed" }]);
  assert.deepEqual(output.audit.departments, ["engineering", "research"]);
  assert.deepEqual(output.audit.usage, { input_tokens: 4 });
  assert.equal(output.audit.startedAt, "2026-12-23T10:00:00.000Z");
});

test("main attaches a configured model cost estimate to the execution audit", async () => {
  const chunks = [];
  const result = await main(["--task", "Calcular consumo", "--allow-paid-call"], {
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_MODEL_PRICING_JSON: JSON.stringify({
        model: "mock-model",
        rates: { input_tokens: 2, output_tokens: 8 },
      }),
    },
    client: { createMessage: async () => ({
      text: "Análise concluída.",
      model: "mock-model",
      usage: { input_tokens: 1_000_000, output_tokens: 250_000 },
    }) },
    stdout: { write: (chunk) => { chunks.push(String(chunk)); return true; } },
    stderr: { write: () => true },
  });
  assert.equal(result.audit.estimatedCost.totalUsd, 4);
  const output = JSON.parse(chunks.join("").trim());
  assert.equal(output.audit.estimatedCost.totalUsd, 4);
});

test("main omits cost estimates when pricing configuration is malformed or mismatched", async () => {
  for (const pricing of [
    "{invalid-json",
    JSON.stringify({ model: "different-model", rates: { input_tokens: 1 } }),
    JSON.stringify({ model: "mock-model", rates: { input_tokens: -1 } }),
  ]) {
    const result = await main(["--task", "Calcular consumo", "--allow-paid-call"], {
      environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_MODEL_PRICING_JSON: pricing },
      client: { createMessage: async () => ({
        text: "Análise concluída.",
        model: "mock-model",
        usage: { input_tokens: 100 },
      }) },
      stdout: { write: () => true },
      stderr: { write: () => true },
    });
    assert.equal("estimatedCost" in result.audit, false);
    assert.equal(result.status, "completed");
  }
});


test("routes Marketing work to a specialist and injects its operating guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Criar headline, gancho e CTA para a campanha",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Copy preparada.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.marketingSpecialist, "copywriter");
  assert.equal(result.marketingSpecialistName, "Copywriter");
  assert.match(request.system, /Especialista de Marketing: Copywriter/);
  assert.match(request.system, /Não publique/);
});


test("routes Finance tasks to a specialist and injects financial safeguards", async () => {
  let request;
  const result = await runTask({
    task: "Projetar fluxo de caixa e capital de giro",
    requestedDepartment: "finance",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Projeção preparada.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.financeSpecialist, "cash_flow_planner");
  assert.equal(result.financeSpecialistName, "Planejador de Fluxo de Caixa");
  assert.match(request.system, /Especialista de Finanças: Planejador de Fluxo de Caixa/);
  assert.match(request.system, /Não execute pagamentos, transferências/);
  assert.match(request.system, /Não some moedas, contas, períodos/);
});

test("routes Operations tasks to a specialist and injects automation guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Projetar automação de workflow com webhook e retentativas",
    requestedDepartment: "operations",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Desenho operacional preparado.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.operationsSpecialist, "automation_architect");
  assert.equal(result.operationsSpecialistName, "Arquiteto de Automação");
  assert.match(request.system, /Especialista de Operações: Arquiteto de Automação/);
  assert.match(request.system, /idempotência/);
  assert.match(request.system, /Não execute workflows/);
});

test("routes Customer Support tasks to a specialist and injects privacy guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Solicitar reembolso de cobrança duplicada",
    requestedDepartment: "customer_support",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Solicitação organizada para revisão humana.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.supportSpecialist, "refunds_billing");
  assert.equal(result.supportSpecialistName, "Especialista em Reembolsos e Cobrança");
  assert.match(request.system, /Especialista de Atendimento: Especialista em Reembolsos e Cobrança/);
  assert.match(request.system, /Não reserve, altere, cancele/);
  assert.match(request.system, /Não solicite senhas/);
});

test("routes Travel tasks to a specialist and injects booking and evidence guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Montar roteiro de sete dias com sequência de passeios",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Roteiro estruturado para revisão.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.travelSpecialist, "itinerary_planner");
  assert.equal(result.travelSpecialistName, "Planejador de Roteiros");
  assert.match(request.system, /Especialista de Viagens: Planejador de Roteiros/);
  assert.match(request.system, /Não invente preço, horário, disponibilidade/);
  assert.match(request.system, /Não confirme passagens, hospedagens/);
});

test("routes Legal tasks to a specialist and injects source and review guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Avaliar LGPD, consentimento e tratamento de dados pessoais",
    requestedDepartment: "legal",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Pontos de privacidade organizados para revisão.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.legalSpecialist, "privacy_analyst");
  assert.equal(result.legalSpecialistName, "Analista de Privacidade e Dados");
  assert.match(request.system, /Especialista Jurídico: Analista de Privacidade e Dados/);
  assert.match(request.system, /não como advogado/);
  assert.match(request.system, /Não assine, aceite, negocie/);
});

test("routes Research tasks to a specialist and injects evidence guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Verificar fontes, evidências e citações",
    requestedDepartment: "research",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Verificação estruturada para revisão.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.researchSpecialist, "source_verifier");
  assert.equal(result.researchSpecialistName, "Verificador de Fontes");
  assert.match(request.system, /Especialista de Pesquisa: Verificador de Fontes/);
  assert.match(request.system, /Não invente fontes, citações, números/);
  assert.match(request.system, /correlação como causalidade/);
});

test("routes Engineering tasks to a specialist and injects delivery guardrails", async () => {
  let request;
  const result = await runTask({
    task: "Melhorar interface responsiva e acessibilidade do frontend",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Plano técnico preparado para revisão.", model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.engineeringSpecialist, "frontend_engineer");
  assert.equal(result.engineeringSpecialistName, "Engenheiro Frontend e UI");
  assert.match(request.system, /Especialista de Engenharia: Engenheiro Frontend e UI/);
  assert.match(request.system, /implementações completas/);
  assert.match(request.system, /Não faça merge, deploy, publicação/);
});

test("CLI applies explicit specialist selection across all eight departments", async () => {
  const cases = [
    ["marketing", "--marketing-specialist", "copywriter", "marketingSpecialist", "Especialista de Marketing: Copywriter"],
    ["finance", "--finance-specialist", "financial_planning", "financeSpecialist", "Especialista de Finanças: Planejamento Financeiro"],
    ["operations", "--operations-specialist", "process_analyst", "operationsSpecialist", "Especialista de Operações: Analista de Processos"],
    ["customer_support", "--support-specialist", "booking_support", "supportSpecialist", "Especialista de Atendimento: Especialista em Reservas"],
    ["travel", "--travel-specialist", "itinerary_planner", "travelSpecialist", "Especialista de Viagens: Planejador de Roteiros"],
    ["legal", "--legal-specialist", "privacy_analyst", "legalSpecialist", "Especialista Jurídico: Analista de Privacidade e Dados"],
    ["research", "--research-specialist", "source_verifier", "researchSpecialist", "Especialista de Pesquisa: Verificador de Fontes"],
    ["engineering", "--engineering-specialist", "frontend_engineer", "engineeringSpecialist", "Especialista de Engenharia: Engenheiro Frontend e UI"],
  ];
  for (const [department, flag, specialistId, resultKey, systemText] of cases) {
    let request;
    const result = await runCli([
      "--task", "Executar uma análise especializada",
      "--department", department,
      "--allow-paid-call",
      flag, specialistId,
    ], {
      environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
      client: { createMessage: async (payload) => {
        request = payload;
        return { text: "Tarefa concluída.", model: "mock", usage: null };
      } },
    });
    assert.equal(result.status, "completed", department);
    assert.equal(result[resultKey], specialistId, department);
    assert.equal(result.specialistId, specialistId, department);
    assert.match(request.system, new RegExp(systemText), department);
  }
});

test("exposes Meta Ads Insights only after the independent external-connector approval", async () => {
  const environment = {
    VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
    VOEGO_META_ACCESS_TOKEN: "mock-meta-access-token-123456789",
    VOEGO_META_GRAPH_API_VERSION: "v27.0",
    VOEGO_META_AD_ACCOUNT_IDS_JSON: JSON.stringify(["act_123456789"]),
    VOEGO_META_AD_LIBRARY_ACCESS_TOKEN: "mock-ad-library-token-123456789",
    VOEGO_META_AD_LIBRARY_COUNTRIES_JSON: JSON.stringify(["BR"]),
  };
  let requestWithoutApproval;
  await runTask({
    task: "Analisar campanhas de anúncios",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment,
    client: { createMessage: async (payload) => {
      requestWithoutApproval = payload;
      return { text: "Análise pronta.", model: "mock", usage: null };
    } },
  });
  assert.equal(requestWithoutApproval.tools.some((tool) => tool.name === "meta_ads_campaign_insights"), false);
  assert.ok(requestWithoutApproval.tools.some((tool) => tool.name === "marketing_create_campaign_blueprint"));

  let requestWithApproval;
  await runTask({
    task: "Analisar campanhas de anúncios",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment: { ...environment, VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    connectorOptions: { metaAds: { fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ currency: "BRL", timezone_name: "UTC" }) }) } },
    client: { createMessage: async (payload) => {
      requestWithApproval = payload;
      return { text: "Análise pronta.", model: "mock", usage: null };
    } },
  });
  assert.ok(requestWithApproval.tools.some((tool) => tool.name === "meta_ads_campaign_insights"));
  assert.ok(requestWithApproval.tools.some((tool) => tool.name === "meta_ad_library_search"));
});


import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("main writes privacy-safe start and finish journal events only when explicitly enabled", async () => {
  const directory = await mkdtemp(join(tmpdir(), "voego-agent-main-journal-"));
  try {
    const result = await main(["--task", "PRIVATE JOURNAL TASK"], {
      environment: {
        VOEGO_AGENT_JOURNAL_ENABLED: "true",
        VOEGO_AGENT_JOURNAL_DIR: directory,
      },
      stdout: { write: () => true },
      stderr: { write: () => true },
    });
    const files = await readdir(directory);
    assert.equal(files.length, 1);
    const lines = (await readFile(join(directory, files[0]), "utf8"))
      .trim().split(String.fromCharCode(10)).map((line) => JSON.parse(line));
    assert.deepEqual(lines.map((entry) => entry.event), ["started", "finished"]);
    assert.equal(lines[0].record.status, "running");
    assert.equal(lines[1].record.status, result.status);
    assert.doesNotMatch(JSON.stringify(lines), /PRIVATE JOURNAL TASK/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("main does not create a local execution journal unless the operator enables it", async () => {
  const directory = join(tmpdir(), "voego-agent-journal-disabled-" + Date.now());
  await main(["--task", "Tarefa local sem diário"], {
    environment: { VOEGO_AGENT_JOURNAL_DIR: directory },
    stdout: { write: () => true },
    stderr: { write: () => true },
  });
  await assert.rejects(readdir(directory), { code: "ENOENT" });
});


test("Google Ads tools require independent connector approval and complete server credentials", async () => {
  const environment = {
    VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
    VOEGO_GOOGLE_ADS_CLIENT_ID: "google-oauth-client-id.apps.googleusercontent.com",
    VOEGO_GOOGLE_ADS_CLIENT_SECRET: "google-oauth-client-secret",
    VOEGO_GOOGLE_ADS_REFRESH_TOKEN: "google-refresh-token-value",
    VOEGO_GOOGLE_ADS_API_VERSION: "v26",
    VOEGO_GOOGLE_ADS_CUSTOMER_IDS_JSON: JSON.stringify(["1234567890"]),
  };
  let requestWithoutApproval;
  await runTask({
    task: "Analisar campanhas do Google Ads",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment,
    client: { createMessage: async (payload) => { requestWithoutApproval = payload; return { text: "Sem conectores.", model: "mock", usage: null }; } },
  });
  assert.equal(requestWithoutApproval.tools.some((tool) => tool.name === "google_ads_campaign_insights"), false);
  assert.ok(requestWithoutApproval.tools.some((tool) => tool.name === "marketing_create_creative_brief_batch"));

  let requestWithApproval;
  await runTask({
    task: "Analisar campanhas do Google Ads",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment: { ...environment, VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    connectorOptions: { googleAds: { fetchImpl: async () => ({ ok: true, text: async () => JSON.stringify({ access_token: "mock-google-access-token-123456789", expires_in: 3600 }) }) } },
    client: { createMessage: async (payload) => { requestWithApproval = payload; return { text: "Consulta preparada.", model: "mock", usage: null }; } },
  });
  assert.ok(requestWithApproval.tools.some((tool) => tool.name === "google_ads_campaign_insights"));
  assert.equal(requestWithApproval.tools.some((tool) => tool.name.startsWith("google_ads_") && /mutate|budget|create/i.test(tool.name)), false);
});


test("Marketing exposes local creative and campaign planning tools without external connector approval", async () => {
  let request;
  await runTask({
    task: "Criar briefing de criativos e plano de campanha",
    requestedDepartment: "marketing",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "false" },
    client: { createMessage: async (payload) => { request = payload; return { text: "Plano local preparado.", model: "mock", usage: null }; } },
  });
  const names = request.tools.map((tool) => tool.name);
  assert.ok(names.includes("marketing_create_campaign_blueprint"));
  assert.ok(names.includes("marketing_create_creative_brief_batch"));
  assert.ok(names.includes("marketing_calculate_metrics"));
  assert.ok(names.includes("marketing_build_performance_report"));
  assert.ok(names.includes("marketing_evaluate_campaign_optimization"));
  assert.equal(names.includes("google_ads_campaign_insights"), false);
  assert.equal(names.includes("meta_ads_campaign_insights"), false);
});


test("CLI inspects a downloaded execution journal without starting an Agent task", async () => {
  let output = "";
  let requestedPath;
  const record = {
    executionId: "cli-history.1",
    status: "running",
    departments: ["marketing"],
    startedAt: "2026-12-23T10:00:00.000Z",
    finishedAt: "2026-12-23T10:00:00.000Z",
    durationMs: 0,
  };
  const result = await main(["--inspect-history", "cli-history.1.jsonl"], {
    environment: { VOEGO_AGENT_JOURNAL_DIR: ".agent-history" },
    readHistory: async (path) => {
      requestedPath = path;
      return JSON.stringify({ event: "started", recordedAt: "2026-12-23T10:00:00.000Z", record }) + "\n";
    },
    stdout: { write: (value) => { output += value; return true; } },
    stderr: { write: () => true },
  });
  assert.equal(requestedPath, ".agent-history/cli-history.1.jsonl");
  assert.equal(result.status, "history_inspected");
  assert.equal(result.recovery.interruptedExecutions, 1);
  assert.match(output, /Interrupted executions: 1/);
});


test("Finance receives the local cross-platform campaign report without external connector approval", async () => {
  let request;
  const result = await runTask({
    task: "Consolidar desempenho das campanhas Meta e Google",
    requestedDepartment: "finance",
    allowPaidCall: true,
    environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "false" },
    client: { createMessage: async (payload) => { request = payload; return { text: "Relatório local habilitado.", model: "mock", usage: null }; } },
  });
  assert.equal(result.status, "completed");
  assert.ok(request.tools.some((tool) => tool.name === "marketing_build_performance_report"));
  assert.ok(request.tools.some((tool) => tool.name === "marketing_evaluate_campaign_optimization"));
  assert.ok(request.tools.some((tool) => tool.name === "marketing_reconcile_revenue"));
  assert.equal(request.tools.some((tool) => tool.name === "google_ads_campaign_insights"), false);
  assert.equal(request.tools.some((tool) => tool.name === "meta_ads_campaign_insights"), false);
});


test("central specialist registry rejects cross-department selections before provider invocation", async () => {
  let called = false;
  await assert.rejects(
    runTask({
      task: "Build an accessible website",
      requestedDepartment: "engineering",
      engineeringSpecialist: "copywriter",
      allowPaidCall: true,
      environment: { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
      client: { createMessage: async () => { called = true; return { text: "unexpected" }; } },
    }),
    /does not belong|Unknown Engineering specialist/,
  );
  assert.equal(called, false);
});


test("CLI lists the central specialist catalog without a task or paid provider call", async () => {
  const all = await runCli(["--list-specialists"]);
  assert.equal(all.status, "specialists_listed");
  assert.equal(all.count, 48);
  assert.equal(all.specialists.length, 48);

  const engineering = await runCli(["--list-specialists", "--department", "engineering"]);
  assert.equal(engineering.count, 6);
  assert.ok(engineering.specialists.every((specialist) => specialist.department === "engineering"));
});

test("exposes Skyscanner flight search only after external approval and a server key", async () => {
  let request;
  let fetchCalls = 0;
  const flightPayload = {
    sessionToken: "test-session-token",
    status: "RESULT_STATUS_COMPLETE",
    content: { results: {
      itineraries: {
        flight1: {
          legIds: ["leg1"],
          pricingOptions: [{
            price: { amount: "1250.00" },
            items: [{ deepLink: "https://www.skyscanner.net/transport/flights/gru/lis/" }],
          }],
        },
      },
      legs: { leg1: { originPlaceId: "origin", destinationPlaceId: "destination", marketingCarrierIds: ["carrier"] } },
      places: { origin: { iata: "GRU" }, destination: { iata: "LIS" } },
      carriers: { carrier: { name: "Test Air" } },
    } },
  };
  const result = await runTask({
    task: "Pesquisar voos de GRU para LIS",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      SKYSCANNER_API_KEY: "server-only-test-key",
    },
    connectorOptions: {
      skyscanner: {
        fetchImpl: async (url, options) => {
          fetchCalls += 1;
          assert.equal(options.headers["x-api-key"], "server-only-test-key");
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            text: async () => JSON.stringify(flightPayload),
          };
        },
      },
    },
    client: { createMessage: async (payload) => {
      request = payload;
      if (payload.messages.length === 1) {
        return {
          text: "",
          content: [{
            type: "tool_use",
            id: "flight-search-1",
            name: "skyscanner_flights_search",
            input: { originEntityId: "27544008", destinationEntityId: "95565050", outboundDate: "2027-05-10" },
          }],
          model: "mock",
          usage: { input_tokens: 5, output_tokens: 2 },
        };
      }
      return { text: "Encontrei opções do fornecedor para revisar.", content: [{ type: "text", text: "Encontrei opções do fornecedor para revisar." }], model: "mock", usage: { input_tokens: 6, output_tokens: 3 } };
    } },
  });
  assert.equal(fetchCalls, 1);
  assert.ok(request.tools.some((tool) => tool.name === "skyscanner_flights_search"));
  assert.ok(request.tools.some((tool) => tool.name === "skyscanner_autosuggest_places"));
  assert.equal(JSON.stringify(request).includes("server-only-test-key"), false);
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
  assert.equal(result.usage.input_tokens, 11);
});

test("does not expose Skyscanner flight search without explicit connector approval and key", async () => {
  let request;
  await runTask({
    task: "Pesquisar voos de GRU para LIS",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "false",
      SKYSCANNER_API_KEY: "must-not-activate",
    },
    client: { createMessage: async (payload) => {
      request = payload;
      return { text: "Busca externa desativada.", model: "mock", usage: null };
    } },
  });
  assert.deepEqual(request.tools.map((tool) => tool.name), ["skyscanner_connector_status", "travel_prepare_search"]);
});

test("exposes Skyscanner autosuggest to Travel only after connector approval", async () => {
  let request;
  let autosuggestCalls = 0;
  const result = await runTask({
    task: "Encontrar aeroportos e cidades para a viagem",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      SKYSCANNER_API_KEY: "server-only-test-key",
    },
    connectorOptions: {
      skyscanner: {
        fetchImpl: async (url, options) => {
          autosuggestCalls += 1;
          assert.equal(url, "https://partners.api.skyscanner.net/apiservices/v3/autosuggest/flights");
          assert.equal(options.headers["x-api-key"], "server-only-test-key");
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            text: async () => JSON.stringify({
              places: [{
                entityId: "27544008",
                iataCode: "LON",
                name: "London",
                cityName: "London",
                countryName: "United Kingdom",
                hierarchy: "London|England|United Kingdom",
                type: "PLACE_TYPE_CITY",
              }],
            }),
          };
        },
      },
    },
    client: { createMessage: async (payload) => {
      request = payload;
      if (payload.messages.length === 1) return {
        text: "",
        content: [{
          type: "tool_use",
          id: "autosuggest-1",
          name: "skyscanner_autosuggest_places",
          input: { searchTerm: "London", market: "BR", locale: "pt-BR" },
        }],
        model: "mock",
        usage: null,
      };
      return { text: "Local encontrado.", content: [{ type: "text", text: "Local encontrado." }], model: "mock", usage: null };
    } },
  });
  assert.equal(autosuggestCalls, 1);
  assert.ok(request.tools.some((tool) => tool.name === "skyscanner_autosuggest_places"));
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 1);
});


test("Agent can refresh a selected Skyscanner itinerary without receiving supplier session tokens", async () => {
  const seen = [];
  let modelCalls = 0;
  const searchPayload = {
    sessionToken: "server-only-session-token",
    status: "RESULT_STATUS_COMPLETE",
    content: { results: {
      itineraries: {
        flight1: {
          legIds: ["leg1"],
          pricingOptions: [{
            price: { amount: "1250.00" },
            items: [{ deepLink: "https://www.skyscanner.net/transport/flights/gru/lis/" }],
          }],
        },
      },
      legs: { leg1: { originPlaceId: "origin", destinationPlaceId: "destination", marketingCarrierIds: ["carrier"] } },
      places: { origin: { iata: "GRU" }, destination: { iata: "LIS" } },
      carriers: { carrier: { name: "Test Air" } },
    } },
  };
  const result = await runTask({
    task: "Pesquisar e atualizar a tarifa do voo selecionado",
    requestedDepartment: "travel",
    allowPaidCall: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true",
      SKYSCANNER_API_KEY: "server-only-test-key",
    },
    connectorOptions: {
      skyscanner: {
        fetchImpl: async (url, options) => {
          seen.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : undefined });
          if (url.endsWith("/search/create")) return {
            ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(searchPayload),
          };
          if (url.endsWith("/itineraryrefresh/create/server-only-session-token")) return {
            ok: true, status: 200, headers: { get: () => null },
            text: async () => JSON.stringify({ refreshSessionToken: "server-only-refresh-token", status: "RESULT_STATUS_INCOMPLETE" }),
          };
          if (url.endsWith("/itineraryrefresh/poll/server-only-refresh-token")) return {
            ok: true, status: 200, headers: { get: () => null },
            text: async () => JSON.stringify({
              status: "RESULT_STATUS_COMPLETE",
              content: { results: { itineraries: {
                flight1: { pricingOptions: [{
                  price: { amount: "1240.00", updateStatus: "PRICE_UPDATE_STATUS_UPDATED" },
                  items: [{ deepLink: "https://www.skyscanner.net/transport/flights/gru/lis/refreshed/" }],
                }] },
              } } },
            }),
          };
          throw new Error("Unexpected Skyscanner endpoint.");
        },
      },
    },
    client: { createMessage: async (payload) => {
      modelCalls += 1;
      const serialized = JSON.stringify(payload);
      assert.equal(serialized.includes("server-only-session-token"), false);
      assert.equal(serialized.includes("server-only-refresh-token"), false);
      if (modelCalls === 1) return {
        text: "",
        content: [{ type: "tool_use", id: "search-1", name: "skyscanner_flights_search", input: {
          originIata: "GRU", destinationIata: "LIS", outboundDate: "2027-05-10",
        } }],
        model: "mock", usage: null,
      };
      if (modelCalls === 2) {
        const toolResult = payload.messages.at(-1).content;
        const data = JSON.parse(toolResult[0].content);
        assert.equal(data.searchRef.length, 36);
        return {
          text: "",
          content: [{ type: "tool_use", id: "refresh-1", name: "skyscanner_refresh_prices", input: {
            searchRef: data.searchRef,
            itineraryId: "skyscanner-flight1",
          } }],
          model: "mock", usage: null,
        };
      }
      return { text: "Tarifa atualizada.", content: [{ type: "text", text: "Tarifa atualizada." }], model: "mock", usage: null };
    } },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.toolCalls, 2);
  assert.deepEqual(seen.map((call) => call.method), ["POST", "POST", "GET"]);
});


test("Skyscanner readiness status never calls the provider or exposes credential values", async () => {
  const states = [];
  let supplierCalls = 0;
  for (const environment of [
    { VOEGO_AGENT_ALLOW_PAID_CALLS: "true" },
    { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true" },
    { VOEGO_AGENT_ALLOW_PAID_CALLS: "true", VOEGO_AGENT_ALLOW_EXTERNAL_CONNECTORS: "true", SKYSCANNER_API_KEY: "test-only-skyscanner-key" },
  ]) {
    let request;
    const result = await runTask({
      task: "Verificar configuração da integração Skyscanner",
      requestedDepartment: "travel",
      allowPaidCall: true,
      environment,
      connectorOptions: { skyscanner: { fetchImpl: async () => { supplierCalls += 1; throw new Error("unexpected live provider call"); } } },
      client: { createMessage: async (payload) => {
        request = payload;
        if (payload.messages.length === 1) return {
          text: "",
          content: [{ type: "tool_use", id: "status-1", name: "skyscanner_connector_status", input: {} }],
          model: "mock",
          usage: null,
        };
        const toolResult = payload.messages.at(-1).content[0];
        states.push(JSON.parse(toolResult.content));
        return { text: "Status verificado sem chamada externa.", content: [{ type: "text", text: "Status verificado sem chamada externa." }], model: "mock", usage: null };
      } },
    });
    assert.ok(request.tools.some((tool) => tool.name === "skyscanner_connector_status"));
    assert.equal(result.status, "completed");
    assert.equal(result.toolCalls, 1);
  }
  assert.equal(states[0].status, "connector_approval_required");
  assert.equal(states[1].status, "credential_required");
  assert.equal(states[2].status, "ready_for_operator_test");
  assert.equal(states[2].keyConfigured, true);
  assert.equal(states[2].connectorApprovalEnabled, true);
  assert.equal(states[2].providerAccessVerified, false);
  assert.equal(states[2].liveSearchExecuted, false);
  assert.equal(states[2].bookingEnabled, false);
  assert.equal(states[2].paymentEnabled, false);
  assert.doesNotMatch(JSON.stringify(states[2]), /test-only-skyscanner-key/);
  assert.equal(states[0].providerAccessVerified, false);
  assert.equal(states[0].liveSearchExecuted, false);
  assert.equal(states[0].bookingEnabled, false);
  assert.equal(states[0].paymentEnabled, false);
  assert.equal(supplierCalls, 0);
});
