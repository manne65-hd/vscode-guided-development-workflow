import * as vscode from "vscode";
import { parseModuleCatalog, parseQuestionnaire } from "./configuration.js";
import { generateGuide, questionsForModule } from "./index.js";

const previewCommand = "gdw.previewSampleBranchGuide";

async function readSample(extensionUri: vscode.Uri, name: string): Promise<unknown> {
  const uri = vscode.Uri.joinPath(extensionUri, "test", "fixtures", name);
  const bytes = await vscode.workspace.fs.readFile(uri);
  return JSON.parse(Buffer.from(bytes).toString("utf8"));
}

async function previewSampleGuide(extensionUri: vscode.Uri): Promise<void> {
  const [catalog, rules] = await Promise.all([
    readSample(extensionUri, "modules.json"),
    readSample(extensionUri, "branch-rules.json"),
  ]);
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
  const document = await vscode.workspace.openTextDocument({ language: "markdown", content });
  await vscode.window.showTextDocument(document);
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand(previewCommand, async () => {
    try {
      await previewSampleGuide(context.extensionUri);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await vscode.window.showErrorMessage(vscode.l10n.t("GDW could not open the sample guide: {0}", message));
    }
  }));
}
