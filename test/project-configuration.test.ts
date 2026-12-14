import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { loadProjectConfiguration, parseBranchPrefixes } from "../src/configuration.js";

async function createProject(t: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "gdw-project-config-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "config", "gdw"), { recursive: true });
  return root;
}

const catalog = JSON.stringify({ dispatch: { name: "Versand", description: "Dispatch orders." } });
const rules = {
  guidePath: "docs/FEATURE.md",
  branchPrefixes: [{ prefix: "fix/", label: "Fix", description: "Repair an issue." }],
  generalQuestions: [],
  moduleQuestions: [{
    id: "batch",
    prompt: "Does this affect batch dispatch?",
    modules: ["dispatch"],
    options: [{ id: "yes", label: "Yes" }],
  }],
};

test("loads the selected repository's catalog, questionnaire and guide path", async (t) => {
  const root = await createProject(t);
  await writeFile(join(root, "config", "gdw", "modules.jsonc"), "\uFEFF// Module catalog\n" + catalog);
  const commented = JSON.stringify(rules).replace(/}$/, ", /* trailing comma */ }");
  await writeFile(join(root, "config", "gdw", "branch-rules.jsonc"), "// Repository rules\n" + commented);

  const config = await loadProjectConfiguration(root, "0.1.5");
  assert.deepEqual([...config.modules.keys()], ["dispatch"]);
  assert.equal(config.modules.get("dispatch")?.name, "Versand");
  assert.deepEqual(config.questions.map(({ id }) => id), ["batch"]);
  assert.equal(config.guidePath, "docs/FEATURE.md");
  assert.deepEqual(config.branchPrefixes, rules.branchPrefixes.map((entry) => ({
    ...entry, mustPickModule: true, includeGeneralQuestions: true,
  })));
});

test("loads complete ruleset metadata and silently skips invalid or incomplete metadata", async (t) => {
  const root = await createProject(t);
  await writeFile(join(root, "config", "gdw", "modules.jsonc"), catalog);
  const rulesPath = join(root, "config", "gdw", "branch-rules.jsonc");
  const metadata = { name: "Example Rules", version: "Revision blue", date: "December 2026", author: "Manne" };
  await writeFile(rulesPath, JSON.stringify({ ...rules, rulesetMetadata: metadata }));
  assert.deepEqual((await loadProjectConfiguration(root, "0.1.5")).rulesetMetadata, metadata);

  for (const rulesetMetadata of [undefined, null, [], "Example Rules", {}, { ...metadata, author: undefined },
    { ...metadata, version: 12 }, { ...metadata, date: " \t" }]) {
    await writeFile(rulesPath, JSON.stringify({ ...rules, rulesetMetadata }));
    assert.equal((await loadProjectConfiguration(root, "0.1.5")).rulesetMetadata, undefined);
  }
});

test("reports the exact missing file without falling back to bundled examples", async (t) => {
  const root = await createProject(t);
  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), { file: "config/gdw/branch-rules.jsonc", problem: "missing" });

  await writeFile(join(root, "config", "gdw", "branch-rules.jsonc"), JSON.stringify(rules));
  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), { file: "config/gdw/modules.jsonc", problem: "missing" });
});

test("distinguishes malformed JSON from invalid module references", async (t) => {
  const root = await createProject(t);
  const rulesFile = join(root, "config", "gdw", "branch-rules.jsonc");
  await writeFile(join(root, "config", "gdw", "modules.jsonc"), catalog);
  await writeFile(rulesFile, "{");
  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), {
    file: "config/gdw/branch-rules.jsonc", problem: "invalid-json",
  });

  await writeFile(rulesFile, JSON.stringify(rules).replace('"dispatch"', '"warehouse"'));
  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), {
    file: "config/gdw/branch-rules.jsonc", problem: "invalid",
    message: /unknown module "warehouse"/,
  });
});

