import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execGit = promisify(execFile);

export const gitStatusArgs = [
  "--no-optional-locks", "-c", "core.fsmonitor=false",
  "status", "--short", "--branch", "--untracked-files=normal",
] as const;

export const remoteMainArgs = [
  "-c", "credential.helper=", "-c", "credential.interactive=false",
  "ls-remote", "--exit-code", "--upload-pack=git-upload-pack", "origin", "refs/heads/main",
] as const;

export function runGit(root: string, args: readonly string[], env?: NodeJS.ProcessEnv) {
  return execGit("git", [...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 15_000,
    windowsHide: true,
    env,
  });
}

export function readGitStatus(root: string): Promise<{ stdout: string; stderr: string }> {
  return runGit(root, gitStatusArgs);
}

export async function isOnMain(root: string): Promise<boolean> {
  try {
    const { stdout } = await runGit(root, ["symbolic-ref", "--quiet", "HEAD"]);
    return stdout.trim() === "refs/heads/main";
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) {
      return false;
    }
    throw error;
  }
}

export type MainComparison = "same" | "different" | "unavailable";

export async function compareMainWithOrigin(root: string, localCommit?: string): Promise<MainComparison> {
  try {
    const local = localCommit ?? (await runGit(root, ["show-ref", "--verify", "--hash", "refs/heads/main"])).stdout.trim();
    await runGit(root, ["remote", "get-url", "origin"]);
    const { stdout: remote } = await runGit(root, remoteMainArgs, {
      ...process.env,
      GIT_ALLOW_PROTOCOL: "https:file",
      GIT_TERMINAL_PROMPT: "0",
      GIT_ASKPASS: "",
      SSH_ASKPASS: "",
    });
    const [remoteCommit, ref] = remote.trim().split("\t");
    if (ref !== "refs/heads/main" || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(remoteCommit)) {
      return "unavailable";
    }
    return local === remoteCommit ? "same" : "different";
  } catch {
    return "unavailable";
  }
}
