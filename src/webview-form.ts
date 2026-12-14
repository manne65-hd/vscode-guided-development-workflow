import { defaultBranchPrefix, defaultPrefixSettings, type loadProjectConfiguration } from "./configuration.js";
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

export function buildWebviewForm({ branchPrefixes, modules, questions }: Pick<Configuration, "branchPrefixes" | "modules" | "questions">) {
  const prefixes = branchPrefixes ?? [{ prefix: defaultBranchPrefix, ...defaultPrefixSettings }];
  const needsPrefixSelection = prefixes.some((option) => !option.includeGeneralQuestions) ||
    questions.some((question) => question.prefixes !== undefined);
  let skipModuleValue = "skip-module";
  while (modules.has(skipModuleValue)) {
    skipModuleValue += "-";
  }

  function questionsFor(module?: Module, submodule?: Submodule) {
    const selection = module ? selectedModule(module, submodule) : undefined;
    function forPrefix(prefix?: string, includeGeneralQuestions = true) {
      return questionsForModule(questions, selection?.id, selection?.parentId, prefix, includeGeneralQuestions)
        .map(({ id, prompt, options }) => ({
          id, prompt, options: options.map(({ id, label }) => ({ id, label })),
        }));
    }
    return {
      questions: forPrefix(),
      ...(needsPrefixSelection ? { questionsByPrefix: Object.fromEntries(
        prefixes.map(({ prefix, includeGeneralQuestions }) => [prefix, forPrefix(prefix, includeGeneralQuestions)]),
      ) } : {}),
    };
  }

  return {
    prefixes,
    skipModuleValue,
    withoutModule: questionsFor(),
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
  if (typeof prefix !== "string" || typeof title !== "string" || !title.trim() || !Array.isArray(answers)) {
    return;
  }
  const settings = form.prefixes.find((option) => option.prefix === prefix);
  if (!settings) {
    return;
  }
  const module = form.modules.find(({ id }) => id === moduleId);
  if (!module && (moduleId !== null || settings.mustPickModule)) {
    return;
  }
  const submodule = module?.submodules.find(({ id }) => id === submoduleId);
  if (module?.submodules.length ? !submodule : submoduleId !== "") {
    return;
  }

  const selection = submodule ?? module ?? form.withoutModule;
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
    includeGeneralQuestions: settings.includeGeneralQuestions,
    moduleId: module?.id,
    submoduleId: submodule?.id,
    guideModule: module ? selectedModule(module, submodule) : undefined,
    title: title.trim(),
    answers: selectedAnswers,
  };
}
