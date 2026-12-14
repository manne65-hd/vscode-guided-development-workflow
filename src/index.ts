import type { Question, RulesetMetadata } from "./configuration.js";

type GuideContext = {
  title: string;
  summary?: string;
  rulesetMetadata?: RulesetMetadata;
  prefix?: string;
  includeGeneralQuestions?: boolean;
  module?: { id: string; name: string; parentId?: string };
  git?: {
    baseBranch: string;
    baseCommit: string;
    updateOutcome: string;
    branchName: string;
  };
};

export function questionsForModule(
  questions: readonly Question[],
  moduleId: string | undefined,
  parentId?: string,
  prefix?: string,
  includeGeneralQuestions = true,
): Question[] {
  const selected = questions.filter((question) =>
    question.prefixes ? prefix !== undefined && question.prefixes.includes(prefix)
      : question.modules !== undefined || includeGeneralQuestions);
  if (parentId !== undefined) {
    return [
      ...selected.filter((question) => question.modules === undefined),
      ...selected.filter((question) => question.modules?.includes(parentId)),
      ...selected.filter((question) =>
        moduleId !== undefined && question.modules?.includes(moduleId) && !question.modules.includes(parentId)),
    ];
  }
  return selected.filter((question) =>
    question.modules === undefined || (moduleId !== undefined && question.modules.includes(moduleId)));
}

function singleLine(value: string): string {
  return value.trim().replace(/\r\n|\r|\n/g, " ");
}

function inlineText(value: string): string {
  return singleLine(value).replace(/[\\`*_\[\]<>~&]/g, "\\$&");
}

export function generateGuide(
  context: GuideContext,
  questions: readonly Question[],
  answers: ReadonlyMap<string, string>,
): string {
  const applicable = questionsForModule(
    questions, context.module?.id, context.module?.parentId, context.prefix, context.includeGeneralQuestions,
  );
  const selected = applicable.map((question) => {
    const answer = answers.get(question.id);
    const option = question.options.find((option) => option.id === answer);
    if (!option) {
      throw new Error(`Question "${question.id}" requires a valid answer.`);
    }
    return { question, option };
  });

  const lines = [
    `# ${singleLine(context.title)}`,
  ];
  if (context.summary?.trim()) {
    lines.push("", context.summary.trim());
  }
  if (context.module || context.git) {
    lines.push("", "## Context", "");
  }
  if (context.module) {
    lines.push(`- Module: ${singleLine(context.module.name)} (\`${context.module.id}\`)`);
  }
  if (context.git) {
    const { baseBranch, baseCommit, updateOutcome, branchName } = context.git;
    lines.push(
      `- Base: \`${baseBranch}\` at \`${baseCommit}\``,
      `- Base update: ${singleLine(updateOutcome)}`,
      `- Branch: \`${branchName}\``,
    );
  }

  const sections = [
    { title: "Answers", prefix: "- ", items: selected.map(({ question, option }) =>
      `${question.prompt} — ${option.label}`) },
    { title: "Development guidance", prefix: "- ", items: selected.flatMap(({ option }) =>
      option.guidance ?? []) },
    { title: "AI implementation instructions", prefix: "- ", items: selected.flatMap(({ option }) =>
      option.aiInstructions ?? []) },
    { title: "Acceptance checklist", prefix: "- [ ] ", items: selected.flatMap(({ option }) =>
      option.checklist ?? []) },
  ];

  for (const { title, prefix, items } of sections) {
    if (items.length > 0) {
      lines.push("", `## ${title}`, "", ...items.map((item) => prefix + singleLine(item)));
    }
  }
  if (context.rulesetMetadata) {
    const { name, version, date, author } = context.rulesetMetadata;
    lines.push("", "---", "",
      `*Created using ${inlineText(name)} (${inlineText(version)}), dated ${inlineText(date)}, authored by ${inlineText(author)}.*`);
  }
  return lines.join("\n") + "\n";
}
