import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import { suggestBranchSuffix } from "./feature-branch.js";
import { type WebviewForm, validateWebviewSubmission } from "./webview-form.js";

type Review = {
  baseCommit: string;
  target: string;
  replaceGuide: boolean;
  checkBranchName: (name: string) => Promise<string | undefined>;
};

type Task = NonNullable<ReturnType<typeof validateWebviewSubmission>>;

export function showWebviewForm(form: WebviewForm, review: Review): Promise<(Task & { branchName: string }) | undefined> {
  const panel = vscode.window.createWebviewPanel(
    "gdw.prepareBranch",
    vscode.l10n.t("GDW: Prepare Branch"),
    vscode.ViewColumn.One,
    { enableScripts: true, localResourceRoots: [], retainContextWhenHidden: true },
  );

  return new Promise((resolve) => {
    let task: Task | undefined;
    let checking = false;
    let closed = false;
    const messages = panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (typeof message !== "object" || message === null || !("type" in message)) {
        return;
      }
      if (message.type === "cancel") {
        panel.dispose();
      } else if (message.type === "back" && !checking) {
        task = undefined;
      } else if (message.type === "submit" && !task) {
        task = validateWebviewSubmission(form, message);
        if (!task) {
          void panel.webview.postMessage({ type: "invalid" });
          return;
        }
        const { prefix, moduleId, title, submoduleId } = task;
        void panel.webview.postMessage({
          type: "review", prefix, suffix: suggestBranchSuffix(moduleId, title, submoduleId),
        });
      } else if (message.type === "confirm" && task && !checking &&
          "suffix" in message && typeof message.suffix === "string") {
        const branchName = task.prefix + message.suffix;
        checking = true;
        try {
          const problem = message.suffix && !/\s/u.test(message.suffix)
            ? await review.checkBranchName(branchName)
            : vscode.l10n.t("Enter a valid Git branch name.");
          if (closed) {
            return;
          }
          if (problem) {
            void panel.webview.postMessage({ type: "branch-error", message: problem });
            return;
          }
          resolve({ ...task, branchName });
          panel.dispose();
        } catch {
          if (!closed) {
            void panel.webview.postMessage({
              type: "branch-error", message: vscode.l10n.t("GDW could not check the branch name. Try again."),
            });
          }
        } finally {
          checking = false;
        }
      }
    });
    const disposal = panel.onDidDispose(() => {
      closed = true;
      messages.dispose();
      disposal.dispose();
      resolve(undefined);
    });
    panel.webview.html = renderForm(form, review);
  });
}

