# GDW current status

The core feature preparation workflow is complete for the early beta. This snapshot describes the implementation at `a99be5a` (PR #17).

## Core workflow

1. Open a single trusted local Git repository. GDW checks that the working tree is clean, that `main` is checked out, and that its commit matches `main` on `origin`. The Git commands and results are visible in the GDW output channel. HTTPS verification can use an existing Git credential helper without interactive sign-in.
2. GDW loads the module catalog from `config/gdw/modules.jsonc` and the questionnaire from `config/gdw/branch-rules.jsonc`. Both files accept comments and trailing commas. If the ruleset defines `branchPrefixes`, GDW offers those task types in order. Otherwise it uses `feature/`.
3. The developer selects a module, describes the task, and answers the general questions followed by the applicable module questions. GDW suggests a branch name with the selected prefix and an editable suffix.
4. Before making changes, GDW shows the branch name, base commit, and guide path. After confirmation it rechecks the Git state, creates and switches to the branch, and saves the Markdown guide. The default destination is `.branch-guides/BRANCH_GUIDE.md`. Replacing an existing guide requires explicit confirmation.

The guide includes the task, module, Git context, answers, guidance, AI implementation instructions, and acceptance checklist. GDW provides English and German interface text. Questionnaire content comes from the repository.

## Verification

- The Windows build and all 30 automated tests passed locally at `a99be5a`. GitHub Actions runs the build and tests on Windows for pull requests against `main`.
- Manual tests in synthetic repositories covered branch creation, guide saving and replacement, private HTTPS verification using the existing credential helper, configurable branch prefixes, and loading both JSONC files with comments.

## Open items

- The proposed workflow includes updating the base branch and previewing the full guide before confirmation. Today GDW stops if local `main` differs from `origin`. It opens the full guide after saving it.
- A full human code review and systematic verification of all dialog cancellation paths are pending.
- The existing local VSIX (`0.1.1`, Beta 2) predates the configurable prefixes and the new JSONC paths. Testing this snapshot as an installed extension requires a fresh package.
- Keep the Webview form as a future alternative to Quick Picks. The Git learning mode and a timestamped guide archive are also deferred.

See [PROJECT.md](PROJECT.md) for scope, [WORKFLOW.md](WORKFLOW.md) for the proposed workflow, and [DECISIONS.md](DECISIONS.md) for open design decisions.
