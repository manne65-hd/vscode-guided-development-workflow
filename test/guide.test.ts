import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parse, type ParseError } from "jsonc-parser";
import { parseModuleCatalog, parseQuestionnaire } from "../src/configuration.js";
import { generateGuide, questionsForModule } from "../src/index.js";

function fixture(name: string): string {
  return readFileSync(join("test", "fixtures", name), "utf8");
}

type RulesFixture = { generalQuestions: { id: string }[]; moduleQuestions: { id: string; modules?: string[] }[] };

function parseFixture(text: string) {
  const errors: ParseError[] = [];
  const rules = parse(text, errors, { allowTrailingComma: true });
  assert.deepEqual(errors, []);
  return rules;
}

function rulesFixture(text = fixture("branch-rules.jsonc")): RulesFixture {
  return parseFixture(text);
}

const modules = parseModuleCatalog(parseFixture(fixture("modules.jsonc")));
const questions = parseQuestionnaire(rulesFixture(), modules);
const answers = new Map([
  ["apiImpact", "compatible"],
  ["schemaChange", "yes"],
  ["existingData", "no"],
  ["referenceRequirement", "optional"],
]);

function contextFor(moduleId: string) {
  const module = modules.get(moduleId);
  assert.ok(module);
  return {
    title: "Capture a supplier delivery note reference",
    summary: "Allow staff to record an optional supplier delivery note reference when creating a goods receipt.",
    module,
    git: {
      baseBranch: "main",
      baseCommit: "d34db33",
      updateOutcome: "Already up to date",
      branchName: "feature/receiving-delivery-note-reference",
    },
  };
}

test("complete ruleset metadata adds a separated italic footer with literal values", () => {
  const rulesetMetadata = { name: "Example *Rules*", version: "1.2", date: "2026-12-14", author: "Manne\nHoffmann" };
  const guide = generateGuide({ title: "Test", rulesetMetadata }, [], new Map());
  assert.equal(guide, "# Test\n\n---\n\n*Created using Example \\*Rules\\* (1.2), dated 2026-12-14, authored by Manne Hoffmann.*\n");
  assert.equal(generateGuide({ title: "Test" }, [], new Map()), "# Test\n");
});

test("receiving guide includes a schema migration and no backfill", () => {
  assert.deepEqual(
    questionsForModule(questions, "receiving").map(({ id }) => id),
    ["apiImpact", "schemaChange", "existingData", "referenceRequirement"],
  );
  const expected = fixture("BRANCH_GUIDE.md").replace(/\r\n/g, "\n");
  assert.equal(generateGuide(contextFor("receiving"), questions, answers), expected);
});

test("inventory receives general and parent questions", () => {
  assert.deepEqual(
    questionsForModule(questions, "inventory").map(({ id }) => id),
    ["apiImpact", "schemaChange", "existingData", "stockTotals"],
  );
  const inventoryAnswers = new Map(answers);
  inventoryAnswers.delete("referenceRequirement");
  inventoryAnswers.set("stockTotals", "no");
  const guide = generateGuide({
    ...contextFor("inventory"),
    title: "Display stock levels",
    summary: "Show stock levels in the inventory list.",
    git: undefined,
  }, questions, inventoryAnswers);
  assert.doesNotMatch(guide, /delivery note reference|Base update:|Branch:/i);
});

test("uncertain API impact replaces compatibility guidance", () => {
  const uncertainAnswers = new Map(answers).set("apiImpact", "uncertain");
  const guide = generateGuide(contextFor("receiving"), questions, uncertainAnswers);
  assert.match(guide, /Identify affected endpoints and consumers/);
  assert.doesNotMatch(guide, /Preserve existing field names|An existing request without/i);
});

test("configuration identifies an unknown module and its question", () => {
  const invalid = fixture("branch-rules.jsonc").replace('"receiving"', '"recieving"');
  assert.throws(
    () => parseQuestionnaire(rulesFixture(invalid), modules),
    /Question "referenceRequirement" references unknown module "recieving"/,
  );
});

