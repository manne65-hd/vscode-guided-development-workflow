import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { parse, type ParseError } from "jsonc-parser";
import { lt, minVersion, satisfies, validRange } from "semver";
import { defaultGuidePath, guidePathParts } from "./guide-path.js";

type Module = {
  id: string;
  name: string;
  description: string;
  submodules?: Submodule[];
};

type Submodule = Omit<Module, "submodules">;

const sections = ["guidance", "aiInstructions", "checklist"] as const;

type Option = {
  id: string;
  label: string;
} & Partial<Record<(typeof sections)[number], string[]>>;

export type Question = {
  id: string;
  prompt: string;
  modules?: string[];
  prefixes?: string[];
  options: Option[];
};

export type RulesetMetadata = {
  name: string;
  version: string;
  date: string;
  author: string;
};

function parseRulesetMetadata(value: unknown): RulesetMetadata | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const { name, version, date, author } = value as Record<string, unknown>;
  if (typeof name !== "string" || !name.trim()
    || typeof version !== "string" || !version.trim()
    || typeof date !== "string" || !date.trim()
    || typeof author !== "string" || !author.trim()) {
    return undefined;
  }
  return { name, version, date, author };
}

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
  const catalog = object(input, "Module catalog");
  for (const [id, value] of Object.entries(catalog)) {
    const path = `Module "${id}"`;
    const module = object(value, path);
    const submodules = module.submodules === undefined ? undefined
      : Object.entries(object(module.submodules, `${path}.submodules`)).map(([childId, value]) => {
          const childPath = `${path}.submodules["${childId}"]`;
          const child = object(value, childPath);
          string(childId, "Submodule ID");
          if (id.includes("/") || childId.includes("/") || Object.hasOwn(catalog, `${id}/${childId}`)) {
            throw new Error(`${childPath} must form a unique two-part module ID.`);
          }
          if (child.submodules !== undefined) {
            throw new Error(`${childPath} cannot define another level of submodules.`);
          }
          return {
            id: childId,
            name: string(child.name, `${childPath}.name`),
            description: string(child.description, `${childPath}.description`),
          };
        });
    modules.set(string(id, "Module ID"), {
      id,
      name: string(module.name, `${path}.name`),
      description: string(module.description, `${path}.description`),
      ...(submodules?.length ? { submodules } : {}),
    });
  }
  return modules;
}

export const defaultBranchPrefix = "feature/";

export const defaultPrefixSettings = { mustPickModule: true, includeGeneralQuestions: true };

export type BranchPrefix = typeof defaultPrefixSettings & {
  prefix: string;
  label: string;
  description: string;
};

function optionalBoolean(value: unknown, path: string, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "boolean") {
    throw new Error(`${path} must be a boolean.`);
  }
  return value;
}

