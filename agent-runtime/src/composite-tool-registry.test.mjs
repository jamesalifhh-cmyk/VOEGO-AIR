import test from "node:test";
import assert from "node:assert/strict";
import { createCompositeToolRegistry } from "./composite-tool-registry.mjs";

function registry(name, value) {
  return {
    listTools: () => [{ name, description: name, input_schema: { type: "object", properties: {}, additionalProperties: false } }],
    execute: async (tool, input) => ({ tool, value, input }),
  };
}

test("combines tools from multiple isolated registries", () => {
  const combined = createCompositeToolRegistry({ registries: [registry("github_read", 1), registry("osm_geocode", 2)] });
  assert.deepEqual(combined.listTools().map((tool) => tool.name), ["github_read", "osm_geocode"]);
});
test("routes execution to the registry that owns each tool", async () => {
  const combined = createCompositeToolRegistry({ registries: [registry("github_read", 1), registry("osm_geocode", 2)] });
  assert.equal((await combined.execute("github_read", { page: 1 })).value, 1);
  assert.equal((await combined.execute("osm_geocode", { query: "Guarulhos" })).value, 2);
});
test("rejects duplicate names rather than silently overriding a handler", () => {
  assert.throws(() => createCompositeToolRegistry({ registries: [registry("same", 1), registry("same", 2)] }), /Duplicate tool name/);
});
test("denies tools not present in the combined catalog", async () => {
  const combined = createCompositeToolRegistry({ registries: [registry("github_read", 1)] });
  await assert.rejects(combined.execute("github_write", {}), /Unknown tool/);
});
test("requires at least one valid registry", () => {
  assert.throws(() => createCompositeToolRegistry(), /At least one tool registry/);
  assert.throws(() => createCompositeToolRegistry({ registries: [{}] }), /listTools/);
});
test("returns defensive copies of tool schemas", () => {
  const combined = createCompositeToolRegistry({ registries: [registry("github_read", 1)] });
  const first = combined.listTools();
  first[0].input_schema.properties.changed = { type: "string" };
  assert.deepEqual(combined.listTools()[0].input_schema.properties, {});
});
