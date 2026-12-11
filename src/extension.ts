import { isAbsolute, join, relative, sep } from "node:path";
import * as vscode from "vscode";
import { defaultBranchPrefix, loadProjectConfiguration, ProjectConfigurationError } from "./configuration.js";
import { checkFeatureBranchName, createFeatureBranch, featureBranchArgs, inspectFeatureBase, suggestBranchSuffix, switchToMain, switchToMainArgs, type BaseProblem } from "./feature-branch.js";
import { gitStatusArgs, readGitStatus, remoteMainArgs } from "./git-status.js";
import { generateGuide, questionsForModule } from "./index.js";
import { branchHistoryGuidePath } from "./guide-path.js";
import { GuideAlreadyExistsError, GuideChangedError, hasGitRootMarker, inspectGuide, saveGuide } from "./save-guide.js";

const previewCommand = "gdw.previewSampleBranchGuide";

async function localRepositoryRoot(rootMessage: string, trustMessage: string): Promise<vscode.Uri | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  const root = folders?.[0]?.uri;
  if (folders?.length !== 1 || root?.scheme !== "file") {
    void vscode.window.showWarningMessage(rootMessage);
    return;
  }
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage(trustMessage);
    return;
  }
  if (!(await hasGitRootMarker(root.fsPath))) {
    void vscode.window.showWarningMessage(rootMessage);
    return;
  }
  return root;
}

function baseProblemMessage(problem: BaseProblem): string {
  const messages: Record<BaseProblem, string> = {
    "wrong-root": vscode.l10n.t("Open the root of the local Git working tree before creating a feature branch."),
    "not-main": vscode.l10n.t("Switch to main before creating a feature branch."),
    "operation-in-progress": vscode.l10n.t("Finish the Git operation in progress before creating a feature branch."),
    dirty: vscode.l10n.t("The working tree has changes. Clean it before creating a feature branch."),
    "no-commit": vscode.l10n.t("Create an initial commit on main before creating a feature branch."),
    different: vscode.l10n.t("Local main and main on origin differ. Synchronize main before creating a feature branch."),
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
    void vscode.window.showWarningMessage(unsaved);
    return;
  }
  const action = vscode.l10n.t("Switch to main");
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t("The working tree on {0} is clean. Switch to local main?", branch),
    { modal: true },
    action,
  );
  if (answer !== action) {
    return;
  }
  if (hasUnsavedFiles(root)) {
    void vscode.window.showWarningMessage(unsaved);
    return;
  }

  try {
    const problem = await switchToMain(root, branch);
    if (problem) {
      void vscode.window.showWarningMessage(baseProblemMessage(problem));
      return;
    }
    output.appendLine(`> git ${switchToMainArgs.join(" ")}`);
    const message = vscode.l10n.t("Switched to local main. Run GDW again to prepare a branch.");
    output.appendLine(message);
    void vscode.window.showInformationMessage(message);
  } catch (error) {
    const message = vscode.l10n.t("GDW could not switch to main: {0}", error instanceof Error ? error.message : String(error));
    output.appendLine(message);
    void vscode.window.showErrorMessage(message);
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
      void vscode.window.showWarningMessage(message);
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
    void vscode.window.showErrorMessage(message);
  }
}

async function chooseBranchName(root: string, prefix: string, suggested: string): Promise<string | undefined> {
  let value = suggested;
  while (true) {
    const suffix = await vscode.window.showInputBox({
      title: vscode.l10n.t("GDW: Choose a feature branch name"),
      prompt: vscode.l10n.t("Edit the branch name after the fixed prefix {0}.", prefix),
      value,
      validateInput: (input) => !input || /\s/u.test(input) ? vscode.l10n.t("Enter a valid Git branch name.") : undefined,
    });
    if (suffix === undefined) {
      return undefined;
    }
    const name = prefix + suffix;
    const issue = await checkFeatureBranchName(root, name);
    if (!issue) {
      try {
        branchHistoryGuidePath(name, new Date());
        return name;
      } catch {
        void vscode.window.showWarningMessage(vscode.l10n.t("Choose a branch name that can be used as an archive filename."));
        value = suffix;
        continue;
      }
    }
    void vscode.window.showWarningMessage(issue === "taken"
      ? vscode.l10n.t("That branch name conflicts with an existing local branch.")
      : vscode.l10n.t("Enter a valid Git branch name."));
    value = suffix;
  }
}

