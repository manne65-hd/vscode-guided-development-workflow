import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { compileFunction } from "node:vm";
import { compareMainWithOrigin, isOnMain, readGitStatus } from "../src/git-status.js";

test("Git status reports the branch and untracked files in the selected repository", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "gdw git status "));
  t.after(() => rm(root, { recursive: true, force: true }));
  await promisify(execFile)("git", ["init", "--initial-branch=sample"], { cwd: root });

  const clean = await readGitStatus(root);
  assert.match(clean.stdout, /^## .*sample\s*$/);

  await writeFile(join(root, "example.txt"), "synthetic fixture");
  const dirty = await readGitStatus(root);
  assert.match(dirty.stdout, /^\?\? example\.txt\s*$/m);
});

test("Git status reports a Git failure for a folder outside a repository", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "gdw-git-status-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(readGitStatus(root), { code: 128 });
});

test("main is the recommended branch without restricting other branches", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "gdw-main-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = promisify(execFile);
  await git("git", ["init", "--initial-branch=main"], { cwd: root });
  assert.equal(await isOnMain(root), true);

  await git("git", ["symbolic-ref", "HEAD", "refs/heads/feature/example"], { cwd: root });
  assert.equal(await isOnMain(root), false);
});

test("comparison queries origin live without updating remote-tracking refs", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "gdw-origin-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const project = join(temp, "project");
  const remote = join(temp, "origin.git");
  const git = promisify(execFile);
  await git("git", ["init", "--initial-branch=main", project], { cwd: temp });
  await git("git", ["init", "--bare", "--initial-branch=main", remote], { cwd: temp });

  const commit = ["-c", "user.name=GDW Test", "-c", "user.email=gdw@example.invalid",
    "-c", "commit.gpgSign=false", "commit", "--allow-empty", "-m"];
  await git("git", [...commit, "Initial"], { cwd: project });
  assert.equal(await compareMainWithOrigin(project), "unavailable");
  await git("git", ["remote", "add", "origin", remote], { cwd: project });
  await git("git", ["push", "origin", "main"], { cwd: project });
  const tracking = ["show-ref", "--hash", "--verify", "refs/remotes/origin/main"];
  const originalRef = await git("git", tracking, { cwd: project });
  assert.equal(await compareMainWithOrigin(project), "same");

  await git("git", [...commit, "Local change"], { cwd: project });
  assert.equal(await compareMainWithOrigin(project), "different");
  await git("git", ["--git-dir", remote, "fetch", project, "main:main"], { cwd: temp });
  await git("git", ["update-ref", "refs/heads/main", originalRef.stdout.trim()], { cwd: project });
  assert.equal(await compareMainWithOrigin(project), "different");

  const changedRef = await git("git", tracking, { cwd: project });
  assert.equal(changedRef.stdout, originalRef.stdout);
});

test("HTTPS verification uses Git's existing helper outside the repository without prompting", async () => {
  const localCommit = "a".repeat(40);
  const remoteUrl = "https://example.invalid/team/private-dummy.git";
  const root = join(tmpdir(), "gdw-synthetic-repository");
  const calls: { args: string[]; cwd: string; env?: NodeJS.ProcessEnv }[] = [];
  let remoteAvailable = true;
  const run = async (_file: string, args: string[], options: { cwd: string; env?: NodeJS.ProcessEnv }) => {
    calls.push({ args, ...options });
    if (args[0] === "remote") {
      return { stdout: remoteUrl + "\n" };
    }
    if (!remoteAvailable) {
      throw new Error("No saved credential");
    }
    return { stdout: localCommit + "\trefs/heads/main\n" };
  };

  const modulePath = require.resolve("../src/git-status.js");
  const exported: typeof import("../src/git-status.js") = {} as typeof import("../src/git-status.js");
  const init = compileFunction(readFileSync(modulePath, "utf8"), ["exports", "require"]);
  init(exported, (id: string) => id === "node:util" ? { promisify: () => run } : require(id));

  assert.equal(await exported.compareMainWithOrigin(root, localCommit), "same");
  const [discovery, remote] = calls;
  assert.equal(discovery.cwd, root);
  assert.notEqual(remote.cwd, root);
  assert.ok(remote.args.includes(remoteUrl));
  assert.ok(remote.args.includes("refs/heads/main"));
  assert.ok(remote.args.includes("credential.interactive=false"));
  assert.ok(!remote.args.includes("credential.helper="));
  assert.equal(remote.env?.GIT_TERMINAL_PROMPT, "0");
  assert.equal(remote.env?.GCM_INTERACTIVE, "false");
  assert.equal(remote.env?.GIT_ALLOW_PROTOCOL, "https");
  assert.equal(remote.env?.GIT_DIR, undefined);
  await assert.rejects(access(remote.cwd), { code: "ENOENT" });

  remoteAvailable = false;
  assert.equal(await exported.compareMainWithOrigin(root, localCommit), "unavailable");
  await assert.rejects(access(calls[3].cwd), { code: "ENOENT" });
});