export function parseBranchPrefixes(input: unknown): BranchPrefix[] | undefined {
  const { branchPrefixes } = object(input, "Questionnaire");
  if (branchPrefixes === undefined) {
    return undefined;
  }
  const entries = list(branchPrefixes, "Questionnaire.branchPrefixes");
  if (!entries.length) {
    throw new Error("Questionnaire.branchPrefixes must contain at least one entry.");
  }
  const prefixes = new Set<string>();
  return entries.map((entry, index) => {
    const path = `Questionnaire.branchPrefixes[${index}]`;
    const item = object(entry, path);
    const prefix = string(item.prefix, `${path}.prefix`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(prefix)) {
      throw new Error(`${path}.prefix must be a lowercase branch prefix ending in "/".`);
    }
    uniqueId(prefix, prefixes, "Questionnaire.branchPrefixes");
    return { prefix, label: string(item.label, `${path}.label`),
      description: string(item.description, `${path}.description`),
      mustPickModule: optionalBoolean(item.mustPickModule, `${path}.mustPickModule`, defaultPrefixSettings.mustPickModule),
      includeGeneralQuestions: optionalBoolean(item.includeGeneralQuestions,
        `${path}.includeGeneralQuestions`, defaultPrefixSettings.includeGeneralQuestions),
    };
  });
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
  branchPrefixes = parseBranchPrefixes(input),
): Question[] {
  const questionnaire = object(input, "Questionnaire");
  const questionIds = new Set<string>();
  const prefixReferences = new Set(branchPrefixes?.map(({ prefix }) => prefix) ?? [defaultBranchPrefix]);
  const moduleReferences = new Set(modules.keys());
  for (const module of modules.values()) {
    for (const child of module.submodules ?? []) {
      moduleReferences.add(`${module.id}/${child.id}`);
    }
  }
  function parseQuestion(value: unknown, pathAtIndex: string): Question {
    const question = object(value, pathAtIndex);
    const id = string(question.id, `${pathAtIndex}.id`);
    const path = `Question "${id}"`;
    uniqueId(id, questionIds, "Questionnaire");

    const moduleIds = question.modules === undefined
      ? undefined
      : list(question.modules, `${path}.modules`).map((value) => {
          const moduleId = string(value, `${path}.modules entry`);
          if (!moduleReferences.has(moduleId)) {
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
    const prefixes = question.prefixes === undefined ? undefined
      : list(question.prefixes, `${path}.prefixes`).map((value) => {
          const prefix = string(value, `${path}.prefixes entry`);
          if (!prefixReferences.has(prefix)) {
            throw new Error(`${path} references unknown branch prefix "${prefix}".`);
          }
          return prefix;
        });

    return { id, prompt: string(question.prompt, `${path}.prompt`), modules: moduleIds,
      ...(prefixes === undefined ? {} : { prefixes }), options };
  }

  const scoped = list(questionnaire.moduleQuestions, "Questionnaire.moduleQuestions");
  const general = questionnaire.generalQuestions === undefined
    ? []
    : list(questionnaire.generalQuestions, "Questionnaire.generalQuestions");
  const generalQuestions = general
    .map((value, index) => {
      const question = parseQuestion(value, `generalQuestions[${index}]`);
      if (question.modules !== undefined) {
        throw new Error(`General question "${question.id}" must not specify modules.`);
      }
      if (question.prefixes !== undefined) {
        throw new Error(`General question "${question.id}" must not specify prefixes.`);
      }
      return question;
    });
  const prefixEntries = questionnaire.branchPrefixQuestions === undefined ? []
    : list(questionnaire.branchPrefixQuestions, "Questionnaire.branchPrefixQuestions");
  const prefixQuestions = prefixEntries.map((value, index) => {
    const question = parseQuestion(value, `branchPrefixQuestions[${index}]`);
    if (!question.prefixes?.length || question.modules !== undefined) {
      throw new Error(`Branch prefix question "${question.id}" must specify at least one prefix and omit modules.`);
    }
    return question;
  });
  const moduleQuestions = scoped.map((value, index) => {
    const question = parseQuestion(value, `moduleQuestions[${index}]`);
    if (!question.modules?.length) {
      throw new Error(`Module question "${question.id}" must specify at least one module.`);
    }
    if (question.prefixes !== undefined) {
      throw new Error(`Module question "${question.id}" must not specify prefixes.`);
    }
    return question;
  });
  return [...generalQuestions, ...prefixQuestions, ...moduleQuestions];
}

const moduleCatalogPath = "config/gdw/modules.jsonc";
const branchRulesPath = "config/gdw/branch-rules.jsonc";

export class ProjectConfigurationError extends Error {
  constructor(
    readonly file: string,
    readonly problem: "missing" | "unreadable" | "invalid-json" | "invalid" | "invalid-version-range",
    message?: string,
  ) {
    super(message);
  }
}

export class GdwVersionMismatchError extends Error {
  constructor(
    readonly file: string,
    readonly installed: string,
    readonly required: string,
    readonly tooOld: boolean,
  ) {
    super(`GDW ${installed} does not satisfy ${required} in ${file}.`);
  }
}

async function readProjectJsonc(root: string, file: string): Promise<unknown> {
  let text: string;
  try {
    const target = await realpath(join(root, file));
    const fromRoot = relative(root, target);
    if (isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith(".." + sep)) {
      throw new ProjectConfigurationError(file, "unreadable");
    }
    text = await readFile(target, "utf8");
  } catch (error) {
    if (error instanceof ProjectConfigurationError) {
      throw error;
    }
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    throw new ProjectConfigurationError(file, missing ? "missing" : "unreadable");
  }

  try {
    const source = text.replace(/^\uFEFF/, "");
    const errors: ParseError[] = [];
    const result: unknown = parse(source, errors, { allowTrailingComma: true });
    if (errors.length) {
      throw new SyntaxError("Invalid JSONC.");
    }
    return result;
  } catch {
    throw new ProjectConfigurationError(file, "invalid-json");
  }
}

function validateProjectFile<T>(file: string, validate: () => T): T {
  try {
    return validate();
  } catch (error) {
    throw new ProjectConfigurationError(file, "invalid", error instanceof Error ? error.message : String(error));
  }
}

export async function loadProjectConfiguration(root: string, installedVersion: string) {
  const repositoryRoot = await realpath(root);
  const rules = await readProjectJsonc(repositoryRoot, branchRulesPath);
  const { requiredGdwVersion, createBranchDirectory, rulesetMetadata } = validateProjectFile(branchRulesPath, () => object(rules, "Questionnaire"));
  if (requiredGdwVersion !== undefined) {
    if (typeof requiredGdwVersion !== "string" || !requiredGdwVersion.trim() || validRange(requiredGdwVersion) === null) {
      throw new ProjectConfigurationError(branchRulesPath, "invalid-version-range",
        "requiredGdwVersion must be a nonempty SemVer range.");
    }
    if (!satisfies(installedVersion, requiredGdwVersion)) {
      const minimum = minVersion(requiredGdwVersion);
      throw new GdwVersionMismatchError(branchRulesPath, installedVersion, requiredGdwVersion,
        minimum !== null && lt(installedVersion, minimum));
    }
  }

  const catalog = await readProjectJsonc(repositoryRoot, moduleCatalogPath);
  const modules = validateProjectFile(moduleCatalogPath, () => parseModuleCatalog(catalog));
  return validateProjectFile(branchRulesPath, () => {
    const branchPrefixes = parseBranchPrefixes(rules);
    return {
      modules,
      questions: parseQuestionnaire(rules, modules, branchPrefixes),
      guidePath: parseGuidePath(rules),
      rulesetMetadata: parseRulesetMetadata(rulesetMetadata),
      createBranchDirectory: optionalBoolean(createBranchDirectory, "Questionnaire.createBranchDirectory", false),
      branchPrefixes,
    };
  });
}
