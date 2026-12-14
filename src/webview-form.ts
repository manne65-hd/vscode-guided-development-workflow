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
  const prefixes = branchPrefixes ?? [{ prefix: defaultBranchPrefix }];
  const hasPrefixQuestions = questions.some((question) => question.prefixes !== undefined);
  function questionsFor(module: Module, submodule?: Submodule) {
    const selection = selectedModule(module, submodule);
    function forPrefix(prefix?: string) {
      return questionsForModule(questions, selection.id, selection.parentId, prefix).map(({ id, prompt, options }) => ({
        id, prompt, options: options.map(({ id, label }) => ({ id, label })),
      }));
    }
    return {
      questions: forPrefix(),
      ...(hasPrefixQuestions ? { questionsByPrefix: Object.fromEntries(
        prefixes.map(({ prefix }) => [prefix, forPrefix(prefix)]),
      ) } : {}),
    };
  }

  return {
    prefixes,
    modules: [...modules.values()].map(({ submodules, ...module }) => ({
      ...module,
      ...(submodules?.length ? { questions: [], questionsByPrefix: undefined } : questionsFor(module)),
      submodules: (submodules ?? []).map((child) => ({ ...child, ...questionsFor(module, child) })),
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

  const selection = submodule ?? module;
  const applicable = selection.questionsByPrefix?.[prefix] ?? selection.questions;
  const selectedAnswers = new Map<string, string>();
  if (answers.length !== applicable.length) {
    return;
  }
  for (const [index, question] of applicable.entries()) {
    const answer: unknown = answers[index];
    if (typeof answer !== "object" || answer === null ||
        !("questionId" in answer) || answer.questionId !== question.id || !("optionId" in answer)) {
      return;
    }
    const option = question.options.find(({ id }) => id === answer.optionId);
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
