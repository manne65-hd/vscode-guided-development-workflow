import { rmdir } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import * as vscode from "vscode";
import { defaultBranchPrefix, defaultPrefixSettings, GdwVersionMismatchError, type BranchPrefix, loadProjectConfiguration, ProjectConfigurationError } from "./configuration.js";
import { checkFeatureBranchName, createFeatureBranch, featureBranchArgs, inspectFeatureBase, suggestBranchSuffix, switchToMain, switchToMainArgs, type BaseProblem } from "./feature-branch.js";
import { gitStatusArgs, readGitStatus, remoteMainArgs } from "./git-status.js";
import { generateGuide, questionsForModule } from "./index.js";
import { branchHistoryGuidePath } from "./guide-path.js";
import { ArchiveDirectoryExistsError, GuideAlreadyExistsError, GuideChangedError, hasGitRootMarker, inspectGuide, reserveArchiveDirectory, saveGuide } from "./save-guide.js";
import * as ui from "./quick-pick-ui.js";
import { buildWebviewForm, selectedModule } from "./webview-form.js";

const prepareBranchCommand = "gdw.prepareBranch";

async function localRepositoryRoot(rootMessage: string, trustMessage: string): Promise<vscode.Uri | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  const root = folders?.[0]?.uri;
  if (folders?.length !== 1 || root?.scheme !== "file") {
    ui.warn(rootMessage);
    return;
  }
  if (!vscode.workspace.isTrusted) {
    ui.warn(trustMessage);
    return;
  }
  if (!(await hasGitRootMarker(root.fsPath))) {
    ui.warn(rootMessage);
    return;
  }
  return root;
}

function baseProblemMessage(problem: BaseProblem): string {
  const messages: Record<BaseProblem, string> = {
    "wrong-root": vscode.l10n.t("Open the root of the local Git working tree before creating a branch."),
    "not-main": vscode.l10n.t("Switch to main before creating a branch."),
    "operation-in-progress": vscode.l10n.t("Finish the Git operation in progress before creating a branch."),
    dirty: vscode.l10n.t("The working tree has changes. Clean it before creating a branch."),
    "no-commit": vscode.l10n.t("Create an initial commit on main before creating a branch."),
    different: vscode.l10n.t("Local main and main on origin differ. Synchronize main before creating a branch."),
    unavailable: vscode.l10n.t("GDW could not verify main on origin. Check that origin is reachable and has a main branch."),
    "base-changed": vscode.l10n.t("The base changed while GDW was preparing the branch. Run GDW again."),
  };
  return messages[problem];
}

function hasUnsavedFiles(root: string): boolean {
  return vscode.workspace.textDocuments.some((document) => {
    if (!document.isDirty || document.uri.scheme !== "file") {
      return false;
    }
    const path = relative(root, document.uri.fsPath);
    return !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep);
  });
}

async function offerSwitchToMain(root: string, branch: string, output: vscode.OutputChannel): Promise<void> {
  const unsaved = vscode.l10n.t("Save or close unsaved files in this repository before switching to main.");
  if (hasUnsavedFiles(root)) {
    ui.warn(unsaved);
    return;
  }
  const answer = await ui.confirmSwitchToMain(branch);
  if (!answer) {
    return;
  }
  if (hasUnsavedFiles(root)) {
    ui.warn(unsaved);
    return;
  }

  try {
    const problem = await switchToMain(root, branch);
    if (problem) {
      ui.warn(baseProblemMessage(problem));
      return;
    }
    output.appendLine(`> git ${switchToMainArgs.join(" ")}`);
    const message = vscode.l10n.t("Switched to local main. Run GDW again to prepare a branch.");
    output.appendLine(message);
    ui.inform(message);
  } catch (error) {
    const message = vscode.l10n.t("GDW could not switch to main: {0}", error instanceof Error ? error.message : String(error));
    output.appendLine(message);
    ui.error(message);
  }
}

async function showGitStatus(root: vscode.Uri, output: vscode.OutputChannel): Promise<string | undefined> {
  output.appendLine(vscode.l10n.t("Repository: {0}", root.fsPath));
  output.appendLine(vscode.l10n.t("Shows the current branch and changes in the working tree."));
  output.appendLine(vscode.l10n.t("The branch tracking line in git status uses cached remote information."));
  output.appendLine(`> git ${gitStatusArgs.join(" ")}`);
  output.show(true);

  try {
    const { stdout, stderr } = await readGitStatus(root.fsPath);
    output.append(stdout);
    if (stderr) {
      output.append(stderr);
    }
    const base = await inspectFeatureBase(root.fsPath);
    if ("problem" in base) {
      if (base.problem === "not-main" && base.branch) {
        await offerSwitchToMain(root.fsPath, base.branch, output);
        return;
      }
      const message = base.problem === "dirty" && base.branch && base.branch !== "main"
        ? vscode.l10n.t("You are on {0} and have uncommitted changes. Review and resolve them before switching to main.", base.branch)
        : baseProblemMessage(base.problem);
      output.appendLine(message);
      output.appendLine("");
      ui.warn(message);
      return;
    }
    output.appendLine(`> git ${remoteMainArgs.join(" ")}`);
    output.appendLine(vscode.l10n.t("Local main and main on origin point to the same commit."));
    output.appendLine("");
    return base.commit;
  } catch (error) {
    const message = (error as NodeJS.ErrnoException).code === "ENOENT"
      ? vscode.l10n.t("GDW could not find Git. Install Git or make it available on PATH.")
      : vscode.l10n.t("GDW could not check Git status: {0}", error instanceof Error ? error.message : String(error));
    output.appendLine(message);
    output.appendLine("");
    ui.error(message);
  }
}

