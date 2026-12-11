import { defaultBranchPrefix, type loadProjectConfiguration } from "./configuration.js";
import { questionsForModule } from "./index.js";

type Configuration = Awaited<ReturnType<typeof loadProjectConfiguration>>;
type Module = NonNullable<ReturnType<Configuration["modules"]["get"]>>;
type Submodule = NonNullable<Module["submodules"]>[number];

export function selectedModule(module: Module, submodule?: Submodule) {
  if (!submodule) {
    return { id: module.id, name: module.name };
  }
  return {
    id: `${module.id}/${submodule.id}`,
    name: `${module.name} / ${submodule.name}`,
    parentId: module.id,
  };
}

export function buildWebviewForm({ branchPrefixes, modules, questions }: Omit<Configuration, "guidePath">) {
  function questionsFor(module: Module, submodule?: Submodule) {
    const selection = selectedModule(module, submodule);
    return questionsForModule(questions, selection.id, selection.parentId).map(({ id, prompt, options }) => ({
      id, prompt, options: options.map(({ id, label }) => ({ id, label })),
    }));
  }

  return {
    prefixes: branchPrefixes ?? [{ prefix: defaultBranchPrefix }],
    modules: [...modules.values()].map(({ submodules, ...module }) => ({
      ...module,
      questions: submodules?.length ? [] : questionsFor(module),
      submodules: (submodules ?? []).map((child) => ({ ...child, questions: questionsFor(module, child) })),
    })),
  };
}

export type WebviewForm = ReturnType<typeof buildWebviewForm>;

export function validateWebviewSubmission(form: WebviewForm, input: unknown) {
  if (typeof input !== "object" || input === null) {
    return;
  }
  const { prefix, moduleId, submoduleId, title, answers } = input as Record<string, unknown>;
  if (typeof prefix !== "string" || !form.prefixes.some((option) => option.prefix === prefix) ||
      typeof title !== "string" || !title.trim() || !Array.isArray(answers)) {
    return;
  }
  const module = form.modules.find(({ id }) => id === moduleId);
  if (!module) {
    return;
  }
  const submodule = module.submodules.find(({ id }) => id === submoduleId);
  if (module.submodules.length ? !submodule : submoduleId !== "") {
    return;
  }

  const applicable = submodule?.questions ?? module.questions;
  const selectedAnswers = new Map<string, string>();
  if (answers.length !== applicable.length) {
    return;
  }
  for (const [index, question] of applicable.entries()) {
    const option = question.options.find(({ id }) => id === answers[index]);
    if (!option) {
      return;
    }
    selectedAnswers.set(question.id, option.id);
  }

  return {
    prefix,
    moduleId: module.id,
    submoduleId: submodule?.id,
    guideModule: selectedModule(module, submodule),
    title: title.trim(),
    answers: selectedAnswers,
  };
}
