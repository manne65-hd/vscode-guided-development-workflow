import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { loadProjectConfiguration, parseBranchPrefixes } from "../src/configuration.js";

async function createProject(t: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "gdw-project-config-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "config"));
  await mkdir(join(root, ".vscode"));
  return root;
}

const catalog = JSON.stringify({ dispatch: { name: "Versand", description: "Dispatch orders." } });
const rules = {
  guidePath: "docs/FEATURE.md",
  branchPrefixes: [{ prefix: "fix/", label: "Fix", description: "Repair an issue." }],
  generalQuestions: [],
  questions: [{
    id: "batch",
    prompt: "Does this affect batch dispatch?",
    modules: ["dispatch"],
    options: [{ id: "yes", label: "Yes" }],
  }],
};

test("loads the selected repository's catalog, questionnaire and guide path", async (t) => {
  const root = await createProject(t);
  await writeFile(join(root, "config", "modules.json"), "\uFEFF" + catalog);
  await writeFile(join(root, ".vscode", "branch-rules.json"), JSON.stringify(rules));

  const config = await loadProjectConfiguration(root);
  assert.deepEqual([...config.modules.keys()], ["dispatch"]);
  assert.equal(config.modules.get("dispatch")?.name, "Versand");
  assert.deepEqual(config.questions.map(({ id }) => id), ["batch"]);
  assert.equal(config.guidePath, "docs/FEATURE.md");
  assert.deepEqual(config.branchPrefixes, rules.branchPrefixes);
});

test("reports the exact missing file without falling back to bundled examples", async (t) => {
  const root = await createProject(t);
  await assert.rejects(loadProjectConfiguration(root), { file: "config/modules.json", problem: "missing" });

  await writeFile(join(root, "config", "modules.json"), catalog);
  await assert.rejects(loadProjectConfiguration(root), { file: ".vscode/branch-rules.json", problem: "missing" });
});

test("distinguishes malformed JSON from invalid module references", async (t) => {
  const root = await createProject(t);
  const rulesFile = join(root, ".vscode", "branch-rules.json");
  await writeFile(join(root, "config", "modules.json"), catalog);
  await writeFile(rulesFile, "{");
  await assert.rejects(loadProjectConfiguration(root), {
    file: ".vscode/branch-rules.json", problem: "invalid-json",
  });

  await writeFile(rulesFile, JSON.stringify(rules).replace('"dispatch"', '"warehouse"'));
  await assert.rejects(loadProjectConfiguration(root), {
    file: ".vscode/branch-rules.json", problem: "invalid",
    message: /unknown module "warehouse"/,
  });
});

test("rejects a configuration directory link pointing outside the repository", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "gdw-config-link-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = join(temp, "project");
  const outside = join(temp, "outside");
  await mkdir(root);
  await mkdir(outside);
  await writeFile(join(outside, "modules.json"), catalog);
  await symlink(outside, join(root, "config"), process.platform === "win32" ? "junction" : "dir");

  await assert.rejects(loadProjectConfiguration(root), {
    file: "config/modules.json", problem: "unreadable",
  });
});

test("validates branch prefixes and preserves their configured order", () => {
  const fix = { prefix: "fix/", label: "Fix a bug", description: "Repair a defect." };
  const docs = { prefix: "docs/", label: "Update documentation", description: "Update a guide." };
  assert.deepEqual(parseBranchPrefixes({ branchPrefixes: [fix, docs] }), [fix, docs]);
  assert.equal(parseBranchPrefixes({}), undefined);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [] }), /at least one/);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [fix, fix] }), /duplicate ID/);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [{ ...fix, prefix: "fix//" }] }), /ending in/);
});