async function branchNameProblem(root: string, name: string): Promise<string | undefined> {
  const issue = await checkFeatureBranchName(root, name);
  if (issue) {
    return issue === "taken"
      ? vscode.l10n.t("That branch name conflicts with an existing local branch.")
      : vscode.l10n.t("Enter a valid Git branch name.");
  }
  try {
    branchHistoryGuidePath(name, new Date());
  } catch {
    return vscode.l10n.t("Choose a branch name that can be used as an archive filename.");
  }
}

async function chooseBranchName(root: string, prefix: string, suggested: string): Promise<string | undefined> {
  let value = suggested;
  while (true) {
    const suffix = await ui.inputBranchSuffix(prefix, value);
    if (suffix === undefined) {
      return undefined;
    }
    const name = prefix + suffix;
    const problem = await branchNameProblem(root, name);
    if (!problem) {
      return name;
    }
    ui.warn(problem);
    value = suffix;
  }
}

async function collectQuickPickTask(
  { modules, questions }: Awaited<ReturnType<typeof loadProjectConfiguration>>,
  { prefix, mustPickModule, includeGeneralQuestions }: Pick<BranchPrefix, "prefix" | "mustPickModule" | "includeGeneralQuestions">,
) {
  const module = await ui.selectModule(modules, mustPickModule);
  if (module === undefined) {
    return;
  }

  const child = module?.submodules?.length
    ? await ui.selectSubmodule(module, module.submodules)
    : undefined;
  if (module?.submodules?.length && !child) {
    return;
  }
  const guideModule = module ? selectedModule(module, child) : undefined;

  const title = await ui.inputTaskTitle();
  if (title === undefined) {
    return;
  }

  const answers = new Map<string, string>();
  for (const question of questionsForModule(questions, guideModule?.id, guideModule?.parentId, prefix, includeGeneralQuestions)) {
    const answer = await ui.selectAnswer(question);
    if (!answer) {
      return;
    }
    answers.set(question.id, answer);
  }

  return { prefix, includeGeneralQuestions, moduleId: module?.id, submoduleId: child?.id, guideModule, title, answers, branchName: undefined };
}

