import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import { test } from "node:test";
import { parse } from "jsonc-parser";
import { parseBranchPrefixes, parseModuleCatalog, parseQuestionnaire } from "../src/configuration.js";
import { buildWebviewForm, validateWebviewSubmission } from "../src/webview-form.js";

const modules = parseModuleCatalog(parse(readFileSync("test/fixtures/modules.jsonc", "utf8")));
const rules: unknown = parse(readFileSync("test/fixtures/branch-rules.jsonc", "utf8"));
const questions = parseQuestionnaire(rules, modules);
const form = buildWebviewForm({ modules, questions, branchPrefixes: parseBranchPrefixes(rules) });

const input = {
  prefix: "hotfix/",
  moduleId: "inventory",
  submoduleId: "movements",
  title: "  Correct stock totals  ",
  answers: ["none", "no", "no", "yes", "yes"],
};

test("the Webview offers parent questions before the selected submodule's questions", () => {
  const inventory = form.modules.find(({ id }) => id === "inventory");
  const movements = inventory?.submodules.find(({ id }) => id === "movements");
  assert.deepEqual(movements?.questions.map(({ id }) => id), [
    "apiImpact", "schemaChange", "existingData", "stockTotals", "movementCorrection",
  ]);

  const result = validateWebviewSubmission(form, input);
  assert.equal(result?.prefix, "hotfix/");
  assert.equal(result?.title, "Correct stock totals");
  assert.deepEqual(result?.guideModule, {
    id: "inventory/movements", name: "Inventory / Stock movements", parentId: "inventory",
  });
  assert.equal(result?.answers.get("movementCorrection"), "yes");
  assert.equal(result?.answers.has("countDiscrepancies"), false);
});

test("the Webview validates module, prefix and answers before preparing a branch", () => {
  for (const invalid of [
    { ...input, submoduleId: "" },
    { ...input, submoduleId: "missing" },
    { ...input, moduleId: "missing" },
    { ...input, prefix: "missing/" },
    { ...input, title: "  " },
    { ...input, answers: ["none"] },
    { ...input, answers: ["none", "no", "no", "no", "missing"] },
  ]) {
    assert.equal(validateWebviewSubmission(form, invalid), undefined);
  }
  const fallback = buildWebviewForm({ modules, questions, branchPrefixes: undefined });
  const result = validateWebviewSubmission(fallback, {
    ...input, prefix: "feature/", moduleId: "receiving", submoduleId: "",
    answers: ["none", "no", "no", "optional"],
  });
  assert.equal(result?.guideModule.id, "receiving");
  assert.equal(result?.answers.get("referenceRequirement"), "optional");
});

test("the Webview rejects invalid messages and closing it cancels the form", { timeout: 2_000 }, async () => {
  let receive: (message: unknown) => Promise<void> = async () => {};
  let dispose: () => void = () => {};
  let removed = false;
  const responses: unknown[] = [];
  const webview = {
    html: "",
    onDidReceiveMessage(handler: typeof receive) {
      receive = handler;
      return { dispose() { removed = true; } };
    },
    postMessage(message: unknown) { responses.push(message); },
  };
  const vscode = {
    l10n: { t: (message: string) => message },
    ViewColumn: { One: 1 },
    window: {
      createWebviewPanel: () => ({
        webview,
        onDidDispose(handler: typeof dispose) {
          dispose = handler;
          return { dispose() {} };
        },
        dispose: () => dispose(),
      }),
    },
  };
  const uiPath = require.resolve("../src/webview-ui.js");
  const load = compileFunction(readFileSync(uiPath, "utf8"), ["exports", "require"]);
  const exports = {} as typeof import("../src/webview-ui.js");
  const requireDependency = createRequire(uiPath);
  load(exports, (id: string) => id === "vscode" ? vscode : requireDependency(id));

  const unsafeText = "</script><script>unexpected</script>";
  const checked: string[] = [];
  const review = {
    baseCommit: "sample-commit",
    target: ".branch-guides/BRANCH_GUIDE.md",
    replaceGuide: true,
    checkBranchName: async (name: string) => {
      checked.push(name);
      return name.endsWith("/taken") ? "Branch already exists" : undefined;
    },
  };
  const pending = exports.showWebviewForm({
    ...form, modules: form.modules.map((module) => ({ ...module, name: unsafeText })),
  }, review);
  const client = webview.html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(client);
  assert.doesNotThrow(() => compileFunction(client));
  assert.equal(webview.html.includes(unsafeText), false);

  await receive({ type: "submit", ...input, moduleId: "unknown" });
  assert.deepEqual(responses, [{ type: "invalid" }]);
  await receive({ type: "submit", ...input });
  assert.equal(removed, false);
  assert.deepEqual(responses.at(-1), {
    type: "review", prefix: "hotfix/", suffix: "inventory/movements/correct-stock-totals",
  });
  assert.match(webview.html, /sample-commit/);
  assert.match(webview.html, /The existing guide will be replaced/);
  dispose();
  assert.equal(await pending, undefined);
  assert.deepEqual(checked, []);
  assert.equal(removed, true);

  const valid = exports.showWebviewForm(form, review);
  await receive({ type: "submit", ...input });
  await receive({ type: "confirm", suffix: "taken" });
  assert.deepEqual(responses.at(-1), { type: "branch-error", message: "Branch already exists" });
  await receive({ type: "back" });
  await receive({ type: "confirm", suffix: "unexpected" });
  await receive({ type: "submit", ...input });
  await receive({ type: "confirm", suffix: "inventory/movements/corrected-name" });
  const result = await valid;
  assert.equal(result?.guideModule.id, "inventory/movements");
  assert.equal(result?.branchName, "hotfix/inventory/movements/corrected-name");
  assert.deepEqual(checked, ["hotfix/taken", "hotfix/inventory/movements/corrected-name"]);
});
