export const defaultGuidePath = ".ai-local/BRANCH_GUIDE.md";

export function branchHistoryGuidePath(branchName: string, createdAt: Date, createBranchDirectory = false): string {
  const [prefix, ...segments] = branchName.split("/");
  if (!prefix || segments.length === 0 || segments.some((segment) => !segment)) {
    throw new Error("Branch history requires a prefix and a branch suffix.");
  }

  const minute = createdAt.toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const stem = `.branch-history/open/${prefix}/${segments.join("--")}_${minute}`;
  const path = createBranchDirectory ? `${stem}/BRANCH_GUIDE.md` : `${stem}.md`;
  guidePathParts(path);
  return path;
}

export function guidePathParts(path: string): string[] {
  const parts = path.split("/");
  for (const part of parts) {
    if (
      !part || part === "." || part === ".." ||
      /[<>:"\\|?*\u0000-\u001f]/u.test(part) ||
      /[. ]$/u.test(part) || /^\.git$/iu.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part)
    ) {
      throw new Error("guidePath must be a repository-relative Markdown path with safe path components.");
    }
  }
  if (!path.toLowerCase().endsWith(".md")) {
    throw new Error("guidePath must end in .md.");
  }
  return parts;
}