test("moduleQuestions is required and may be empty; the old key is ignored", () => {
  const { generalQuestions, moduleQuestions } = rulesFixture();

  assert.throws(() => parseQuestionnaire({ questions: moduleQuestions }, modules),
    /Questionnaire\.moduleQuestions must be an array/);
  assert.throws(() => parseQuestionnaire({ moduleQuestions: null }, modules),
    /Questionnaire\.moduleQuestions must be an array/);
  assert.throws(() => parseQuestionnaire({ generalQuestions: null, moduleQuestions: [] }, modules),
    /Questionnaire\.generalQuestions must be an array/);
  assert.deepEqual(parseQuestionnaire({ moduleQuestions: [], questions: moduleQuestions }, modules), []);
  assert.deepEqual(
    parseQuestionnaire({ generalQuestions, moduleQuestions: [], questions: false }, modules).map(({ id }) => id),
    generalQuestions.map(({ id }) => id),
  );
  assert.deepEqual(
    parseQuestionnaire({ moduleQuestions }, modules).map(({ id }) => id),
    moduleQuestions.map(({ id }) => id),
  );
});

test("split questionnaires reject duplicate question IDs across both groups", () => {
  const rules = rulesFixture();
  rules.moduleQuestions[0].id = rules.generalQuestions[0].id;

  assert.throws(() => parseQuestionnaire(rules, modules), /duplicate ID "apiImpact"/);
});

test("split questionnaires reject questions in the wrong group", () => {
  const rules = rulesFixture();
  const scoped = rules.moduleQuestions[0];
  const general = rules.generalQuestions[0];

  assert.throws(
    () => parseQuestionnaire({ generalQuestions: [scoped], moduleQuestions: [] }, modules),
    /General question "referenceRequirement" must not specify modules/,
  );
  assert.throws(
    () => parseQuestionnaire({ generalQuestions: [], moduleQuestions: [general] }, modules),
    /Module question "apiImpact" must specify at least one module/,
  );
});

test("submodules add scoped questions in order and appear in the guide", () => {
  const item = { name: "Stock movements", description: "Track changes" };
  const catalog = parseModuleCatalog({
    inventory: { ...item, submodules: { movements: item, counts: item } },
  });
  const question = (id: string, modules?: string[]) => ({
    id, prompt: id, modules, options: [{ id: "yes", label: "Yes", checklist: [id] }],
  });
  const rules = parseQuestionnaire({
    generalQuestions: [question("general")],
    moduleQuestions: [
      question("child", ["inventory/movements"]),
      question("shared", ["inventory", "inventory/movements"]),
      question("parent", ["inventory"]),
      question("sibling", ["inventory/counts"]),
    ],
  }, catalog);

  const ids = ["general", "shared", "parent", "child"];
  assert.deepEqual(questionsForModule(rules, "inventory/movements", "inventory")
    .map(({ id }) => id), ids);
  const guide = generateGuide({
    title: "Record stock movements",
    module: { id: "inventory/movements", name: "Inventory / Stock movements", parentId: "inventory" },
  }, rules, new Map(ids.map((id) => [id, "yes"])));
  assert.match(guide, /inventory\/movements/);
  assert.deepEqual([...guide.matchAll(/^- \[ \] (.+)$/gm)].map((match) => match[1]), ids);
  assert.throws(() => parseQuestionnaire({
    moduleQuestions: [question("unknown", ["inventory/missing"])],
  }, catalog), /references unknown module/);
  assert.throws(() => parseModuleCatalog({
    inventory: { ...item, submodules: { counts: { ...item, submodules: {} } } },
  }), /cannot define another level/);
});