test("rejects a configuration directory link pointing outside the repository", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "gdw-config-link-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = join(temp, "project");
  const outside = join(temp, "outside");
  await mkdir(root);
  await mkdir(join(outside, "gdw"), { recursive: true });
  await writeFile(join(outside, "gdw", "modules.jsonc"), catalog);
  await writeFile(join(outside, "gdw", "branch-rules.jsonc"), JSON.stringify(rules));
  await symlink(outside, join(root, "config"), process.platform === "win32" ? "junction" : "dir");

  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), {
    file: "config/gdw/branch-rules.jsonc", problem: "unreadable",
  });
});

test("validates branch prefixes and preserves their configured order", () => {
  const fix = { prefix: "fix/", label: "Fix a bug", description: "Repair a defect." };
  const docs = { prefix: "docs/", label: "Update documentation", description: "Update a guide." };
  assert.deepEqual(parseBranchPrefixes({ branchPrefixes: [fix, docs] }), [fix, docs].map((entry) => ({
    ...entry, mustPickModule: true, includeGeneralQuestions: true,
  })));
  assert.equal(parseBranchPrefixes({}), undefined);
  assert.deepEqual(parseBranchPrefixes({ branchPrefixes: [
    { ...fix, mustPickModule: false }, { ...docs, includeGeneralQuestions: false },
  ] }), [
    { ...fix, mustPickModule: false, includeGeneralQuestions: true },
    { ...docs, mustPickModule: true, includeGeneralQuestions: false },
  ]);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [{ ...fix, mustPickModule: "false" }] }),
    /mustPickModule must be a boolean/);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [{ ...docs, includeGeneralQuestions: null }] }),
    /includeGeneralQuestions must be a boolean/);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [] }), /at least one/);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [fix, fix] }), /duplicate ID/);
  assert.throws(() => parseBranchPrefixes({ branchPrefixes: [{ ...fix, prefix: "fix//" }] }), /ending in/);
});

test("the module catalog rejects invalid JSONC", async (t) => {
  const root = await createProject(t);
  await writeFile(join(root, "config", "gdw", "branch-rules.jsonc"), JSON.stringify(rules));
  await writeFile(join(root, "config", "gdw", "modules.jsonc"), "// A comment\n{");
  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), {
    file: "config/gdw/modules.jsonc", problem: "invalid-json",
  });
});

test("requiredGdwVersion uses npm ranges and standard prerelease matching", async (t) => {
  const root = await createProject(t);
  const rulesFile = join(root, "config", "gdw", "branch-rules.jsonc");
  await writeFile(join(root, "config", "gdw", "modules.jsonc"), catalog);
  await writeFile(rulesFile, JSON.stringify({ ...rules, requiredGdwVersion: ">=1.2.0 <2.0.0" }));
  for (const installed of ["1.2.0", "1.10.0"]) {
    assert.equal((await loadProjectConfiguration(root, installed)).guidePath, rules.guidePath);
  }
  for (const [installed, tooOld] of [["1.1.9", true], ["2.0.0", false], ["1.3.0-beta.1", false]] as const) {
    await assert.rejects(loadProjectConfiguration(root, installed), {
      name: "Error", installed, required: ">=1.2.0 <2.0.0", tooOld,
    });
  }
  await writeFile(rulesFile, JSON.stringify({ ...rules, requiredGdwVersion: ">=1.3.0-beta.1 <2.0.0" }));
  await loadProjectConfiguration(root, "1.3.0-beta.2");
});

test("validates the version requirement before interpreting the rest of the configuration", async (t) => {
  const root = await createProject(t);
  const file = "config/gdw/branch-rules.jsonc";
  for (const requiredGdwVersion of ["", "  ", 42, null, [], "not-semver"]) {
    await writeFile(join(root, file), JSON.stringify({ requiredGdwVersion, branchPrefixes: false }));
    await assert.rejects(loadProjectConfiguration(root, "0.1.5"), {
      file, problem: "invalid-version-range", message: /requiredGdwVersion/,
    });
  }
  await writeFile(join(root, file), JSON.stringify({ requiredGdwVersion: ">=0.2.0", branchPrefixes: false }));
  await assert.rejects(loadProjectConfiguration(root, "0.1.5"), {
    file, installed: "0.1.5", required: ">=0.2.0", tooOld: true,
  });
});
