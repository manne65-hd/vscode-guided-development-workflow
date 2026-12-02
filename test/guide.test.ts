import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parseModuleCatalog, parseQuestionnaire } from "../src/configuration.js";
import { generateGuide, questionsForModule } from "../src/index.js";

function fixture(name: string): string {
  return readFileSync(join("test", "fixtures", name), "utf8");
}

const modules = parseModuleCatalog(JSON.parse(fixture("modules.json")));
const questions = parseQuestionnaire(JSON.parse(fixture("branch-rules.json")), modules);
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

test("receiving guide includes a schema migration and no backfill", () => {
  assert.equal(questionsForModule(questions, "receiving").length, 4);
  const expected = fixture("BRANCH_GUIDE.md").replace(/\r\n/g, "\n");
  assert.equal(generateGuide(contextFor("receiving"), questions, answers), expected);
});

test("inventory receives only general questions", () => {
  assert.deepEqual(
    questionsForModule(questions, "inventory").map(({ id }) => id),
    ["apiImpact", "schemaChange", "existingData"],
  );
  const inventoryAnswers = new Map(answers);
  inventoryAnswers.delete("referenceRequirement");
  const guide = generateGuide({
    ...contextFor("inventory"),
    title: "Display stock levels",
    summary: "Show stock levels in the inventory list.",
    git: undefined,
  }, questions, inventoryAnswers);
  assert.doesNotMatch(guide, /delivery note reference|Base update:|Feature branch:/i);
});

test("uncertain API impact replaces compatibility guidance", () => {
  const uncertainAnswers = new Map(answers).set("apiImpact", "uncertain");
  const guide = generateGuide(contextFor("receiving"), questions, uncertainAnswers);
  assert.match(guide, /Identify affected endpoints and consumers/);
  assert.doesNotMatch(guide, /Preserve existing field names|An existing request without/i);
});

test("configuration identifies an unknown module and its question", () => {
  const invalid = fixture("branch-rules.json").replace('"receiving"', '"recieving"');
  assert.throws(
    () => parseQuestionnaire(JSON.parse(invalid), modules),
    /Question "referenceRequirement" references unknown module "recieving"/,
  );
});