async function prepareFeatureBranch(output: vscode.OutputChannel, installedVersion: string): Promise<void> {
  const root = await localRepositoryRoot(
    vscode.l10n.t("Open exactly one local Git repository at its root to save a branch guide."),
    vscode.l10n.t("Trust this workspace before saving a branch guide."),
  );
  if (!root) {
    return;
  }

  const baseCommit = await showGitStatus(root, output);
  if (!baseCommit) {
    return;
  }
  const useWebview = vscode.workspace.getConfiguration("gdw").get("useWebview", false);
  if (!useWebview && !(await ui.reviewGitStatus())) {
    return;
  }

  const configuration = await loadProjectConfiguration(root.fsPath, installedVersion);
  const { guidePath, branchPrefixes, createBranchDirectory } = configuration;
  let prefixSettings = { prefix: defaultBranchPrefix, ...defaultPrefixSettings };
  if (!useWebview && branchPrefixes) {
    const task = await ui.selectPrefix(branchPrefixes);
    if (!task) {
      return;
    }
    prefixSettings = task;
  }
  const target = join(root.fsPath, guidePath);
  const existing = await inspectGuide(root.fsPath, guidePath);
  if (!useWebview && existing) {
    const action = await ui.confirmPrepareNewGuide(target);
    if (!action) {
      return;
    }
  }
  const task = useWebview
    ? await (await import("./webview-ui.js")).showWebviewForm(buildWebviewForm(configuration), {
        baseCommit, target, replaceGuide: existing !== undefined,
        checkBranchName: (name) => branchNameProblem(root.fsPath, name),
      })
    : await collectQuickPickTask(configuration, prefixSettings);
  if (!task) {
    return;
  }
  const { guideModule, title, answers } = task;
  let branchName = task.branchName;
  if (branchName === undefined) {
    const suffix = suggestBranchSuffix(task.moduleId, title, task.submoduleId);
    branchName = await chooseBranchName(root.fsPath, task.prefix, suffix);
    if (!branchName || !(await ui.confirmCreateBranch(branchName, baseCommit, target, existing !== undefined))) {
      return;
    }
  }

  const problem = await branchNameProblem(root.fsPath, branchName);
  if (problem) {
    ui.warn(problem);
    return;
  }

  const content = generateGuide({
    title,
    rulesetMetadata: configuration.rulesetMetadata,
    module: guideModule,
    prefix: task.prefix,
    includeGeneralQuestions: task.includeGeneralQuestions,
    git: { baseBranch: "main", baseCommit, updateOutcome: "Already up to date", branchName },
  }, configuration.questions, answers);

  const currentBase = await inspectFeatureBase(root.fsPath);
  if ("problem" in currentBase || currentBase.commit !== baseCommit) {
    ui.warn(baseProblemMessage(
      "problem" in currentBase ? currentBase.problem : "base-changed",
    ));
    return;
  }
  const archivePath = branchHistoryGuidePath(branchName, new Date(), createBranchDirectory);
  let archiveDirectory: string | undefined;
  if (createBranchDirectory) {
    try {
      archiveDirectory = await reserveArchiveDirectory(root.fsPath, archivePath);
    } catch (error) {
      if (!(error instanceof ArchiveDirectoryExistsError)) {
        throw error;
      }
      const message = vscode.l10n.t("The branch archive directory already exists: {0}. GDW did not create the branch.", error.message);
      output.appendLine(message);
      ui.warn(message);
      return;
    }
  }

  try {
    output.appendLine(`> git ${featureBranchArgs(branchName, baseCommit).join(" ")}`);
    await createFeatureBranch(root.fsPath, branchName, baseCommit);
  } catch (error) {
    if (archiveDirectory) {
      await rmdir(archiveDirectory).catch(() => undefined);
    }
    throw error;
  }

  let savedPath: string;
  try {
    savedPath = await saveGuide(root.fsPath, guidePath, content, existing);
  } catch (error) {
    if (archiveDirectory) {
      await rmdir(archiveDirectory).catch(() => undefined);
    }
    const reason = error instanceof GuideChangedError
      ? vscode.l10n.t("The branch guide at {0} changed while you were answering. GDW did not replace it.", target)
      : error instanceof GuideAlreadyExistsError
        ? vscode.l10n.t("A branch guide already exists. GDW kept the file at {0}.", target)
        : error instanceof Error ? error.message : String(error);
    const message = vscode.l10n.t("Branch {0} was created, but GDW could not save the guide: {1}", branchName, reason);
    output.appendLine(message);
    ui.error(message);
    return;
  }
  output.appendLine(vscode.l10n.t("Branch {0} was created and the guide was saved to {1}.", branchName, savedPath));

  try {
    const archivedPath = await saveGuide(root.fsPath, archivePath, content);
    output.appendLine(vscode.l10n.t("A copy of the branch guide was saved to {0}.", archivedPath));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = vscode.l10n.t("The branch guide was saved, but GDW could not save the archive copy: {0}", reason);
    output.appendLine(message);
    ui.warn(message);
  }

  try {
    await ui.openGuide(savedPath);
  } catch {
    ui.warn(vscode.l10n.t("Branch {0} was created and the guide was saved to {1}, but VS Code could not open it.", branchName, savedPath));
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("GDW");
  context.subscriptions.push(output);
  let busy = false;
  context.subscriptions.push(vscode.commands.registerCommand(prepareBranchCommand, async () => {
    if (busy) {
      ui.warn(vscode.l10n.t("GDW is already preparing a branch."));
      return;
    }
    busy = true;
    try {
      await prepareFeatureBranch(output, context.extension.packageJSON.version);
    } catch (error) {
      if (error instanceof GdwVersionMismatchError) {
        const { installed, required, file, tooOld } = error;
        ui.error(tooOld
          ? vscode.l10n.t("GDW {0} does not meet requiredGdwVersion {1} in {2}. Update GDW to a compatible version.", installed, required, file)
          : vscode.l10n.t("GDW {0} does not meet requiredGdwVersion {1} in {2}. Install a compatible GDW version or ask the project maintainer to review the requirement.", installed, required, file));
        return;
      }
      if (error instanceof ProjectConfigurationError) {
        const { file, problem, message } = error;
        const messages = {
          missing: vscode.l10n.t("Configuration file not found: {0}.", file),
          unreadable: vscode.l10n.t("GDW could not read {0} as a file inside the repository.", file),
          "invalid-json": vscode.l10n.t("Configuration file {0} contains invalid JSONC.", file),
          invalid: vscode.l10n.t("Invalid configuration in {0}: {1}", file, message),
          "invalid-version-range": vscode.l10n.t("Invalid requiredGdwVersion in {0}. Enter a nonempty SemVer range.", file),
        };
        ui.error(messages[problem]);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      ui.error(vscode.l10n.t("GDW could not prepare the branch: {0}", message));
    } finally {
      busy = false;
    }
  }));
}