async function prepareFeatureBranch(output: vscode.OutputChannel): Promise<void> {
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
  const review = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t("Continue"), proceed: true },
      { label: vscode.l10n.t("Cancel"), proceed: false },
    ],
    {
      title: vscode.l10n.t("GDW: Local main is up to date with origin"),
      placeHolder: vscode.l10n.t("GDW: Review the Git status in the Output panel"),
      ignoreFocusOut: true,
    },
  );
  if (!review?.proceed) {
    return;
  }

  const { guidePath, modules, questions, branchPrefixes } = await loadProjectConfiguration(root.fsPath);
  let prefix = defaultBranchPrefix;
  if (branchPrefixes) {
    const task = await vscode.window.showQuickPick(
      branchPrefixes.map(({ prefix, label, description }) => ({
        label,
        description: prefix,
        detail: description,
        prefix,
      })),
      { title: vscode.l10n.t("GDW: What kind of task is this?") },
    );
    if (!task) {
      return;
    }
    prefix = task.prefix;
  }
  const target = join(root.fsPath, guidePath);
  const existing = await inspectGuide(root.fsPath, guidePath);
  if (existing) {
    const prepare = vscode.l10n.t("Prepare New Guide");
    const action = await vscode.window.showWarningMessage(
      vscode.l10n.t("A branch guide already exists at {0}.", target),
      { modal: true },
      prepare,
    );
    if (action !== prepare) {
      return;
    }
  }
  const selection = await vscode.window.showQuickPick(
    [...modules.values()].map((module) => ({
      label: module.name,
      detail: module.description,
      module,
    })),
    { title: vscode.l10n.t("GDW: Choose a module") },
  );
  if (!selection) {
    return;
  }

  const { module } = selection;
  let submoduleId: string | undefined;
  let guideModule: Parameters<typeof generateGuide>[0]["module"] = module;
  if (module.submodules?.length) {
    const child = await vscode.window.showQuickPick(
      module.submodules.map((submodule) => ({
        label: submodule.name,
        detail: submodule.description,
        submodule,
      })),
      { title: vscode.l10n.t("GDW: Choose a submodule of {0}", module.name) },
    );
    if (!child) {
      return;
    }
    submoduleId = child.submodule.id;
    guideModule = {
      id: `${module.id}/${submoduleId}`,
      name: `${module.name} / ${child.submodule.name}`,
      parentId: module.id,
    };
  }

  const title = await vscode.window.showInputBox({
    title: vscode.l10n.t("GDW: Describe the task"),
    prompt: vscode.l10n.t("Enter a short description of the feature you want to prepare."),
    validateInput: (value) => value.trim() ? undefined : vscode.l10n.t("Enter a short task description."),
  });
  if (title === undefined) {
    return;
  }

  const answers = new Map<string, string>();
  for (const question of questionsForModule(questions, guideModule.id, guideModule.parentId)) {
    const answer = await vscode.window.showQuickPick(question.options, {
      title: question.prompt,
    });
    if (!answer) {
      return;
    }
    answers.set(question.id, answer.id);
  }

  const suffix = suggestBranchSuffix(module.id, title, submoduleId);
  const branchName = await chooseBranchName(root.fsPath, prefix, suffix);
  if (!branchName) {
    return;
  }

  const create = vscode.l10n.t("Create Branch and Save Guide");
  const confirmation = await vscode.window.showWarningMessage(
    vscode.l10n.t("Create and switch to {0} from main at {1}?", branchName, baseCommit),
    {
      modal: true,
      detail: existing
        ? vscode.l10n.t("Guide destination: {0}. The existing guide will be replaced.", target)
        : vscode.l10n.t("Guide destination: {0}", target),
    },
    create,
  );
  if (confirmation !== create) {
    return;
  }

  const issue = await checkFeatureBranchName(root.fsPath, branchName);
  if (issue) {
    void vscode.window.showWarningMessage(issue === "taken"
      ? vscode.l10n.t("That branch name conflicts with an existing local branch.")
      : vscode.l10n.t("Enter a valid Git branch name."));
    return;
  }

  const content = generateGuide({
    title,
    module: guideModule,
    git: { baseBranch: "main", baseCommit, updateOutcome: "Already up to date", branchName },
  }, questions, answers);

  const currentBase = await inspectFeatureBase(root.fsPath);
  if ("problem" in currentBase || currentBase.commit !== baseCommit) {
    void vscode.window.showWarningMessage(baseProblemMessage(
      "problem" in currentBase ? currentBase.problem : "base-changed",
    ));
    return;
  }
  output.appendLine(`> git ${featureBranchArgs(branchName, baseCommit).join(" ")}`);
  await createFeatureBranch(root.fsPath, branchName, baseCommit);

  let savedPath: string;
  try {
    savedPath = await saveGuide(root.fsPath, guidePath, content, existing);
  } catch (error) {
    const reason = error instanceof GuideChangedError
      ? vscode.l10n.t("The branch guide at {0} changed while you were answering. GDW did not replace it.", target)
      : error instanceof GuideAlreadyExistsError
        ? vscode.l10n.t("A branch guide already exists. GDW kept the file at {0}.", target)
        : error instanceof Error ? error.message : String(error);
    const message = vscode.l10n.t("Branch {0} was created, but GDW could not save the guide: {1}", branchName, reason);
    output.appendLine(message);
    void vscode.window.showErrorMessage(message);
    return;
  }
  output.appendLine(vscode.l10n.t("Branch {0} was created and the guide was saved to {1}.", branchName, savedPath));

  try {
    const archivePath = branchHistoryGuidePath(branchName, new Date());
    const archivedPath = await saveGuide(root.fsPath, archivePath, content);
    output.appendLine(vscode.l10n.t("A copy of the branch guide was saved to {0}.", archivedPath));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = vscode.l10n.t("The branch guide was saved, but GDW could not save the archive copy: {0}", reason);
    output.appendLine(message);
    void vscode.window.showWarningMessage(message);
  }

  try {
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(savedPath));
    await vscode.window.showTextDocument(document);
  } catch {
    void vscode.window.showWarningMessage(vscode.l10n.t("Branch {0} was created and the guide was saved to {1}, but VS Code could not open it.", branchName, savedPath));
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("GDW");
  context.subscriptions.push(output);
  let busy = false;
  context.subscriptions.push(vscode.commands.registerCommand(previewCommand, async () => {
    if (busy) {
      void vscode.window.showWarningMessage(vscode.l10n.t("GDW is already preparing a feature branch."));
      return;
    }
    busy = true;
    try {
      await prepareFeatureBranch(output);
    } catch (error) {
      if (error instanceof ProjectConfigurationError) {
        const { file, problem, message } = error;
        const messages = {
          missing: vscode.l10n.t("Configuration file not found: {0}.", file),
          unreadable: vscode.l10n.t("GDW could not read {0} as a file inside the repository.", file),
          "invalid-json": vscode.l10n.t("Configuration file {0} contains invalid JSONC.", file),
          invalid: vscode.l10n.t("Invalid configuration in {0}: {1}", file, message),
        };
        void vscode.window.showErrorMessage(messages[problem]);
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      void vscode.window.showErrorMessage(vscode.l10n.t("GDW could not prepare the feature branch: {0}", message));
    } finally {
      busy = false;
    }
  }));
}
