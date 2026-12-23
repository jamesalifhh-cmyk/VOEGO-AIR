import test from "node:test";
import assert from "node:assert/strict";
import { assertActionAllowed, evaluateAction } from "./policy.mjs";

test("permits read-only repository analysis without approval", () => {
  const decision = evaluateAction("read_repository");
  assert.equal(decision.allowed, true);
  assert.equal(decision.requiresApproval, false);
});

test("requires explicit approval before creating a branch", () => {
  assert.equal(evaluateAction("create_branch").allowed, false);
  assert.equal(evaluateAction("create_branch", { humanApproved: true }).allowed, true);
});

test("requires explicit approval before opening a pull request", () => {
  assert.equal(evaluateAction("create_pull_request").allowed, false);
  assert.equal(evaluateAction("create_pull_request", { humanApproved: true }).allowed, true);
});

test("always blocks production deployment even when approval is supplied", () => {
  const decision = evaluateAction("deploy_production", { humanApproved: true });
  assert.equal(decision.allowed, false);
});

test("always blocks destructive database changes", () => {
  assert.equal(evaluateAction("destructive_database_change", { humanApproved: true }).allowed, false);
});

test("denies unknown actions by default", () => {
  assert.equal(evaluateAction("run_arbitrary_shell").allowed, false);
});

test("rejects an empty action name", () => {
  assert.throws(() => evaluateAction(" "), {
    name: "TypeError",
    message: "A non-empty action name is required.",
  });
});

test("assertActionAllowed throws a typed policy error", () => {
  assert.throws(() => assertActionAllowed("create_branch"), {
    name: "ActionNotAllowedError",
  });
});
