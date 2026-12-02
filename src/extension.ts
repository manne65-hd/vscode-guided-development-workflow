import { join } from "node:path";
import * as vscode from "vscode";
import { parseGuidePath, parseModuleCatalog, parseQuestionnaire } from "./configuration.js";
import { compareMainWithOrigin, gitStatusArgs, isOnMain, readGitStatus, remoteMainArgs, type MainComparison } from "./git-status.js";
import { generateGuide, questionsForModule } from "./index.js";
import { GuideAlreadyExistsError, GuideChangedError, hasGitRootMarker, inspectGuide, saveGuide } from "./save-guide.js";

const previewCommand = "gdw.previewSampleBranchGuide";

async function readSample(extensionUri: vscode.Uri, name: string): Promise<unknown> {
  const uri = vscode.Uri.joinPath(extensionUri, "test", "fixtures", name);
  const bytes = await vscode.workspace.fs.readFile(uri);
  return JSON.parse(Buffer.from(bytes).toString("utf8"));
}

async function localRepositoryRoot(rootMessage: string, trustMessage: string): Promise<vscode.Uri | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  const root = folders?.[0]?.uri;
  if (folders?.length !== 1 || root?.scheme !== "file") {
    await vscode.window.showWarningMessage(rootMessage);
    return;
  }
  if (!vscode.workspace.isTrusted) {
    await vscode.window.showWarningMessage(trustMessage);
    return;
  }
  if (!(await hasGitRootMarker(root.fsPath))) {
    await vscode.window.showWarningMessage(rootMessage);
    return;
  }
  return root;
}

async function showGitStatus(root: vscode.Uri, output: vscode.OutputChannel): Promise<MainComparison | undefined> {
  try {
    output.appendLine(vscode.l10n.t("Repository: {0}", root.fsPath));
    output.appendLine(vscode.l10n.t("Shows the current branch and changes in the working tree."));
    output.appendLine(vscode.l10n.t("The branch tracking line in git status uses cached remote information."));
    output.appendLine(`> git ${gitStatusArgs.join(" ")}`);
    output.show(true);

    const { stdout, stderr } = await readGitStatus(root.fsPath);
    output.append(stdout);
    if (stderr) {
      output.append(stderr);
    }
    if (!(await isOnMain(root.fsPath))) {
      output.appendLine(vscode.l10n.t("You are not on main. GDW recommends main as the usual starting point."));
    }
    output.appendLine(`> git ${remoteMainArgs.join(" ")}`);
    const mainComparison = await compareMainWithOrigin(root.fsPath);
    const comparisonMessage = {
      same: vscode.l10n.t("Local main and main on origin point to the same commit."),
      different: vscode.l10n.t("Local main and main on origin point to different commits."),
      unavailable: vscode.l10n.t("GDW could not compare local main with main on origin. Check that both branches exist and origin is reachable."),
    };
    output.appendLine(comparisonMessage[mainComparison]);
    output.appendLine("");
    return mainComparison;
  } catch (error) {
    const message = (error as NodeJS.ErrnoException).code === "ENOENT"
      ? vscode.l10n.t("GDW could not find Git. Install Git or make it available on PATH.")
      : vscode.l10n.t("GDW could not check Git status: {0}", error instanceof Error ? error.message : String(error));
    output.appendLine(message);
    output.appendLine("");
    await vscode.window.showErrorMessage(message);
    return undefined;
  }
}

async function saveSampleGuide(extensionUri: vscode.Uri, output: vscode.OutputChannel): Promise<void> {
  const root = await localRepositoryRoot(
    vscode.l10n.t("Open exactly one local Git repository at its root to save a branch guide."),
    vscode.l10n.t("Trust this workspace before saving a branch guide."),
  );
  if (!root) {
    return;
  }

  const mainComparison = await showGitStatus(root, output);
  if (!mainComparison) {
    return;
  }
  const statusTitle: Record<MainComparison, string> = {
    same: vscode.l10n.t("GDW: Local main is up to date with origin"),
    different: vscode.l10n.t("GDW: Local main and origin differ"),
    unavailable: vscode.l10n.t("GDW: Could not verify main on origin"),
  };
  const review = await vscode.window.showQuickPick(
    [
      { label: vscode.l10n.t("Continue"), proceed: true },
      { label: vscode.l10n.t("Cancel"), proceed: false },
    ],
    {
      title: statusTitle[mainComparison],
      placeHolder: vscode.l10n.t("GDW: Review the Git status in the Output panel"),
      ignoreFocusOut: true,
    },
  );
  if (!review?.proceed) {
    return;
  }

  const [catalog, rules] = await Promise.all([
    readSample(extensionUri, "modules.json"),
    readSample(extensionUri, "branch-rules.json"),
  ]);
  const guidePath = parseGuidePath(rules);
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
  const modules = parseModuleCatalog(catalog);
  const questions = parseQuestionnaire(rules, modules);

  const selection = await vscode.window.showQuickPick(
    [...modules.values()].map((module) => ({
      label: module.name,
      detail: module.description,
      module,
    })),
    { title: vscode.l10n.t("GDW: Choose a sample module") },
  );
  if (!selection) {
    return;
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
  for (const question of questionsForModule(questions, selection.module.id)) {
    const answer = await vscode.window.showQuickPick(question.options, {
      title: question.prompt,
    });
    if (!answer) {
      return;
    }
    answers.set(question.id, answer.id);
  }

  const content = generateGuide({ title, module: selection.module }, questions, answers);
  const save = existing ? vscode.l10n.t("Replace Existing Guide") : vscode.l10n.t("Save Guide");
  const confirmation = await vscode.window.showWarningMessage(
    existing
      ? vscode.l10n.t("Replace the existing branch guide at {0}?", target)
      : vscode.l10n.t("Save the branch guide to {0}?", target),
    { modal: true },
    save,
  );
  if (confirmation !== save) {
    return;
  }

  let savedPath: string;
  try {
    savedPath = await saveGuide(root.fsPath, guidePath, content, existing);
  } catch (error) {
    if (error instanceof GuideChangedError) {
      await vscode.window.showWarningMessage(vscode.l10n.t("The branch guide at {0} changed while you were answering. GDW did not replace it.", target));
      return;
    }
    if (error instanceof GuideAlreadyExistsError) {
      await vscode.window.showWarningMessage(vscode.l10n.t("A branch guide already exists. GDW kept the file at {0}.", target));
      return;
    }
    throw error;
  }
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(savedPath));
  await vscode.window.showTextDocument(document);
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("GDW");
  context.subscriptions.push(output);
  context.subscriptions.push(vscode.commands.registerCommand(previewCommand, async () => {
    try {
      await saveSampleGuide(context.extensionUri, output);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await vscode.window.showErrorMessage(vscode.l10n.t("GDW could not save or open the branch guide: {0}", message));
    }
  }));
}
