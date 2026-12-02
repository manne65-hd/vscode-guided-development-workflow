import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { guidePathParts } from "./guide-path.js";

export class GuideAlreadyExistsError extends Error {}

export async function hasGitRootMarker(root: string): Promise<boolean> {
  try {
    const marker = await lstat(join(root, ".git"));
    return marker.isDirectory() || marker.isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

export async function saveGuide(root: string, guidePath: string, content: string): Promise<string> {
  const parts = guidePathParts(guidePath);
  let parent = await realpath(root);

  for (const part of parts.slice(0, -1)) {
    const directory = join(parent, part);
    try {
      await mkdir(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
    }
    const info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error(`Guide directory is not a regular directory: ${directory}`);
    }
    parent = directory;
  }

  const target = join(parent, parts[parts.length - 1]);
  try {
    await writeFile(target, content, { encoding: "utf8", flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new GuideAlreadyExistsError(target);
    }
    throw error;
  }
  return target;
}
