import { join } from "node:path";
import * as vscode from "vscode";
import { parseGuidePath, parseModuleCatalog, parseQuestionnaire } from "./configuration.js";
import { generateGuide, questionsForModule } from "./index.js";
import { GuideAlreadyExistsError, hasGitRootMarker, saveGuide } from "./save-guide.js";

const previewCommand = "gdw.previewSampleBranchGuide";

async function readSample(extensionUri: vscode.Uri, name: string): Promise<unknown> {
  const uri = vscode.Uri.joinPath(extensionUri, "test", "fixtures", name);
  const bytes = await vscode.workspace.fs.readFile(uri);
  return JSON.parse(Buffer.from(bytes).toString("utf8"));
}

async function saveSampleGuide(extensionUri: vscode.Uri): Promise<void> {
  const folders = vscode.workspace.workspaceFolders;
  const root = folders?.[0]?.uri;
  if (folders?.length !== 1 || root?.scheme !== "file") {
    await vscode.window.showWarningMessage(vscode.l10n.t("Open exactly one local Git repository at its root to save a branch guide."));
    return;
  }
  if (!vscode.workspace.isTrusted) {
    await vscode.window.showWarningMessage(vscode.l10n.t("Trust this workspace before saving a branch guide."));
    return;
  }
  if (!(await hasGitRootMarker(root.fsPath))) {
    await vscode.window.showWarningMessage(vscode.l10n.t("Open exactly one local Git repository at its root to save a branch guide."));
    return;
  }

  const [catalog, rules] = await Promise.all([
    readSample(extensionUri, "modules.json"),
    readSample(extensionUri, "branch-rules.json"),
  ]);
  const guidePath = parseGuidePath(rules);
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
  const target = join(root.fsPath, guidePath);
  const save = vscode.l10n.t("Save Guide");
  const confirmation = await vscode.window.showWarningMessage(
    vscode.l10n.t("Save the branch guide to {0}?", target),
    { modal: true },
    save,
  );
  if (confirmation !== save) {
    return;
  }

  let savedPath: string;
  try {
    savedPath = await saveGuide(root.fsPath, guidePath, content);
  } catch (error) {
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
  context.subscriptions.push(vscode.commands.registerCommand(previewCommand, async () => {
    try {
      await saveSampleGuide(context.extensionUri);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await vscode.window.showErrorMessage(vscode.l10n.t("GDW could not save or open the branch guide: {0}", message));
    }
  }));
}
