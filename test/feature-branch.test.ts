import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { checkFeatureBranchName, createFeatureBranch, inspectFeatureBase, suggestBranchSuffix, switchToMain } from "../src/feature-branch.js";
import { parseGuidePath } from "../src/configuration.js";
import { branchHistoryGuidePath } from "../src/guide-path.js";
import { saveGuide } from "../src/save-guide.js";

const git = promisify(execFile);

test("branch suggestions keep text readable in kebab-case and provide a fallback", () => {
  assert.equal(suggestBranchSuffix("Inventory", "Bestände   anzeigen"), "inventory/bestaende-anzeigen");
  assert.equal(suggestBranchSuffix("Stock_Updates", "Éditer déjà"), "stock-updates/editer-deja");
  assert.equal(suggestBranchSuffix("inventory", "!?"), "inventory/task");
  assert.equal(suggestBranchSuffix(undefined, "Update examples"), "update-examples");
});

test("feature branch preflight requires current, clean main with no Git operation in progress", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "gdw-feature-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = join(temp, "project");
  const remote = join(temp, "origin.git");
  await git("git", ["init", "--initial-branch=main", root], { cwd: temp });
  await git("git", ["init", "--bare", "--initial-branch=main", remote], { cwd: temp });
  const commands = (args: string[]) => git("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: root });
  const commitArgs = ["-c", "user.name=GDW Test", "-c", "user.email=gdw@example.invalid",
    "-c", "commit.gpgSign=false", "commit", "--allow-empty", "-m"];

  assert.deepEqual(await inspectFeatureBase(root), { problem: "no-commit" });
  await writeFile(join(root, ".gitignore"), "/.ai-local/\n");
  await commands(["add", "--", ".gitignore"]);
  await commands([...commitArgs, "Initial"]);
  assert.deepEqual(await inspectFeatureBase(root), { problem: "unavailable" });
  await commands(["remote", "add", "origin", remote]);
  await commands(["push", "origin", "main"]);
  const { stdout } = await commands(["rev-parse", "HEAD"]);
  const commit = stdout.trim();
  assert.deepEqual(await inspectFeatureBase(root), { commit });

  const dirty = join(root, "dirty.txt");
  await writeFile(dirty, "local untracked content");
  assert.deepEqual(await inspectFeatureBase(root), { problem: "dirty", branch: "main" });
  await unlink(dirty);
  const marker = join(root, ".git", "CHERRY_PICK_HEAD");
  await writeFile(marker, commit + "\n");
  assert.deepEqual(await inspectFeatureBase(root), { problem: "operation-in-progress" });
  await unlink(marker);
  await commands(["switch", "--detach"]);
  assert.deepEqual(await inspectFeatureBase(root), { problem: "not-main" });
  await commands(["switch", "main"]);

  await commands([...commitArgs, "Local change"]);
  assert.deepEqual(await inspectFeatureBase(root), { problem: "different" });
  await commands(["push", "origin", "main"]);
  const base = await inspectFeatureBase(root);
  assert.ok("commit" in base);
  const name = "feature/inventory/show-stock";
  assert.equal(await checkFeatureBranchName(root, "bad name"), "invalid");
  assert.equal(await checkFeatureBranchName(root, "feature/a..b"), "invalid");
  assert.equal(await checkFeatureBranchName(root, name), undefined);
  assert.equal((await commands(["branch", "--show-current"])).stdout.trim(), "main");

  await createFeatureBranch(root, name, base.commit);
  assert.equal((await commands(["branch", "--show-current"])).stdout.trim(), name);
  assert.equal((await commands(["rev-parse", "HEAD"])).stdout.trim(), base.commit);
  assert.equal((await commands(["rev-parse", "main"])).stdout.trim(), base.commit);
  const content = "# Feature guide\n";
  const saved = await saveGuide(root, parseGuidePath({}), content);
  const archive = await saveGuide(root, branchHistoryGuidePath(name, new Date("2026-12-11T18:42:00Z")), content);
  assert.equal(await readFile(saved, "utf8"), content);
  assert.equal(await readFile(archive, "utf8"), content);
  assert.equal((await commands(["status", "--short"])).stdout.trim(), "?? .branch-history/");
  assert.equal(await checkFeatureBranchName(root, name), "taken");
  assert.equal(await checkFeatureBranchName(root, "feature/inventory"), "taken");
  assert.deepEqual(await inspectFeatureBase(root), { problem: "dirty", branch: name });
  assert.equal(await switchToMain(root, name), "dirty");
  assert.equal((await commands(["branch", "--show-current"])).stdout.trim(), name);
  assert.equal(await readFile(saved, "utf8"), "# Feature guide\n");

  await commands(["add", "--", archive]);
  await commands([...commitArgs, "Save feature guide locally"]);
  const featureCommit = (await commands(["rev-parse", "HEAD"])).stdout.trim();
  assert.deepEqual(await inspectFeatureBase(root), { problem: "not-main", branch: name });
  assert.equal(await switchToMain(root, "feature/some-other-branch"), "base-changed");
  assert.equal(await switchToMain(root, name), undefined);
  assert.equal((await commands(["branch", "--show-current"])).stdout.trim(), "main");
  assert.equal((await commands(["rev-parse", "HEAD"])).stdout.trim(), base.commit);
  assert.equal((await commands(["rev-parse", name])).stdout.trim(), featureCommit);
});
