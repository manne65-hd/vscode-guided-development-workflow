import type { Question } from "./configuration.js";

type GuideContext = {
  title: string;
  summary?: string;
  module: { id: string; name: string; parentId?: string };
  git?: {
    baseBranch: string;
    baseCommit: string;
    updateOutcome: string;
    branchName: string;
  };
};

export function questionsForModule(
  questions: readonly Question[],
  moduleId: string,
  parentId?: string,
): Question[] {
  if (parentId !== undefined) {
    return [
      ...questions.filter((question) => question.modules === undefined),
      ...questions.filter((question) => question.modules?.includes(parentId)),
      ...questions.filter((question) =>
        question.modules?.includes(moduleId) && !question.modules.includes(parentId)),
    ];
  }
  return questions.filter((question) => question.modules?.includes(moduleId) ?? true);
}

function singleLine(value: string): string {
  return value.trim().replace(/\r\n|\r|\n/g, " ");
}

export function generateGuide(
  context: GuideContext,
  questions: readonly Question[],
  answers: ReadonlyMap<string, string>,
): string {
  const selected = questionsForModule(questions, context.module.id, context.module.parentId).map((question) => {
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
  lines.push(
    "",
    "## Context",
    "",
    `- Module: ${singleLine(context.module.name)} (\`${context.module.id}\`)`,
  );
  if (context.git) {
    const { baseBranch, baseCommit, updateOutcome, branchName } = context.git;
    lines.push(
      `- Base: \`${baseBranch}\` at \`${baseCommit}\``,
      `- Base update: ${singleLine(updateOutcome)}`,
      `- Feature branch: \`${branchName}\``,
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
  return lines.join("\n") + "\n";
}
