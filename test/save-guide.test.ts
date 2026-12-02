import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseGuidePath } from "../src/configuration.js";
import { GuideAlreadyExistsError, hasGitRootMarker, saveGuide } from "../src/save-guide.js";

test("the guide path defaults to the branch guides folder and accepts a custom path", () => {
  assert.equal(parseGuidePath({}), ".branch-guides/BRANCH_GUIDE.md");
  assert.equal(parseGuidePath({ guidePath: "docs/Feature guide.md" }), "docs/Feature guide.md");
});

test("unsafe paths and non-Markdown targets are rejected", () => {
  for (const guidePath of [
    "../guide.md", "/guide.md", "C:/guide.md", "docs\\guide.md", "docs//guide.md",
    ".git/guide.md", "docs/NUL.md", "guide.txt", null,
  ]) {
    assert.throws(() => parseGuidePath({ guidePath }), /guidePath/);
  }
});

test("saving creates a UTF-8 guide at the default path and preserves it on collision", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "gdw-guide-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = parseGuidePath({});
  const content = "# Wareneingang – Überblick\n";
  const saved = await saveGuide(root, path, content);

  assert.equal(await readFile(saved, "utf8"), content);
  assert.deepEqual(await readdir(join(root, ".branch-guides")), ["BRANCH_GUIDE.md"]);
  await assert.rejects(saveGuide(root, path, "# Replacement"), GuideAlreadyExistsError);
  assert.equal(await readFile(saved, "utf8"), content);
});

test("saving supports a custom nested path and leaves only one concurrent result", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "gdw-guide-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = parseGuidePath({ guidePath: "docs/decisions/Feature guide.md" });
  const results = await Promise.allSettled([
    saveGuide(root, path, "# First"),
    saveGuide(root, path, "# Second"),
  ]);

  const rejected = results.filter((result) => result.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.ok(rejected[0].reason instanceof GuideAlreadyExistsError);
  assert.match(await readFile(join(root, path), "utf8"), /^# (First|Second)$/);
});

test("saving rejects a directory link to a location outside the root", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "gdw-guide-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = join(temp, "repo");
  await mkdir(root);
  const outside = join(temp, "outside");
  await mkdir(outside);
  await symlink(outside, join(root, "docs"), process.platform === "win32" ? "junction" : "dir");

  await assert.rejects(saveGuide(root, "docs/guide.md", "# Guide"), /not a regular directory/);
  assert.deepEqual(await readdir(outside), []);
});

test("a folder without a Git marker is handled as a non-repository", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "gdw-guide-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  assert.equal(await hasGitRootMarker(root), false);
  await mkdir(join(root, ".git"));
  assert.equal(await hasGitRootMarker(root), true);
});
