import { execFile } from "node:child_process";
import { mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execGit = promisify(execFile);

export const gitStatusArgs = [
  "--no-optional-locks", "-c", "core.fsmonitor=false",
  "status", "--short", "--branch", "--untracked-files=normal",
] as const;

export const remoteMainArgs = [
  "-c", "credential.interactive=false", "-c", "core.askPass=",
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

async function readOriginMain(root: string, url: string): Promise<string> {
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    GCM_INTERACTIVE: "false",
  };

  if (!/^https:\/\//i.test(url)) {
    const { stdout } = await runGit(root, ["-c", "credential.helper=", ...remoteMainArgs], {
      ...env,
      GIT_ALLOW_PROTOCOL: "file",
    });
    return stdout;
  }

  const remote = new URL(url);
  if (remote.username || remote.password) {
    throw new Error("Use a credential helper for HTTPS authentication.");
  }

  // Resolve origin in the selected repo, but load credential configuration outside it.
  const scratch = await mkdtemp(join(tmpdir(), "gdw-remote-"));
  const httpsEnv: NodeJS.ProcessEnv = {
    ...env,
    GIT_ALLOW_PROTOCOL: "https",
    GIT_CEILING_DIRECTORIES: dirname(scratch),
    GIT_CONFIG_COUNT: "0",
  };
  delete httpsEnv.GIT_DIR;
  delete httpsEnv.GIT_COMMON_DIR;
  delete httpsEnv.GIT_WORK_TREE;
  delete httpsEnv.GIT_CONFIG_PARAMETERS;

  try {
    const args = remoteMainArgs.map((arg) => arg === "origin" ? url : arg);
    const { stdout } = await runGit(scratch, args, httpsEnv);
    return stdout;
  } finally {
    await rmdir(scratch);
  }
}

export type MainComparison = "same" | "different" | "unavailable";

export async function compareMainWithOrigin(root: string, localCommit?: string): Promise<MainComparison> {
  try {
    const local = localCommit ?? (await runGit(root, ["show-ref", "--verify", "--hash", "refs/heads/main"])).stdout.trim();
    const { stdout: originUrl } = await runGit(root, ["remote", "get-url", "origin"]);
    const remote = await readOriginMain(root, originUrl.trimEnd());
    const [remoteCommit, ref] = remote.trim().split("\t");
    if (ref !== "refs/heads/main" || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(remoteCommit)) {
      return "unavailable";
    }
    return local === remoteCommit ? "same" : "different";
  } catch {
    return "unavailable";
  }
}
