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
  assert.equal(request.tools, undefined);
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
  assert.equal(request.tools, undefined);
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

test("external connectors remain absent unless server-side handlers are explicitly injected", async () => {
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
  assert.equal(request.tools, undefined);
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
  assert.deepEqual(request.tools.map((tool) => tool.name), ["openseo_site_overview", "openseo_keyword_research"]);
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


test("executes a validated Engineering proposal only when both repository-write approvals are present", async () => {
  const calls = [];
  const proposal = {
    title: "Add engineering automation",
    summary: "Add an isolated helper and its regression test.",
    changes: [
      { path: "agent-runtime/src/automation.mjs", content: "export const automation = true;\n" },
      { path: "agent-runtime/src/automation.test.mjs", content: "import test from 'node:test';\ntest('automation', () => {});\n" },
    ],
  };
  const githubWriteClient = {
    createTaskBranch: async (input) => { calls.push(["branch", input]); return { branch: input.branch, baseSha: "main-sha" }; },
    writeAgentFile: async (input) => { calls.push(["write", input]); return { path: input.path, commitSha: `commit-${calls.length}` }; },
    openDraftPullRequest: async (input) => { calls.push(["pull", input]); return { number: 77, url: "https://github.com/owner/repo/pull/77", draft: true, base: "main", head: input.branch }; },
  };
  let modelCalls = 0;
  const result = await runTask({
    task: "Implementar uma melhoria no runtime do Agent",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    allowRepositoryWrites: true,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_ALLOW_REPOSITORY_WRITES: "true",
      GITHUB_TOKEN: "test-token",
      GITHUB_REPOSITORY: "owner/repo",
    },
    githubReadClient: {},
    githubWriteClient,
    client: {
      createMessage: async () => {
        modelCalls += 1;
        if (modelCalls === 1) return {
          content: [{ type: "tool_use", id: "proposal-1", name: "github_review_change_proposal", input: proposal }],
          text: "",
          model: "test-model",
          usage: { input_tokens: 10, output_tokens: 5 },
        };
        return { content: [{ type: "text", text: "Proposta preparada para revisão." }], text: "Proposta preparada para revisão.", model: "test-model", usage: { input_tokens: 8, output_tokens: 4 } };
      },
    },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.engineeringExecution.status, "review_required");
  assert.equal(result.engineeringExecution.pullRequest.number, 77);
  assert.deepEqual(calls.map((call) => call[0]), ["branch", "write", "write", "pull"]);
  assert.equal(calls[0][1].baseBranch, "main");
});

test("does not write a reviewed proposal unless repository-write approval is explicitly enabled", async () => {
  const calls = [];
  const proposal = {
    title: "Review only proposal",
    summary: "This proposal must remain read-only.",
    changes: [{ path: "agent-runtime/src/review-only.mjs", content: "export const reviewed = true;" }],
  };
  const result = await runTask({
    task: "Implementar uma melhoria no runtime do Agent",
    requestedDepartment: "engineering",
    allowPaidCall: true,
    allowRepositoryWrites: false,
    environment: {
      VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
      VOEGO_AGENT_ALLOW_REPOSITORY_WRITES: "false",
      GITHUB_TOKEN: "test-token",
      GITHUB_REPOSITORY: "owner/repo",
    },
    githubReadClient: {},
    githubWriteClient: {
      createTaskBranch: async () => { calls.push("branch"); },
      writeAgentFile: async () => { calls.push("write"); },
      openDraftPullRequest: async () => { calls.push("pull"); },
    },
    client: {
      createMessage: async ({ tools }) => {
        if (calls.length === 0) {
          assert.ok(tools.some((tool) => tool.name === "github_review_change_proposal"));
          calls.push("proposal");
          return { content: [{ type: "tool_use", id: "proposal-2", name: "github_review_change_proposal", input: proposal }], text: "", model: "test-model" };
        }
        return { content: [{ type: "text", text: "Revisão concluída." }], text: "Revisão concluída.", model: "test-model" };
      },
    },
  });
  assert.equal(result.status, "completed");
  assert.equal("engineeringExecution" in result, false);
  assert.deepEqual(calls, ["proposal"]);
});



test("fails closed without repository writes when Engineering submits multiple proposals", async () => {
  const writes = [];
  const proposal = (name) => ({
    title: name,
    summary: "A bounded engineering proposal for a single task.",
    changes: [{ path: "agent-runtime/src/single-proposal.mjs", content: "export const safe = true;\n" }],
  });
  let modelCalls = 0;
  let outcome;
  try {
    outcome = await runTask({
      task: "Implementar uma melhoria no runtime do Agent",
      requestedDepartment: "engineering",
      allowPaidCall: true,
      allowRepositoryWrites: true,
      environment: {
        VOEGO_AGENT_ALLOW_PAID_CALLS: "true",
        VOEGO_AGENT_ALLOW_REPOSITORY_WRITES: "true",
        GITHUB_TOKEN: "test-token",
        GITHUB_REPOSITORY: "owner/repo",
      },
      githubReadClient: {},
      githubWriteClient: {
        createTaskBranch: async () => { writes.push("branch"); return { branch: "agent/task-test", baseSha: "main-sha" }; },
        writeAgentFile: async () => { writes.push("write"); return { path: "agent-runtime/src/single-proposal.mjs", commitSha: "commit" }; },
        openDraftPullRequest: async () => { writes.push("pull"); return { number: 78, url: "https://github.com/owner/repo/pull/78", draft: true, base: "main", head: "agent/task-test" }; },
      },
      client: {
        createMessage: async () => {
          modelCalls += 1;
          if (modelCalls === 1 || modelCalls === 2) {
            return {
              content: [{ type: "tool_use", id: `proposal-${modelCalls}`, name: "github_review_change_proposal", input: proposal(`Proposal ${modelCalls}`) }],
              text: "",
              model: "test-model",
              usage: { input_tokens: 10, output_tokens: 5 },
            };
          }
          return {
            content: [{ type: "text", text: "Final response after proposal review." }],
            text: "Final response after proposal review.",
            model: "test-model",
            usage: { input_tokens: 8, output_tokens: 4 },
          };
        },
      },
    });
  } catch (error) {
    outcome = { status: "error", message: error.message };
  }
  assert.ok(["proposal_rejected", "error"].includes(outcome.status));
  assert.deepEqual(writes, []);
  assert.match(outcome.message, /more than one|Only one|Mais de uma/i);
});
