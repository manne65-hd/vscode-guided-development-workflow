import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import { test } from "node:test";

test("a visible warning does not prevent a new GDW run after correcting the base", { timeout: 2_000 }, async () => {
  let command: (() => Promise<void>) | undefined;
  let baseProblem: "not-main" | undefined = "not-main";
  const warnings: string[] = [];
  let reviews = 0;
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
    workspace: { isTrusted: true, workspaceFolders: [{ uri: root }] },
    window: {
      createOutputChannel: () => output,
      showWarningMessage(message: string) {
        warnings.push(message);
        return new Promise<undefined>(() => {});
      },
      showQuickPick() {
        reviews++;
        return Promise.resolve(undefined);
      },
    },
  };
  const dependencies: Record<string, unknown> = {
    vscode,
    "./feature-branch.js": {
      inspectFeatureBase: async () => baseProblem ? { problem: baseProblem } : { commit: "sample-commit" },
    },
    "./git-status.js": {
      gitStatusArgs: [], remoteMainArgs: [],
      readGitStatus: async () => ({ stdout: "", stderr: "" }),
    },
    "./save-guide.js": { hasGitRootMarker: async () => true },
  };
  const extensionPath = require.resolve("../src/extension.js");
  const exports: { activate?: (context: { subscriptions: unknown[] }) => void } = {};
  const requireExtensionDependency = createRequire(extensionPath);
  const loadExtension = compileFunction(readFileSync(extensionPath, "utf8"), ["exports", "require"]);
  loadExtension(exports, (id: string) => dependencies[id] ?? requireExtensionDependency(id));
  exports.activate?.({ subscriptions: [] });
  assert.ok(command);

  await command();
  assert.deepEqual(warnings, ["Switch to main before creating a feature branch."]);

  baseProblem = undefined;
  await command();
  assert.equal(reviews, 1);
  assert.equal(warnings.length, 1);
});
