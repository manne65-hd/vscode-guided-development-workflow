import { lstat, realpath } from "node:fs/promises";
import { relative } from "node:path";
import { compareMainWithOrigin, runGit } from "./git-status.js";

export type BaseProblem = "wrong-root" | "not-main" | "operation-in-progress" | "dirty"
  | "no-commit" | "different" | "unavailable" | "base-changed";

export type FeatureBase = { commit: string } | { problem: BaseProblem; branch?: string };

export function suggestBranchSuffix(moduleId: string | undefined, title: string, submoduleId?: string): string {
  function slug(text: string): string {
    return text.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe")
      .replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFKD")
      .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  const task = slug(title) || "task";
  if (moduleId === undefined) {
    return task;
  }
  const moduleSlug = slug(moduleId) || "module";
  const modulePath = submoduleId === undefined
    ? moduleSlug
    : `${moduleSlug}/${slug(submoduleId) || "submodule"}`;
  return `${modulePath}/${task}`;
}

async function currentMainCommit(root: string): Promise<string | undefined> {
  const { stdout } = await runGit(root, ["branch", "--show-current"]);
  if (stdout.trim() !== "main") {
    return undefined;
  }
  const { stdout: commit } = await runGit(root, ["rev-parse", "--verify", "HEAD"]);
  return commit.trim();
}

async function hasWorkingTreeChanges(root: string): Promise<boolean> {
  const { stdout } = await runGit(root, [
    "--no-optional-locks", "-c", "core.fsmonitor=false", "status",
    "--porcelain=v1", "--untracked-files=normal", "--ignore-submodules=none",
  ]);
  return stdout.length > 0;
}

async function inspectWorkingTree(root: string): Promise<
  { branch: string } | { problem: BaseProblem; branch?: string }
> {
  const { stdout: top } = await runGit(root, ["rev-parse", "--show-toplevel"]);
  if (relative(await realpath(root), await realpath(top.trimEnd())) !== "") {
    return { problem: "wrong-root" };
  }

  const { stdout: branch } = await runGit(root, ["branch", "--show-current"]);
  const operations = ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "BISECT_START",
    "rebase-apply", "rebase-merge", "sequencer"];
  const { stdout: paths } = await runGit(root, [
    "rev-parse", "--path-format=absolute", ...operations.flatMap((name) => ["--git-path", name]),
  ]);
  for (const path of paths.trimEnd().split(/\r?\n/)) {
    try {
      await lstat(path);
      return { problem: "operation-in-progress" };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  if (await hasWorkingTreeChanges(root)) {
    return { problem: "dirty", branch: branch.trim() };
  }
  return { branch: branch.trim() };
}

export async function inspectFeatureBase(root: string): Promise<FeatureBase> {
  const workingTree = await inspectWorkingTree(root);
  if ("problem" in workingTree) {
    return workingTree;
  }
  if (workingTree.branch !== "main") {
    return workingTree.branch ? { problem: "not-main", branch: workingTree.branch } : { problem: "not-main" };
  }

  let commit: string | undefined;
  try {
    commit = await currentMainCommit(root);
  } catch (error) {
    if ((error as { code?: unknown }).code === 128) {
      return { problem: "no-commit" };
    }
    throw error;
  }
  if (!commit) {
    return { problem: "base-changed" };
  }

  const comparison = await compareMainWithOrigin(root, commit);
  if (comparison !== "same") {
    return { problem: comparison };
  }
  if (await hasWorkingTreeChanges(root)) {
    return { problem: "dirty" };
  }
  return (await currentMainCommit(root)) === commit ? { commit } : { problem: "base-changed" };
}

export const switchToMainArgs = [
  "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "switch",
  "--no-guess", "--no-overwrite-ignore", "--no-recurse-submodules", "main",
] as const;

export async function switchToMain(root: string, expectedBranch: string): Promise<BaseProblem | undefined> {
  const workingTree = await inspectWorkingTree(root);
  if ("problem" in workingTree) {
    return workingTree.problem;
  }
  if (workingTree.branch !== expectedBranch) {
    return "base-changed";
  }
  await runGit(root, switchToMainArgs);
}

export async function checkFeatureBranchName(root: string, name: string): Promise<"invalid" | "taken" | undefined> {
  if (!name || name.startsWith("-") || name.includes("@{") || /\s/u.test(name)) {
    return "invalid";
  }
  try {
    const { stdout } = await runGit(root, ["check-ref-format", "--branch", name]);
    if (stdout.trimEnd() !== name) {
      return "invalid";
    }
  } catch (error) {
    if ((error as { code?: unknown }).code === 128) {
      return "invalid";
    }
    throw error;
  }

  const { stdout } = await runGit(root, ["for-each-ref", "--format=%(refname)", "refs/heads"]);
  const ref = `refs/heads/${name}`;
  if (stdout.split(/\r?\n/).some((other) =>
    other === ref || other.startsWith(ref + "/") || ref.startsWith(other + "/"),
  )) {
    return "taken";
  }
}

export function featureBranchArgs(name: string, baseCommit: string): string[] {
  return ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "switch",
    "--no-guess", "--no-track", "-c", name, baseCommit];
}

export async function createFeatureBranch(root: string, name: string, baseCommit: string): Promise<void> {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(baseCommit) || !name || name.startsWith("-")) {
    throw new Error("Invalid branch creation arguments.");
  }
  await runGit(root, featureBranchArgs(name, baseCommit));
}
