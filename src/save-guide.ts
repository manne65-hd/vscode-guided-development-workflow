import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { guidePathParts } from "./guide-path.js";

export class GuideAlreadyExistsError extends Error {}
export class ArchiveDirectoryExistsError extends Error {}
export class GuideChangedError extends Error {}

type GuideSnapshot = {
  identity: string;
  content: Buffer;
  mode: number;
};

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

export async function hasGitRootMarker(root: string): Promise<boolean> {
  try {
    const marker = await lstat(join(root, ".git"));
    return marker.isDirectory() || marker.isFile();
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function resolveGuideTarget(
  root: string, guidePath: string, createParents: boolean, reserveFinalDirectory = false,
): Promise<string | undefined> {
  const parts = guidePathParts(guidePath);
  let parent = await realpath(root);

  for (const [index, part] of parts.slice(0, -1).entries()) {
    const directory = join(parent, part);
    if (createParents) {
      try {
        await mkdir(directory);
      } catch (error) {
        if (errorCode(error) !== "EEXIST") {
          throw error;
        }
        if (reserveFinalDirectory && index === parts.length - 2) {
          throw new ArchiveDirectoryExistsError(directory);
        }
      }
    }
    try {
      const info = await lstat(directory);
      if (!info.isDirectory()) {
        throw new Error(`Guide directory is not a regular directory: ${directory}`);
      }
    } catch (error) {
      if (!createParents && errorCode(error) === "ENOENT") {
        return undefined;
      }
      throw error;
    }
    parent = directory;
  }
  return join(parent, parts[parts.length - 1]);
}

export async function reserveArchiveDirectory(root: string, archivePath: string): Promise<string> {
  const target = await resolveGuideTarget(root, archivePath, true, true);
  if (!target) {
    throw new Error("Could not resolve the archive path.");
  }
  return dirname(target);
}

async function targetInfo(target: string) {
  try {
    const info = await lstat(target, { bigint: true });
    if (!info.isFile()) {
      throw new Error(`Guide target is not a regular file: ${target}`);
    }
    return {
      identity: [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":"),
      mode: Number(info.mode) & 0o777,
    };
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function readSnapshot(target: string): Promise<GuideSnapshot | undefined> {
  const before = await targetInfo(target);
  if (!before) {
    return undefined;
  }
  const content = await readFile(target);
  const after = await targetInfo(target);
  if (before.identity !== after?.identity) {
    throw new GuideChangedError(target);
  }
  return { ...before, content };
}

export async function inspectGuide(root: string, guidePath: string): Promise<GuideSnapshot | undefined> {
  const target = await resolveGuideTarget(root, guidePath, false);
  return target ? readSnapshot(target) : undefined;
}

export async function saveGuide(
  root: string, guidePath: string, content: string, existing?: GuideSnapshot,
): Promise<string> {
  if (existing) {
    const target = await resolveGuideTarget(root, guidePath, false);
    if (!target) {
      throw new GuideChangedError(guidePath);
    }
    const temporary = join(dirname(target), `.gdw-${randomUUID()}.tmp`);
    const file = await open(temporary, "wx", existing.mode);
    let renamed = false;
    try {
      try {
        await file.writeFile(content, "utf8");
      } finally {
        await file.close();
      }
      const current = await inspectGuide(root, guidePath);
      if (!current || current.identity !== existing.identity || !current.content.equals(existing.content)) {
        throw new GuideChangedError(target);
      }
      await rename(temporary, target);
      renamed = true;
    } finally {
      if (!renamed) {
        await unlink(temporary);
      }
    }
    return target;
  }

  const target = await resolveGuideTarget(root, guidePath, true);
  if (!target) {
    throw new Error("Could not resolve the guide path.");
  }
  try {
    await writeFile(target, content, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if (errorCode(error) === "EEXIST") {
      throw new GuideAlreadyExistsError(target);
    }
    throw error;
  }
  return target;
}
