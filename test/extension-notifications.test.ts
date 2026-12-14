import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import { test } from "node:test";

test("the manifest defaults to Webview and keeps interface selection in user settings", () => {
  const manifest = JSON.parse(readFileSync(join(__dirname, "../../package.json"), "utf8"));
  const setting = manifest.contributes.configuration.properties["gdw.useWebview"];
  assert.equal(setting.default, true);
  assert.equal(setting.scope, "application");
});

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
  let useWebview: boolean | undefined = false;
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
      getConfiguration: () => ({ get: (_key: string, fallback: boolean) => useWebview ?? fallback }),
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
  const previousReviews = reviews;
  await command();
  assert.equal(reviews, previousReviews + 1, "explicit false opens the Quick Pick review");
  useWebview = undefined;
  await command();
  assert.equal(reviews, previousReviews + 1, "the Webview path skips the Quick Pick review by default");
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

test("branch preparation uses the configured archive layout and stops on a directory collision", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "gdw-archive-workflow-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const git = promisify(execFile);

  for (const [scenario, createBranchDirectory] of [
    ["default", undefined], ["disabled", false], ["directory", true],
    ["collision", true], ["collision with documents", true], ["flat archive write failure", false],
  ] as const) {
    await t.test(scenario, async () => {
      const root = join(temp, scenario);
      const remote = join(temp, `${scenario}.git`);
      await git("git", ["init", "--bare", "--initial-branch=main", remote], { cwd: temp });
      await git("git", ["clone", remote, root], { cwd: temp });
      const runGit = (args: string[]) => git("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: root });
      const guidePath = "local-guide/ACTIVE.md";
      const archiveParent = join(root, ".branch-history", "open", "feature");
      const archiveStem = "inventory--final-name_2026-12-14_05-30";
      await mkdir(join(root, "config", "gdw"), { recursive: true });
      await writeFile(join(root, ".gitignore"), "/local-guide/\n");
      await writeFile(join(root, "config", "gdw", "modules.jsonc"), JSON.stringify({
        inventory: { name: "Inventory", description: "Track stock." },
      }));
      await writeFile(join(root, "config", "gdw", "branch-rules.jsonc"), JSON.stringify({
        guidePath, moduleQuestions: [], createBranchDirectory,
        rulesetMetadata: scenario === "directory"
          ? { name: "Example Rules", version: "1.2", date: "2026-12-14", author: "Manne" }
          : undefined,
      }));
      if (scenario.startsWith("collision")) {
        await mkdir(join(archiveParent, archiveStem), { recursive: true });
      }
      if (scenario === "flat archive write failure") {
        await mkdir(join(archiveParent, archiveStem + ".md"), { recursive: true });
      }
      if (scenario === "collision with documents") {
        const plan = join(archiveParent, archiveStem, "PLAN.md");
        await writeFile(plan, "# Existing plan");
        await runGit(["add", "--", plan]);
      }
      await runGit(["add", "--", ".gitignore", "config"]);
      await runGit(["-c", "user.name=GDW Test", "-c", "user.email=gdw@example.invalid",
        "-c", "commit.gpgSign=false", "commit", "-m", "Configure GDW"]);
      await runGit(["push", "origin", "main"]);
      await mkdir(join(root, "local-guide"));
      await writeFile(join(root, guidePath), "# Original guide");

      let command: (() => Promise<void>) | undefined;
      const warnings: string[] = [];
      const errors: string[] = [];
      const workspaceRoot = { scheme: "file", fsPath: root };
      const dependencies: Record<string, unknown> = {
        vscode: {
          commands: {
            registerCommand(_id: string, handler: () => Promise<void>) { command = handler; },
          },
          l10n: { t: (message: string, value: string) => message.replace("{0}", () => value) },
          workspace: {
            isTrusted: true, workspaceFolders: [{ uri: workspaceRoot }], textDocuments: [],
            getConfiguration: () => ({ get: () => false }),
          },
          window: { createOutputChannel: () => ({ appendLine() {}, append() {}, show() {} }) },
        },
        "./quick-pick-ui.js": {
          warn: (message: string) => warnings.push(message),
          error: (message: string) => errors.push(message),
          reviewGitStatus: async () => true,
          confirmPrepareNewGuide: async () => true,
          selectModule: async (modules: Map<string, unknown>) => modules.get("inventory"),
          inputTaskTitle: async () => "Original suggestion",
          inputBranchSuffix: async () => "inventory/final-name",
          confirmCreateBranch: async () => true,
          openGuide: async () => {},
        },
      };
      const extensionPath = require.resolve("../src/extension.js");
      const requireDependency = createRequire(extensionPath);
      const loadExtension = compileFunction(readFileSync(extensionPath, "utf8"), ["exports", "require", "Date"]);
      const extension = {} as typeof import("../src/extension.js");
      class FixedDate extends Date {
        constructor() { super("2026-12-14T05:30:59Z"); }
      }
      loadExtension(extension, (id: string) => dependencies[id] ?? requireDependency(id), FixedDate);
      extension.activate({ subscriptions: [], extension: { packageJSON: { version: "0.1.5" } } } as never);
      assert.ok(command);
      await command();

      assert.deepEqual(errors, []);
      const currentBranch = (await runGit(["branch", "--show-current"])).stdout.trim();
      const activeGuide = await readFile(join(root, guidePath), "utf8");
      if (scenario.startsWith("collision")) {
        assert.equal(currentBranch, "main");
        assert.equal((await runGit(["branch", "--list", "feature/inventory/final-name"])).stdout, "");
        assert.equal(activeGuide, "# Original guide");
        assert.deepEqual(await readdir(archiveParent), [archiveStem]);
        const directory = join(archiveParent, archiveStem);
        if (scenario === "collision with documents") {
          assert.deepEqual(await readdir(directory), ["PLAN.md"]);
          assert.equal(await readFile(join(directory, "PLAN.md"), "utf8"), "# Existing plan");
        } else {
          assert.deepEqual(await readdir(directory), []);
        }
        assert.equal(warnings.length, 1);
        assert.match(warnings[0], /archive directory already exists/);
        return;
      }

      assert.equal(currentBranch, "feature/inventory/final-name");
      assert.match(activeGuide, /^# Original suggestion/);
      if (scenario === "directory") {
        assert.ok(activeGuide.endsWith("\n\n---\n\n*Created using Example Rules (1.2), dated 2026-12-14, authored by Manne.*\n"));
      } else {
        assert.doesNotMatch(activeGuide, /Created using/);
      }
      if (scenario === "flat archive write failure") {
        assert.equal(warnings.length, 1);
        assert.match(warnings[0], /branch guide was saved, but GDW could not save the archive copy/);
        assert.deepEqual(await readdir(join(archiveParent, archiveStem + ".md")), []);
        return;
      }
      assert.deepEqual(warnings, []);
      const archive = createBranchDirectory ? join(archiveStem, "BRANCH_GUIDE.md") : archiveStem + ".md";
      assert.deepEqual(await readdir(archiveParent), [createBranchDirectory ? archiveStem : archive]);
      assert.equal(await readFile(join(archiveParent, archive), "utf8"), activeGuide);
    });
  }
});
