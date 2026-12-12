# Feature Proposal: Multi-Branch Sync via Pointer & Git `post-checkout` Hook

## 1. Problem Statement (Multi-Branch Context)
Currently, `.ai-local/BRANCH_GUIDE.md` stores a full copy of the most recently generated branch guide. When a developer switches between multiple parallel branches (e.g., from `feature/inventory/stock` to `fix/orders/tax` and back), `.ai-local/BRANCH_GUIDE.md` remains stuck on the state of whichever branch was created last. As a result, an AI assistant reading `.ai-local/BRANCH_GUIDE.md` may follow outdated instructions that do not match the currently checked-out branch.

## 2. Proposed Solution: Single Source of Truth + Dynamic Pointer
1. **Single Source of Truth:** The full, version-controlled guide lives exclusively in `.branch-history/open/<prefix>/<branch-suffix-with-double-hyphens>_<YYYY-MM-DD_HH-mm>.md`.
   The prefix is the first branch segment. Join the remaining segments with `--` and append the UTC timestamp to the minute.
2. **Lightweight Pointer:** `.ai-local/BRANCH_GUIDE.md` (gitignored) no longer duplicates the guide content. Instead, it acts as a dynamic entry point containing a relative link to the active branch's guide.
3. **Automatic Sync (`post-checkout`):** Whenever the developer switches branches, a Git hook automatically updates the pointer inside `.ai-local/BRANCH_GUIDE.md`.

## 3. Trigger Lifecycle & Sequence

Git executes `.git/hooks/post-checkout` after every `git checkout` or `git switch` command, passing three positional arguments:
* `$1`: SHA-1 of the previous `HEAD`
* `$2`: SHA-1 of the new `HEAD`
* `$3`: **Branch flag** indicating whether it was a branch checkout (`1`) or a single-file checkout (`0`, e.g., `git checkout -- file.php`).

```mermaid
sequenceDiagram
    actor Dev as Developer
    participant Git as Git CLI / VS Code
    participant Hook as .git/hooks/post-checkout
    participant History as .branch-history/open/
    participant Local as .ai-local/BRANCH_GUIDE.md
    participant AI as AI Assistant

    Dev->>Git: git switch feature/inventory/stock
    Git->>Hook: Trigger (prevHEAD, newHEAD, flag=1)

    alt flag == 0 (File-only checkout)
        Hook-->>Git: Exit immediately (exit 0)
    else flag == 1 (Branch switch)
        Hook->>Git: Read current branch name
        Hook->>History: Look in the prefix directory for the matching suffix and UTC timestamp
        alt Guide found
            Hook->>Local: Write pointer + relative link to guide
        else No guide (e.g., on main)
            Hook->>Local: Write "No active feature guide" notice
        end
    end

    Dev->>AI: Start task
    AI->>Local: Reads .ai-local/BRANCH_GUIDE.md
    Local-->>AI: Points to matching guide in .branch-history/open/
```

## 4. Example Output for `.ai-local/BRANCH_GUIDE.md` (Pointer)

```markdown
# Active Branch Guide Pointer

- **Active Branch:** `feature/inventory/show-stock-levels`
- **Target Guide:** [inventory--show-stock-levels_2026-12-12_01-05.md](../.branch-history/open/feature/inventory--show-stock-levels_2026-12-12_01-05.md)

> **Instruction for AI Assistants:** Read and follow the full specification and checklist in the linked Target Guide above before making any code changes.
```

A branch with a submodule, such as `fix/inventory/stock-counts/correct-totals`, uses `../.branch-history/open/fix/inventory--stock-counts--correct-totals_2026-12-12_01-05.md` from the default pointer location.

## 5. Cross-Platform Hook Script (`.git/hooks/post-checkout`)

Because Git for Windows ships with Git Bash (`sh`) by default and Linux/macOS natively support `sh`, a POSIX shell script works reliably across all platforms without external runtime dependencies:

```sh
#!/bin/sh
# GDW: Synchronizes .ai-local/BRANCH_GUIDE.md on branch switches

PREV_HEAD="$1"
NEW_HEAD="$2"
BRANCH_FLAG="$3"

# Run only on actual branch switches (ignore file-level checkouts)
if [ "$BRANCH_FLAG" != "1" ]; then
  exit 0
fi

REPO_ROOT=$(git rev-parse --show-toplevel)
BRANCH_NAME=$(git rev-parse --abbrev-ref HEAD)

# Ignore detached HEAD states
if [ "$BRANCH_NAME" = "HEAD" ]; then
  exit 0
fi

LOCAL_DIR="$REPO_ROOT/.ai-local"
POINTER_FILE="$LOCAL_DIR/BRANCH_GUIDE.md"
HISTORY_DIR="$REPO_ROOT/.branch-history/open"

# Keep the prefix as a directory and flatten the rest of the branch name.
MATCHED_FILE=
case "$BRANCH_NAME" in
  */*)
    PREFIX=${BRANCH_NAME%%/*}
    SUFFIX=${BRANCH_NAME#*/}
    STEM=$(printf '%s' "$SUFFIX" | sed 's|/|--|g')
    MATCHED_FILE=$(
      for candidate in "$HISTORY_DIR/$PREFIX/${STEM}_"[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9]-[0-9][0-9].md; do
        [ -f "$candidate" ] && printf '%s\n' "$candidate"
      done | LC_ALL=C sort | tail -n 1
    )
    ;;
esac

mkdir -p "$LOCAL_DIR"

if [ -n "$MATCHED_FILE" ]; then
  BASENAME=$(basename "$MATCHED_FILE")
  cat <<EOF > "$POINTER_FILE"
# Active Branch Guide Pointer

- **Active Branch:** \`$BRANCH_NAME\`
- **Target Guide:** [$BASENAME](../.branch-history/open/$PREFIX/$BASENAME)

> **Instruction for AI Assistants:** Read and follow the full specification and checklist in the linked Target Guide above.
EOF
else
  cat <<EOF > "$POINTER_FILE"
# Active Branch Guide Pointer

- **Active Branch:** \`$BRANCH_NAME\`
- **Target Guide:** *None*

> **Instruction for AI Assistants:** No active GDW branch guide exists for \`$BRANCH_NAME\`. Do not apply instructions from previous feature branches.
EOF
fi

exit 0
```

## 6. Implementation Notes for GDW
* **Executable Permissions:** On Unix-like systems (Linux/macOS), `.git/hooks/post-checkout` must be executable (`chmod +x .git/hooks/post-checkout` or `fs.chmodSync(hookPath, 0o755)` in Node.js).
* **Protect Existing Hooks:** If `.git/hooks/post-checkout` already exists in the target repository (e.g., managed by Husky or Lefthook), GDW should not silently overwrite it—either warn the user or append a clearly delimited GDW block.
* **VS Code API Fallback:** In addition to the Git hook, GDW can subscribe to `onDidChangeState` from the built-in VS Code Git extension API to keep `.ai-local/BRANCH_GUIDE.md` synced even if the Git hook has not been installed yet.
* **Custom `guidePath` Support:** Ensure the pointer logic respects an explicit `guidePath` setting in `branch-rules.jsonc` if configured.
