function validateRegistry(registry, name) {
  if (!registry || typeof registry.listTools !== "function" || typeof registry.execute !== "function") {
    throw new TypeError(`${name} must expose listTools() and execute().`);
  }
}

export function createCompositeToolRegistry({ registries = [] } = {}) {
  if (!Array.isArray(registries) || registries.length === 0) {
    throw new TypeError("At least one tool registry is required.");
  }
  registries.forEach((registry, index) => validateRegistry(registry, `registries[${index}]`));
  const names = new Set();
  const tools = [];
  for (const registry of registries) {
    for (const tool of registry.listTools()) {
      if (!tool || typeof tool.name !== "string" || tool.name.length === 0) {
        throw new TypeError("Every registered tool must have a non-empty name.");
      }
      if (names.has(tool.name)) throw new Error(`Duplicate tool name in composite registry: ${tool.name}`);
      names.add(tool.name);
      tools.push(Object.freeze({
        name: tool.name,
        description: String(tool.description ?? ""),
        input_schema: JSON.parse(JSON.stringify(tool.input_schema ?? { type: "object", properties: {}, additionalProperties: false })),
      }));
    }
  }
  const routes = new Map();
  let index = 0;
  for (const registry of registries) {
    for (const tool of registry.listTools()) routes.set(tool.name, { registry, index: index++ });
  }
  return Object.freeze({
    listTools() {
      return tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: JSON.parse(JSON.stringify(tool.input_schema)),
      }));
    },
    async execute(name, input = {}, context = {}) {
      const route = routes.get(name);
      if (!route) throw new Error("Unknown tool; execution denied by default.");
      return route.registry.execute(name, input, context);
    },
  });
}
