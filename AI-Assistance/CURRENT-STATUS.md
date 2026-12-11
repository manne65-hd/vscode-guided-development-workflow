# GDW current status

The core feature preparation workflow is available in the early beta. This snapshot includes the Webview implementation at `47842ef` on `codex/add-webview`.

## Core workflow

1. Open a single trusted local Git repository. GDW checks that the working tree is clean, that `main` is checked out, and that its commit matches `main` on `origin`. The Git commands and results are visible in the GDW output channel. HTTPS verification can use an existing Git credential helper without interactive sign-in.
2. If the developer starts on another branch with outstanding changes, GDW tells them to resolve those changes. From a clean working tree, GDW can offer to switch to local `main` after confirmation. It checks for unsaved editor changes before offering and before switching. The developer handles commits and pushes and starts GDW again after the switch.
3. GDW loads `config/gdw/modules.jsonc` and `config/gdw/branch-rules.jsonc`. Both files accept comments and trailing commas. If the ruleset defines `branchPrefixes`, GDW offers those task types in order. Otherwise it uses `feature/`.
4. The developer chooses a module and, if the module has submodules, must select one. GDW asks general questions, top-level module questions, and then the selected submodule's questions, preserving the configured order within each group. It proposes `<prefix>/<module>/<submodule>/<task>` when a submodule is selected and `<prefix>/<module>/<task>` otherwise.
5. Before making changes, GDW shows the editable branch name with its fixed prefix, the base commit, and the guide path. It flags an existing guide before replacement. After confirmation it rechecks the Git state, creates and switches to the branch, and saves the guide.

## Interface and guide output

- Quick Picks are the default. The personal VS Code setting `gdw.useWebview` enables a form for the task type, module, submodule, task description and answers. The Webview also shows the branch review and final confirmation in the same tab. Workspace settings cannot override this preference.
- GDW provides English and German interface text. Questionnaire content comes from the repository. The guide records the task, selected module path, Git context, answers, guidance, AI implementation instructions and acceptance checklist.
- The current guide uses the configured `guidePath`, with `.branch-guides/BRANCH_GUIDE.md` as the default. GDW also writes an identical copy to `.branch-history/open/<prefix>/`. The filename separates the remaining branch segments with `--` and ends with a UTC timestamp to the minute, for example `inventory--stock-counts--correct-totals_2026-12-11_18-42.md`. GDW preserves existing archive copies.

## Submodule example

### Example catalog and ruleset

In `config/gdw/modules.jsonc`, nest the submodule under its top-level module. Its full ID is `inventory/stock-movements`.

```jsonc
{
  "inventory": {
    "name": "Inventory",
    "description": "Manage stock.",
    "submodules": {
      "stock-movements": {
        "name": "Stock Movements",
        "description": "Record and correct stock movements."
      }
    }
  }
}
```

In `config/gdw/branch-rules.jsonc`, `id` identifies the question and `modules` references the catalog. The example uses an empty `generalQuestions` array to focus on the two module-specific groups.

```jsonc
{
  "generalQuestions": [],
  "questions": [
    {
      "id": "stockTotals",      // Question ID
      "modules": ["inventory"], // Top-level module reference
      "prompt": "Does this task affect stock totals?",
      "options": [
        { "id": "no", "label": "No" },
        {
          "id": "yes",
          "label": "Yes",
          "checklist": ["Verify stock totals after the change."]
        }
      ]
    },
    {
      "id": "movementCorrections",               // Question ID
      "modules": ["inventory/stock-movements"],  // Submodule reference
      "prompt": "Does this task change how stock movements are corrected?",
      "options": [
        { "id": "no", "label": "No" },
        {
          "id": "yes",
          "label": "Yes",
          "guidance": ["Keep the original movement visible in the audit history."]
        }
      ]
    }
  ]
}
```

### Question order

```mermaid
flowchart TD
    A["Select a top-level module"] --> B{"Does it have submodules?"}
    B -->|Yes| C["Select a submodule (required)"]
    B -->|No| D["1. General questions, if configured"]
    C --> D
    D --> E["2. Top-level module questions"]
    E --> F{"Submodule selected?"}
    F -->|Yes| G["3. Questions for the selected submodule"]
    F -->|No| H["Build the Markdown guide from the answers"]
    G --> H
```

## Verification

- The Windows build and all 36 automated tests passed locally for the Webview implementation. GitHub Actions runs the build and tests on Windows for pull requests against `main`.
- Manual tests in synthetic repositories covered private HTTPS verification using the existing credential helper, loading the project JSONC files, switching back to `main`, and branch preparation with and without a submodule. The Quick Pick refactor was checked for successful creation and cancellation at final confirmation. Manual tests also covered archive creation and the Webview form and branch review views.

## Open items

- GDW currently stops when local `main` differs from `origin` and opens the full guide after saving. A guided base update and a full guide preview before confirmation remain open.
- A full human code review and systematic verification of all dialog cancellation paths are pending.
- The previously packaged VSIX (`0.1.1`, Beta 2) predates the configurable prefixes, JSONC paths, submodules, archive and Webview. Testing this snapshot as an installed extension requires a fresh package.

See [PLANNED-NEW-FEATURES.md](PLANNED-NEW-FEATURES.md) for future features, [PROJECT.md](PROJECT.md) for scope, and [DECISIONS.md](DECISIONS.md) for open design decisions.
