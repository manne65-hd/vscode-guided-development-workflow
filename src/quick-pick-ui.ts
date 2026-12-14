import * as vscode from "vscode";
import type { loadProjectConfiguration, Question } from "./configuration.js";

type Configuration = Awaited<ReturnType<typeof loadProjectConfiguration>>;
type Module = Configuration["modules"] extends Map<string, infer Item> ? Item : never;

export async function confirmSwitchToMain(branch: string): Promise<boolean> {
  const action = vscode.l10n.t("Switch to main");
  const answer = await vscode.window.showInformationMessage(
    vscode.l10n.t("The working tree on {0} is clean. Switch to local main?", branch),
    { modal: true },
    action,
  );
  return answer === action;
}

export async function inputBranchSuffix(prefix: string, value: string): Promise<string | undefined> {
  const suffix = await vscode.window.showInputBox({
    title: vscode.l10n.t("GDW: Choose a branch name"),
    prompt: vscode.l10n.t("Edit the branch name after the fixed prefix {0}.", prefix),
    value,
    validateInput: (input) => !input || /\s/u.test(input) ? vscode.l10n.t("Enter a valid Git branch name.") : undefined,
  });
  return suffix;
}

export async function reviewGitStatus(): Promise<boolean> {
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
  return review?.proceed === true;
}

export async function selectPrefix(branchPrefixes: NonNullable<Configuration["branchPrefixes"]>): Promise<NonNullable<Configuration["branchPrefixes"]>[number] | undefined> {
  const task = await vscode.window.showQuickPick(
    branchPrefixes.map((settings) => ({
      settings,
      label: settings.label,
      description: settings.prefix,
      detail: settings.description,
    })),
    { title: vscode.l10n.t("GDW: What kind of task is this?") },
  );
  return task?.settings;
}

export async function confirmPrepareNewGuide(target: string): Promise<boolean> {
  const prepare = vscode.l10n.t("Prepare New Guide");
  const action = await vscode.window.showWarningMessage(
    vscode.l10n.t("A branch guide already exists at {0}.", target),
    { modal: true },
    prepare,
  );
  return action === prepare;
}

export async function selectModule(
  modules: Configuration["modules"], mustPickModule: boolean,
): Promise<Module | null | undefined> {
  const choices: (vscode.QuickPickItem & { module: Module | null })[] =
    [...modules.values()].map((module) => ({
      label: module.name,
      detail: module.description,
      module,
    }));
  if (!mustPickModule) {
    choices.push({ label: vscode.l10n.t("Continue without specifying a module"), module: null });
  }
  const selection = await vscode.window.showQuickPick(choices, { title: vscode.l10n.t("GDW: Choose a module") });
  return selection?.module;
}

export async function selectSubmodule(module: Module, submodules: NonNullable<Module["submodules"]>) {
  const child = await vscode.window.showQuickPick(
    submodules.map((submodule) => ({
      label: submodule.name,
      detail: submodule.description,
      submodule,
    })),
    { title: vscode.l10n.t("GDW: Choose a submodule of {0}", module.name) },
  );
  return child?.submodule;
}

export async function inputTaskTitle(): Promise<string | undefined> {
  const title = await vscode.window.showInputBox({
    title: vscode.l10n.t("GDW: Describe the task"),
    prompt: vscode.l10n.t("Enter a short description of the task you want to prepare."),
    validateInput: (value) => value.trim() ? undefined : vscode.l10n.t("Enter a short task description."),
  });
  return title;
}

export async function selectAnswer(question: Question): Promise<string | undefined> {
  const answer = await vscode.window.showQuickPick(question.options, {
    title: question.prompt,
  });
  return answer?.id;
}

export async function confirmCreateBranch(branchName: string, baseCommit: string, target: string, existing: boolean): Promise<boolean> {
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
  return confirmation === create;
}

export async function openGuide(path: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(path));
  await vscode.window.showTextDocument(document);
}

export function warn(message: string): void {
  void vscode.window.showWarningMessage(message);
}

export function inform(message: string): void {
  void vscode.window.showInformationMessage(message);
}

export function error(message: string): void {
  void vscode.window.showErrorMessage(message);
}
