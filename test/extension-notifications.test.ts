import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import { test } from "node:test";

test("a visible warning does not prevent a new GDW run after correcting the base", { timeout: 2_000 }, async () => {
  let command: (() => Promise<void>) | undefined;
  let baseProblem: "not-main" | "dirty" | undefined = "not-main";
  let branch: string | undefined;
  let confirmSwitch = false;
  let switches = 0;
  let offers = 0;
  const warnings: string[] = [];
  let reviews = 0;
  let continueReview = false;
  let useWebview = false;
  let enforceVersion = false;
  const errors: string[] = [];
  const offeredPrefixes: string[] = [];
  let moduleOptions: string[] = [];
  let selectSkip = false;
  const root = { scheme: "file", fsPath: "/sample" };
  const output = { appendLine() {}, append() {}, show() {} };
  const vscode = {
    commands: {
      registerCommand(_id: string, handler: () => Promise<void>) {
        command = handler;
        return { dispose() {} };
      },
    },
    l10n: { t: (message: string) => message },
    workspace: {
      isTrusted: true, workspaceFolders: [{ uri: root }], textDocuments: [],
      getConfiguration: () => ({ get: () => useWebview }),
    },
    window: {
      showErrorMessage(message: string) { errors.push(message); },
      createOutputChannel: () => output,
      showWarningMessage(message: string) {
        warnings.push(message);
        return new Promise<undefined>(() => {});
      },
      async showInformationMessage(_message: string, _options?: unknown, action?: string) {
        if (action) {
          offers++;
        }
        return confirmSwitch ? action : undefined;
      },
      async showQuickPick(items: { label?: string; module?: unknown; settings?: { prefix: string } }[], options?: { title?: string }) {
        if (options?.title === "GDW: Choose a module") {
          moduleOptions = items.map((item) => item.label ?? "");
          return selectSkip ? items.find((item) => item.module === null) : undefined;
        }
        if (items[0]?.settings) {
          offeredPrefixes.push(...items.map((item) => item.settings?.prefix ?? ""));
          return undefined;
        }
        reviews++;
        return continueReview ? items[0] : undefined;
      },
    },
  };
  const { GdwVersionMismatchError } = await import("../src/configuration.js");
  const dependencies: Record<string, unknown> = {
    vscode,
    "./configuration.js": {
      defaultBranchPrefix: "feature/",
      GdwVersionMismatchError,
      loadProjectConfiguration: async (_root: string, version: string) => {
        assert.equal(version, "0.1.5");
        if (enforceVersion) throw new GdwVersionMismatchError("config/gdw/branch-rules.jsonc", version, ">=0.2.0", true);
        return {
          branchPrefixes: [
            { prefix: "fix/", label: "Fix", description: "Repair a defect." },
            { prefix: "docs/", label: "Docs", description: "Update a guide." },
          ],
        };
      },
    },
    "./feature-branch.js": {
      inspectFeatureBase: async () => baseProblem ? { problem: baseProblem, branch } : { commit: "sample-commit" },
      switchToMainArgs: ["switch", "main"],
      switchToMain: async () => { switches++; },
    },
    "./git-status.js": {
      gitStatusArgs: [], remoteMainArgs: [],
      readGitStatus: async () => ({ stdout: "", stderr: "" }),
    },
    "./save-guide.js": { hasGitRootMarker: async () => true },
  };
  const extensionPath = require.resolve("../src/extension.js");
  const exports: { activate?: (context: { subscriptions: unknown[]; extension: { packageJSON: { version: string } } }) => void } = {};
  const requireExtensionDependency = createRequire(extensionPath);
  const loadExtension = compileFunction(readFileSync(extensionPath, "utf8"), ["exports", "require"]);
  const uiPath = requireExtensionDependency.resolve("./quick-pick-ui.js");
  const loadUi = compileFunction(readFileSync(uiPath, "utf8"), ["exports", "require"]);
  const quickPickUi = {} as typeof import("../src/quick-pick-ui.js");
  loadUi(quickPickUi, (id: string) => dependencies[id] ?? requireExtensionDependency(id));
  dependencies["./quick-pick-ui.js"] = quickPickUi;
  loadExtension(exports, (id: string) => dependencies[id] ?? requireExtensionDependency(id));
  exports.activate?.({ subscriptions: [], extension: { packageJSON: { version: "0.1.5" } } });
  assert.ok(command);

  await command();
  assert.deepEqual(warnings, ["Switch to main before creating a branch."]);

  baseProblem = undefined;
  await command();
  assert.equal(reviews, 1);
  assert.equal(warnings.length, 1);

  continueReview = true;
  await command();
  assert.deepEqual(offeredPrefixes, ["fix/", "docs/"]);

  branch = "feature/example";
  baseProblem = "dirty";
  await command();
  assert.match(warnings.at(-1) ?? "", /uncommitted changes/);
  assert.equal(offers, 0);

  baseProblem = "not-main";
  await command();
  assert.equal(offers, 1);
  assert.equal(switches, 0);

  confirmSwitch = true;
  await command();
  assert.equal(offers, 2);
  assert.equal(switches, 1);

  baseProblem = undefined;
  enforceVersion = true;
  await command();
  useWebview = true;
  await command();
  assert.equal(errors.length, 2);
  assert.ok(errors.every((message) => message.includes("Update GDW to a compatible version")));
  assert.deepEqual(offeredPrefixes, ["fix/", "docs/"]);

  const modules = new Map([["inventory", { id: "inventory", name: "Inventory", description: "Track stock." }]]);
  assert.equal(await quickPickUi.selectModule(modules, true), undefined);
  assert.deepEqual(moduleOptions, ["Inventory"]);
  assert.equal(await quickPickUi.selectModule(modules, false), undefined);
  assert.deepEqual(moduleOptions, ["Inventory", "Continue without specifying a module"]);
  selectSkip = true;
  assert.equal(await quickPickUi.selectModule(modules, false), null);
});
