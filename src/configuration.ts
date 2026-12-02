import { defaultGuidePath, guidePathParts } from "./guide-path.js";

type Module = {
  id: string;
  name: string;
  description: string;
};

const sections = ["guidance", "aiInstructions", "checklist"] as const;

type Option = {
  id: string;
  label: string;
} & Partial<Record<(typeof sections)[number], string[]>>;

export type Question = {
  id: string;
  prompt: string;
  modules?: string[];
  options: Option[];
};

function object(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${path} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function string(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${path} must be a non-empty string.`);
  }
  return value;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${path} must be an array.`);
  }
  return value;
}

function uniqueId(id: string, ids: Set<string>, path: string): void {
  if (ids.has(id)) {
    throw new Error(`${path} has duplicate ID "${id}".`);
  }
  ids.add(id);
}

export function parseModuleCatalog(input: unknown): Map<string, Module> {
  const modules = new Map<string, Module>();
  for (const [id, value] of Object.entries(object(input, "Module catalog"))) {
    const path = `Module "${id}"`;
    const module = object(value, path);
    modules.set(string(id, "Module ID"), {
      id,
      name: string(module.name, `${path}.name`),
      description: string(module.description, `${path}.description`),
    });
  }
  return modules;
}

export function parseGuidePath(input: unknown): string {
  const { guidePath } = object(input, "Questionnaire");
  if (guidePath === undefined) {
    return defaultGuidePath;
  }
  const path = string(guidePath, "Questionnaire.guidePath");
  guidePathParts(path);
  return path;
}

export function parseQuestionnaire(
  input: unknown,
  modules: ReadonlyMap<string, Module>,
): Question[] {
  const questionnaire = object(input, "Questionnaire");
  const questionIds = new Set<string>();
  function parseQuestion(value: unknown, pathAtIndex: string): Question {
    const question = object(value, pathAtIndex);
    const id = string(question.id, `${pathAtIndex}.id`);
    const path = `Question "${id}"`;
    uniqueId(id, questionIds, "Questionnaire");

    const moduleIds = question.modules === undefined
      ? undefined
      : list(question.modules, `${path}.modules`).map((value) => {
          const moduleId = string(value, `${path}.modules entry`);
          if (!modules.has(moduleId)) {
            throw new Error(`${path} references unknown module "${moduleId}".`);
          }
          return moduleId;
        });

    const optionIds = new Set<string>();
    const options = list(question.options, `${path}.options`).map((value) => {
      const option = object(value, `${path} option`);
      const optionId = string(option.id, `${path} option ID`);
      uniqueId(optionId, optionIds, `${path}.options`);
      const optionPath = `${path} option "${optionId}"`;
      const parsed: Option = {
        id: optionId,
        label: string(option.label, `${optionPath}.label`),
      };
      for (const section of sections) {
        if (option[section] !== undefined) {
          const field = `${optionPath}.${section}`;
          parsed[section] = list(option[section], field).map((value) => string(value, field));
        }
      }
      return parsed;
    });

    if (options.length === 0) {
      throw new Error(`${path} must have at least one option.`);
    }
    return { id, prompt: string(question.prompt, `${path}.prompt`), modules: moduleIds, options };
  }

  const scoped = list(questionnaire.questions, "Questionnaire.questions");
  if (questionnaire.generalQuestions === undefined) {
    return scoped.map((value, index) => parseQuestion(value, `questions[${index}]`));
  }

  const generalQuestions = list(questionnaire.generalQuestions, "Questionnaire.generalQuestions")
    .map((value, index) => {
      const question = parseQuestion(value, `generalQuestions[${index}]`);
      if (question.modules !== undefined) {
        throw new Error(`General question "${question.id}" must not specify modules.`);
      }
      return question;
    });
  const moduleQuestions = scoped.map((value, index) => {
    const question = parseQuestion(value, `questions[${index}]`);
    if (!question.modules?.length) {
      throw new Error(`Module question "${question.id}" must specify at least one module.`);
    }
    return question;
  });
  return [...generalQuestions, ...moduleQuestions];
}