test("JSONC fixtures produce a guide with general, inventory and movement questions", () => {
  const submodule = modules.get("inventory")?.submodules?.find(({ id }) => id === "movements");
  assert.ok(submodule);
  const module = { id: `inventory/${submodule.id}`, name: submodule.name, parentId: "inventory" };
  assert.deepEqual(
    questionsForModule(questions, module.id, module.parentId).map(({ id }) => id),
    ["apiImpact", "schemaChange", "existingData", "stockTotals", "movementCorrection"],
  );

  const guide = generateGuide({ title: "Record stock movements", module }, questions,
    new Map(answers).set("stockTotals", "yes").set("movementCorrection", "yes"));
  assert.match(guide, /inventory\/movements/);
  assert.match(guide, /Verify the totals after a stock adjustment\.[\s\S]*Verify corrections on a synthetic stock movement\./);
});

test("prefix questions match exact refs and feed the guide before module questions", () => {
  const rules = rulesFixture();
  const question = {
    id: "regression", prompt: "Is a regression test needed?", prefixes: ["fix/", "hotfix/"],
    options: [{ id: "yes", label: "Yes", checklist: ["Add regression coverage."] }],
  };
  const parseWith = (value: unknown) =>
    parseQuestionnaire({ ...rules, branchPrefixQuestions: [value] }, modules);
  const questions = parseWith(question);

  for (const prefix of ["fix/", "hotfix/"]) {
    assert.deepEqual(
      questionsForModule(questions, "receiving", undefined, prefix).map(({ id }) => id),
      ["apiImpact", "schemaChange", "existingData", "regression", "referenceRequirement"],
    );
  }
  assert.equal(questionsForModule(questions, "receiving", undefined, "docs/")
    .some(({ id }) => id === "regression"), false);
  const guide = generateGuide({ ...contextFor("receiving"), prefix: "fix/" },
    questions, new Map(answers).set("regression", "yes"));
  assert.match(guide, /Is a regression test needed\? — Yes/);
  assert.ok(guide.indexOf("Add regression coverage.") < guide.indexOf("Verify that a receipt can be saved"));
  assert.throws(() => parseWith({ ...question, prefixes: [] }), /at least one prefix/);
  assert.throws(() => parseWith({ ...question, prefixes: ["fix"] }), /unknown branch prefix "fix"/);
  assert.throws(() => parseWith({ ...question, modules: ["receiving"] }), /omit modules/);
  assert.throws(() => parseWith({ ...question, id: "referenceRequirement" }), /duplicate ID/);
});

test("prefix questions can use the implicit feature prefix without module questions", () => {
  const question = { id: "scope", prompt: "Extend scope?", options: [{ id: "yes", label: "Yes" }] };
  const rules = { moduleQuestions: [], branchPrefixQuestions: [{ ...question, prefixes: ["feature/"] }] };
  assert.deepEqual(questionsForModule(parseQuestionnaire(rules, modules), "receiving", undefined, "feature/")
    .map(({ id }) => id), ["scope"]);
  assert.throws(() => parseQuestionnaire({
    ...rules, branchPrefixQuestions: [{ ...question, prefixes: ["docs/"] }],
  }, modules), /unknown branch prefix "docs\/"/);
});

test("guides can contain only prefix answers and omit the module line", () => {
  const config = rulesFixture();
  const question = { id: "docCheck", prompt: "Check examples?", prefixes: ["docs/"],
    options: [{ id: "yes", label: "Yes", checklist: ["Run the examples."] }] };
  const questions = parseQuestionnaire({ ...config, branchPrefixQuestions: [question] }, modules);
  const title = "Update examples";
  const guide = generateGuide({ ...contextFor("receiving"), module: undefined,
    title, prefix: "docs/", includeGeneralQuestions: false }, questions, new Map([["docCheck", "yes"]]));
  assert.match(guide, /Check examples\? — Yes/);
  assert.match(guide, /Run the examples/);
  assert.doesNotMatch(guide, /Module:|How does this task affect the API/);
});