function renderForm(form: WebviewForm, review: Review): string {
  const nonce = randomBytes(18).toString("base64");
  const t = (message: string) => vscode.l10n.t(message);
  const labels = {
    heading: t("Prepare Branch"),
    status: t("Local main and main on origin point to the same commit."),
    prefix: t("Task type"),
    module: t("Module"),
    submodule: t("Submodule"),
    title: t("Task description"),
    choose: t("Choose an option"),
    skipModule: t("Continue without specifying a module"),
    invalid: t("Check the task description and answer every applicable question."),
    continue: t("Continue"),
    cancel: t("Cancel"),
    review: t("Review branch"),
    branchName: t("Branch name"),
    base: t("Base commit on main"),
    guide: t("Guide destination"),
    back: t("Back"),
    create: t("Create Branch and Save Guide"),
    replace: t("The existing guide will be replaced."),
  };
  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const data = JSON.stringify({ ...form, labels }).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'">
<title>${escape(labels.heading)}</title>
<style nonce="${nonce}">
  body { max-width: 760px; margin: 0 auto; padding: 24px; color: var(--vscode-foreground); }
  h1 { margin: 0 0 8px; }
  .status { color: var(--vscode-descriptionForeground); margin: 0 0 24px; }
  .selectors { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
  label, legend { display: block; font-weight: 600; }
  small { display: block; margin-top: 5px; color: var(--vscode-descriptionForeground); }
  input[type=text], select {
    box-sizing: border-box; width: 100%; margin-top: 6px; padding: 7px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent);
  }
  select { color: var(--vscode-dropdown-foreground); background: var(--vscode-dropdown-background); }
  .task, fieldset { margin: 16px 0; }
  fieldset { border: 1px solid var(--vscode-panel-border); padding: 8px 12px; }
  fieldset label { display: flex; align-items: baseline; gap: 8px; padding: 4px; font-weight: normal; }
  button { padding: 6px 12px; border: 1px solid transparent; cursor: pointer;
    background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button[type=button] { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  :focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
  [role=alert] { color: var(--vscode-errorForeground); }
  dt { font-weight: 600; }
  dd { margin: 4px 0 12px; overflow-wrap: anywhere; }
  #branch-prefix { font-family: var(--vscode-editor-font-family); }
</style>
</head>
<body>
<h1>${escape(labels.heading)}</h1>
<p class="status">${escape(labels.status)}</p>
<form>
  <div class="selectors">
    <div><label for="prefix">${escape(labels.prefix)}</label><select id="prefix" name="prefix" aria-describedby="prefix-description" required></select><small id="prefix-description"></small></div>
    <div><label for="module">${escape(labels.module)}</label><select id="module" name="moduleId" aria-describedby="module-description" required></select><small id="module-description"></small></div>
    <div id="submodule" hidden><label for="child">${escape(labels.submodule)}</label><select id="child" name="submoduleId" aria-describedby="submodule-description" required disabled></select><small id="submodule-description"></small></div>
  </div>
  <div class="task"><label for="task">${escape(labels.title)}</label><input id="task" name="title" type="text" required></div>
  <div id="questions"></div>
  <p id="error" role="alert"></p>
  <button type="submit">${escape(labels.continue)}</button>
  <button type="button" id="cancel">${escape(labels.cancel)}</button>
</form>
<form id="review" hidden>
  <h2 tabindex="-1">${escape(labels.review)}</h2>
  <div class="task">
    <label for="branch-suffix">${escape(labels.branchName)}</label>
    <div id="branch-prefix"></div>
    <input id="branch-suffix" name="suffix" aria-describedby="branch-prefix" type="text" required>
  </div>
  <dl>
    <dt>${escape(labels.base)}</dt><dd><code>${escape(review.baseCommit)}</code></dd>
    <dt>${escape(labels.guide)}</dt><dd><code>${escape(review.target)}</code></dd>
  </dl>
  ${review.replaceGuide ? `<p>${escape(labels.replace)}</p>` : ""}
  <p id="branch-error" role="alert"></p>
  <button type="submit">${escape(labels.create)}</button>
  <button type="button" id="back">${escape(labels.back)}</button>
  <button type="button" id="cancel-review">${escape(labels.cancel)}</button>
</form>
<script id="data" type="application/json" nonce="${nonce}">${data}</script>
<script nonce="${nonce}">const vscode = acquireVsCodeApi();
const form = document.querySelector("form");
const review = document.querySelector("#review");
const suffix = document.querySelector("#branch-suffix");
const create = review.querySelector("button[type=submit]");
const back = document.querySelector("#back");
const branchError = document.querySelector("#branch-error");
const prefix = form.elements.prefix;
const moduleSelect = form.elements.moduleId;
const child = form.elements.submoduleId;
const fields = document.querySelector("#questions");
const error = document.querySelector("#error");
const data = JSON.parse(document.querySelector("#data").textContent);
const { labels } = data;

function selectOptions(select, items, placeholder) {
  const blank = new Option(placeholder, "");
  blank.disabled = true;
  select.replaceChildren(blank, ...items.map(({ name, id }) => new Option(name, id)));
  select.value = items.length === 1 && select === prefix ? items[0].id : "";
}

selectOptions(prefix, data.prefixes.map((item) => ({
  id: item.prefix, name: item.label ? item.label + " (" + item.prefix + ")" : item.prefix,
})), labels.choose);
selectOptions(moduleSelect, data.modules, labels.choose);
const skipModule = new Option(labels.skipModule, data.skipModuleValue);
function updatePrefix() {
  const settings = data.prefixes.find((item) => item.prefix === prefix.value);
  document.querySelector("#prefix-description").textContent = settings?.description ?? "";
  if (settings?.mustPickModule === false) {
    if (!skipModule.parentElement) moduleSelect.add(skipModule, 1);
  } else if (skipModule.parentElement) {
    const wasSkipped = moduleSelect.value === data.skipModuleValue;
    skipModule.remove();
    if (wasSkipped) moduleSelect.value = "";
  }
  renderQuestions();
}
prefix.addEventListener("change", updatePrefix);

function renderQuestions() {
  const module = data.modules.find(({ id }) => id === moduleSelect.value);
  const submodule = module?.submodules.find(({ id }) => id === child.value);
  document.querySelector("#submodule-description").textContent = submodule?.description ?? "";
  const previous = new Map(Array.from(fields.children, (group) => [
    group.dataset.questionId, group.querySelector("input:checked")?.value,
  ]));
  const selection = moduleSelect.value === data.skipModuleValue
    ? data.withoutModule : submodule ?? module;
  const questions = selection?.questionsByPrefix?.[prefix.value] ?? selection?.questions ?? [];
  fields.replaceChildren(...questions.map((question, index) => {
    const group = document.createElement("fieldset");
    group.dataset.questionId = question.id;
    const prompt = document.createElement("legend");
    prompt.textContent = question.prompt;
    group.append(prompt);
    for (const option of question.options) {
      const row = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "answer-" + index;
      input.value = option.id;
      input.required = true;
      input.checked = previous.get(question.id) === option.id;
      row.append(input, document.createTextNode(option.label));
      group.append(row);
    }
    return group;
  }));
}

moduleSelect.addEventListener("change", () => {
  const module = data.modules.find(({ id }) => id === moduleSelect.value);
  document.querySelector("#module-description").textContent = module?.description ?? "";
  const children = module?.submodules ?? [];
  document.querySelector("#submodule").hidden = children.length === 0;
  child.disabled = children.length === 0;
  selectOptions(child, children, labels.choose);
  renderQuestions();
});
child.addEventListener("change", renderQuestions);
updatePrefix();

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = new FormData(form);
  if (!form.elements.title.value.trim()) {
    error.textContent = labels.invalid;
    form.elements.title.focus();
    return;
  }
  error.textContent = "";
  vscode.postMessage({
    type: "submit",
    prefix: prefix.value,
    moduleId: moduleSelect.value === data.skipModuleValue ? null : moduleSelect.value,
    submoduleId: child.disabled ? "" : child.value,
    title: form.elements.title.value,
    answers: Array.from(fields.children, (group, index) => ({
      questionId: group.dataset.questionId, optionId: values.get("answer-" + index),
    })),
  });
});
document.querySelector("#cancel").addEventListener("click", () => vscode.postMessage({ type: "cancel" }));
document.querySelector("#cancel-review").addEventListener("click", () => vscode.postMessage({ type: "cancel" }));
back.addEventListener("click", () => {
  vscode.postMessage({ type: "back" });
  review.hidden = true;
  form.hidden = false;
  form.querySelector("button[type=submit]").focus();
});
review.addEventListener("submit", (event) => {
  event.preventDefault();
  branchError.textContent = "";
  create.disabled = true;
  back.disabled = true;
  vscode.postMessage({ type: "confirm", suffix: suffix.value });
});
window.addEventListener("message", ({ data: message }) => {
  if (message?.type === "invalid") {
    error.textContent = labels.invalid;
  } else if (message?.type === "review") {
    document.querySelector("#branch-prefix").textContent = message.prefix;
    suffix.value = message.suffix;
    branchError.textContent = "";
    form.hidden = true;
    review.hidden = false;
    review.querySelector("h2").focus();
  } else if (message?.type === "branch-error") {
    branchError.textContent = message.message;
    create.disabled = false;
    back.disabled = false;
    suffix.focus();
  }
});</script>
</body>
</html>`;
}
