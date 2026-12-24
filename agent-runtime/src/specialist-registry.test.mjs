import test from "node:test";
import assert from "node:assert/strict";
import { DEPARTMENTS } from "./departments.mjs";
import {
  getDepartmentSpecialist,
  getDepartmentSpecialistInstruction,
  listAllSpecialists,
  listDepartmentSpecialists,
  resolveDepartmentSpecialist,
} from "./specialist-registry.mjs";

test("central registry exposes exactly eight official departments and 48 specialists", () => {
  const all = listAllSpecialists();
  assert.equal(DEPARTMENTS.length, 8);
  assert.equal(all.length, 48);
  assert.deepEqual(new Set(all.map((entry) => entry.department)), new Set(DEPARTMENTS));
  for (const department of DEPARTMENTS) {
    assert.equal(listDepartmentSpecialists(department).length, 6, department);
  }
});

test("all specialist IDs are globally unique and metadata is complete", () => {
  const all = listAllSpecialists();
  const ids = all.map((entry) => entry.id);
  assert.equal(new Set(ids).size, 48);
  for (const specialist of all) {
    assert.match(specialist.id, /^[a-z][a-z0-9_]{1,63}$/);
    assert.ok(specialist.name.length > 0);
    assert.ok(specialist.mission.length > 0);
    assert.ok(specialist.responsibilities.length > 0);
  }
});

test("registry returns defensive metadata copies", () => {
  const first = listDepartmentSpecialists("engineering");
  assert.throws(() => first[0].responsibilities.push("unauthorized"), TypeError);
  assert.equal(listDepartmentSpecialists("engineering")[0].responsibilities.includes("unauthorized"), false);
});

test("explicit specialist resolution preserves department ownership and instruction", () => {
  const result = resolveDepartmentSpecialist("engineering", "Build an accessible interface", "frontend_engineer");
  assert.equal(result.department, "engineering");
  assert.equal(result.id, "frontend_engineer");
  assert.equal(result.confidence, "explicit");
  assert.match(result.instruction, /Especialista de Engenharia/);
});

test("automatic specialist resolution uses the existing department resolver", () => {
  const result = resolveDepartmentSpecialist("travel", "Planejar roteiro por dia para viagem com transporte");
  assert.equal(result.department, "travel");
  assert.equal(result.id, "itinerary_planner");
  assert.equal(result.confidence, "keyword");
  assert.match(result.instruction, /Especialista de Viagens/);
});

test("cross-department specialist selection is rejected", () => {
  assert.throws(
    () => resolveDepartmentSpecialist("engineering", "Build a website", "copywriter"),
    /does not belong|Unknown Engineering specialist/,
  );
  assert.throws(() => getDepartmentSpecialist("finance", "itinerary_planner"), /does not belong/);
});

test("unknown departments and specialist IDs are rejected", () => {
  assert.throws(() => listDepartmentSpecialists("sales"), /Unknown official department/);
  assert.throws(() => getDepartmentSpecialist("engineering", "unknown_specialist"), /does not belong/);
  assert.throws(() => getDepartmentSpecialistInstruction("legal", ""), /specialist ID is required/);
});

test("every specialist instruction is available through the central registry", () => {
  for (const specialist of listAllSpecialists()) {
    const instruction = getDepartmentSpecialistInstruction(specialist.department, specialist.id);
    assert.equal(typeof instruction, "string");
    assert.ok(instruction.length > 100, specialist.id);
  }
});
