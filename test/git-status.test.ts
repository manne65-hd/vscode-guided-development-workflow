import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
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
