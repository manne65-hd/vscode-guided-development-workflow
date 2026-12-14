# Guided Development Workflow (GDW) Documentation

[Back to the README and roadmap](README.md)

Expand a chapter to read it. For a first run, start with **Getting Started** and use a disposable Git repository.

<details>
<summary>🚀 <b>Getting Started</b></summary>

### Choose how to run GDW

Use VS Code 1.100 or later and Git. Keep the extension source and the repository you use to test it in separate folders.

- **From source** — Install Node.js and npm. In the GDW project root, run `npm ci`. Open the project in VS Code and press `Ctrl+F5` to build GDW and start the Extension Development Host. Use the new window for the steps below.
- **From a VSIX you already have** — Run **Extensions: Install from VSIX...** in the Command Palette and select a trusted package. Use the window where you installed it. Use a package built from the current source to follow these instructions with the current default guide path.

### Prepare a disposable repository

1. In the test repository, copy [modules.jsonc](test/fixtures/modules.jsonc) to `config/gdw/modules.jsonc` and [branch-rules.jsonc](test/fixtures/branch-rules.jsonc) to `config/gdw/branch-rules.jsonc`.
2. Add `/.ai-local/` to that repository’s `.gitignore`. Commit the setup and push it to `main` on `origin`. A local bare repository can serve as `origin`.
3. Open the root of the test repository as a single trusted folder. Check that you are on a clean `main` matching `origin/main`.

### Prepare your first branch

1. Open the Command Palette and run **GDW: Prepare Feature Branch**.
2. With the example files above, select a task type, then choose **Inventory**, then **Stock movements**. Enter a short task description and answer the questions.
3. Review the proposed branch name, base commit and destination. Confirm only if you want to create the branch and write the guide.
4. Check the current branch with `git branch --show-current`. Compare the opened guide with your answers.

The examples in the next chapter illustrate other catalogs. Keep each ruleset paired with its matching catalog.

</details>

<details>
<summary>⚙️ <b>Project Configuration</b></summary>

**The module you select determines which questions GDW asks. Your answers determine what goes into the guide.**

### How the two configuration files work together

GDW reads two files relative to the root of the selected repository.

| File | What it defines |
| --- | --- |
| `config/gdw/modules.jsonc` | The module catalog, display names, descriptions and optional submodules |
| `config/gdw/branch-rules.jsonc` | Branch prefixes, questions, answer options and the content each option contributes to the guide |

Module IDs connect the files. The diagram focuses on configuration and leaves out Git checks, task entry and confirmation steps.

```mermaid
flowchart TD
    A["Start GDW"]
    A --> B["Load configuration"]

    B --> C["modules.jsonc"]
    B --> D["branch-rules.jsonc"]

    C --> E["Modules"]
    E --> F["Submodules"]

    D --> G["branchPrefixes"]
    D --> H["generalQuestions"]
    D --> I["moduleQuestions"]
    D --> PQ["branchPrefixQuestions"]

    G --> J["Select a branch type"]
    J --> K["Select a module"]
    E --> K

    K --> L{"Does it have submodules?"}
    L -->|Yes| M["Select a submodule"]
    F --> M
    L -->|No| N["Assemble the questionnaire"]
    M --> N

    H --> N
    PQ --> N
    I --> N

    N --> O["Answer the questions"]
    O --> P["Generate BRANCH_GUIDE.md"]

    style C fill:#dbeafe,stroke:#2563eb,color:#111
    style D fill:#dcfce7,stroke:#16a34a,color:#111
    style N fill:#fef3c7,stroke:#d97706,color:#111
    style P fill:#ede9fe,stroke:#7c3aed,color:#111
```

The branch prefix determines the first part of the branch name. An optional `branchPrefixQuestions` array adds questions for selected task types.

Both configuration files accept comments and trailing commas. The optional `branchPrefixes` array sets the available task types in display order. Each entry supplies a lowercase `prefix` ending in `/`, a `label` and a `description`. Without this array, GDW uses `feature/`.

### Control module selection and general questions

Each entry in `branchPrefixes` accepts two independent optional booleans. Both default to `true`, including for the implicit `feature/` prefix.

- Set `mustPickModule` to `false` to offer **Continue without specifying a module**. If the developer skips module selection, the proposed branch name has only the prefix and task, such as `docs/update-examples`. The guide omits the module line and module questions. Selecting a module with submodules still requires selecting a submodule.
- Set `includeGeneralQuestions` to `false` to omit general questions from the prompts and guide. Prefix questions still apply. Module questions apply when a module is selected.

### Ask questions for selected branch prefixes

Add optional `branchPrefixQuestions` at the top level of `branch-rules.jsonc`. Each question has a nonempty `prefixes` array. Use the exact configured prefix, including its trailing slash. If `branchPrefixes` is omitted, the implicit `feature/` prefix is available. You can omit `branchPrefixQuestions` or leave the array empty.

For a ruleset with a `docs/` prefix, add this property alongside `generalQuestions` and `moduleQuestions`:

```jsonc
"branchPrefixQuestions": [
  {
    "id": "documentationExamples",
    "prefixes": ["docs/"],
    "prompt": "Does this change affect any examples?",
    "options": [
      { "id": "yes", "label": "Yes", "checklist": ["Run the updated examples."] },
      { "id": "no", "label": "No" }
    ]
  }
]
```

A question can list several prefixes. GDW asks general questions first, then questions for the selected prefix, then module and submodule questions. It preserves the configured order within each group.

### Require a GDW version

Set the optional top-level `requiredGdwVersion` in `branch-rules.jsonc`, for example `"requiredGdwVersion": ">=0.1.5 <0.2.0"`. GDW checks its running extension manifest version against the [npm SemVer range](https://github.com/npm/node-semver#ranges) before reading the module catalog or showing questions. Standard SemVer prerelease matching applies. The VSIX filename and Git tag are independent of the manifest version.

An invalid range or a version mismatch stops branch preparation before creating a task branch or writing guides. Omitting the setting skips the version check. GDW builds released before this feature ignore the setting, so update installations before relying on it.

**Upgrading an older configuration?** Move `config/modules.json` and `.vscode/branch-rules.json` to the corresponding JSONC paths above. Their contents can stay unchanged.

The following examples use GDW itself as a sample project. The names and questions are illustrative.

### How submodules inherit questions

A module can have one level of submodules. If a module defines submodules, you must select one. In this example, `ui` groups two interfaces. Selecting `ui/webview` includes the shared UI questions and the Webview questions. Questions specific to Quick Picks stay out of the guide.

```mermaid
flowchart TD
    G["General questions<br/>Apply to all modules"]

    G --> W["workflow"]
    G --> UI["ui"]
    G --> GI["git"]
    G --> C["config"]
    G --> GU["guide"]
    G --> P["project"]

    UI --> QP["ui/quickpick"]
    UI --> WV["ui/webview"]

    W --> WQ["Workflow questions"]
    GI --> GQ["Git questions"]
    C --> CQ["Configuration questions"]
    GU --> GUQ["Guide questions"]
    P --> PQ["Project questions"]

    UI -.-> UQ["Shared UI questions"]
    UQ -.-> QP
    UQ -.-> WV

    QP --> QPQ["Quick Pick questions"]
    WV --> WVQ["Webview questions"]

    style G fill:#dcfce7,stroke:#16a34a,color:#111
    style UI fill:#dbeafe,stroke:#2563eb,color:#111
    style UQ fill:#dbeafe,stroke:#2563eb,color:#111
    style QP fill:#fef3c7,stroke:#d97706,color:#111
    style WV fill:#fef3c7,stroke:#d97706,color:#111
    style QPQ fill:#fef3c7,stroke:#d97706,color:#111
    style WVQ fill:#fef3c7,stroke:#d97706,color:#111
```

The dotted arrows show how the parent’s questions reach both submodules. Read the following table from left to right to see the question order for each selection.

| Selection | General questions | Module questions | Submodule questions |
| --- | --- | --- | --- |
| `workflow` | All | `workflow` | — |
| `ui/quickpick` | All | `ui` | `ui/quickpick` |
| `ui/webview` | All | `ui` | `ui/webview` |
| `git` | All | `git` | — |
| `config` | All | `config` | — |
| `guide` | All | `guide` | — |
| `project` | All | `project` | — |

### How to assign questions

In `modules.jsonc`, the object keys are the IDs. For example, GDW combines the parent key `ui` and the child key `webview` to form the reference `ui/webview`.

```jsonc
{
  "ui": {
    "name": "User interfaces",
    "description": "Choose the interface affected by the change.",
    "submodules": {
      "quickpick": {
        "name": "Quick Picks",
        "description": "Step-by-step prompts and selection dialogs."
      },
      "webview": {
        "name": "Webview",
        "description": "The single-page form and its preview."
      }
    }
  }
}
```

In `branch-rules.jsonc`, use the following conventions when defining both question arrays.

- Put questions for everyone in `generalQuestions`. Omit the `modules` field on these questions.
- Put scoped questions in `moduleQuestions`. This array is required and can be empty. Give each question a nonempty `modules` array.
- Use `["ui"]` for both interfaces or `["ui/webview"]` for the Webview alone.

GDW preserves the order within each group. Omit `generalQuestions` when there are no general questions.

To update an older ruleset, move questions with module references from `questions` to `moduleQuestions`. Move questions without module references to `generalQuestions`. GDW ignores the old `questions` key.

### Sharing one question across several modules

A single question can target several module IDs. For a catalog containing all the modules in the table above, add the following object to the `moduleQuestions` array in `branch-rules.jsonc`.

```jsonc
{
  "id": "crossModuleQuestion",
  "prompt": "Does this change affect Git operations?",
  "modules": ["workflow", "git", "ui/webview"],
  "options": [
    {
      "id": "yes",
      "label": "Yes",
      "guidance": ["Use a disposable repository for Git tests."],
      "aiInstructions": ["Preserve the existing confirmation steps."],
      "checklist": ["Verify that cancellation prevents the pending Git operation."]
    },
    {
      "id": "no",
      "label": "No"
    }
  ]
}
```

This question appears for `workflow`, `git` and `ui/webview`. It does not appear for `ui/quickpick`. Every referenced ID must exist in the catalog. If a question lists both a parent and its selected child, GDW asks it once in the parent group.

### A complete configuration example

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
  "branchPrefixes": [
    { "prefix": "fix/", "label": "Bug fix", "description": "Correct existing behavior." }
  ],
  "generalQuestions": [],
  "moduleQuestions": [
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
          "guidance": ["Keep the original movement visible in the audit history."],
          "checklist": ["Verify that the audit history includes the original movement."]
        }
      ]
    }
  ]
}
```

With this pair of files, select **Inventory → Stock Movements**, enter **Correct totals** and answer **Yes** to the correction question. GDW suggests `fix/inventory/stock-movements/correct-totals` and adds the audit-history check to the guide.

### Question order

```mermaid
flowchart TD
    A["Select a top-level module"] --> B{"Does it have submodules?"}
    B -->|Yes| C["Select a submodule (required)"]
    B -->|No| D["1. General questions, if configured"]
    C --> D
    D --> P["2. Questions for the selected prefix, if configured"]
    P --> E["3. Top-level module questions"]
    E --> F{"Submodule selected?"}
    F -->|Yes| G["4. Questions for the selected submodule"]
    F -->|No| H["Build the Markdown guide from the answers"]
    G --> H
```

</details>

<details>
<summary>🌳 <b>Git Workflow and Safety Checks</b></summary>

### Before branch creation

GDW requires a clean working tree on `main` that matches `main` on `origin`. If you start on another branch, resolve pending changes yourself. GDW checks for unsaved edits before offering and performing a switch. Restart the command after switching. If the two main branches differ, GDW stops.

The remote comparison supports local and HTTPS remotes. For private HTTPS repositories, Git can use an existing user or system credential helper. If interactive authentication is required, sign in through your usual Git workflow and retry.

Open **View → Output** and select **GDW** to inspect the commands and results. If the remote check fails, verify that `origin` is available. If the commits differ, reconcile them using your usual Git workflow and rerun GDW.

### Naming and confirmation

Select a submodule whenever the chosen module defines one. A task type can allow skipping module selection entirely. GDW preserves question order within each group. You can edit the proposed name after its fixed prefix. The default structure is `<prefix>/<module>/<task>` or `<prefix>/<module>/<submodule>/<task>`.

Before confirmation, review the base commit and guide path. GDW flags an existing guide before replacement and checks Git state again before creating the branch. You handle commits and pushes yourself.

</details>

<details>
<summary>🖥️ <b>User Interfaces</b></summary>

### Quick Picks or Webview

Quick Picks are the default. Enable `gdw.useWebview` in your VS Code user settings for a single form with branch review and confirmation. Workspace settings cannot override this preference. The repository supplies the questionnaire text.

Quick Picks take you through the questions one at a time. The Webview keeps the task, answers and final review in the same tab. Both modes use the same rules and accept one answer per question.

### Language

GDW provides English and German interface text. Write questions and answer labels in the language your team uses. Changing the interface language leaves repository-defined text unchanged.

</details>

<details>
<summary>📝 <b>Branch Guide Generation</b></summary>

### How answers become guide content

Each question has a prompt and a list of options. The current questionnaire accepts exactly one option per question. Repeat the selection below for every applicable question.

```mermaid
flowchart TD
    A["General questions"]
    B["Module questions"]
    C["Submodule questions"]

    A --> D["Assembled questionnaire"]
    B --> D
    C --> D

    D --> E["One question"]

    E --> F["Option A"]
    E --> G["Option B"]
    E --> H["Option C"]

    F --> I{"Choose exactly one option"}
    G --> I
    H --> I

    I --> J["Selected option"]

    J --> K["guidance"]
    J --> L["aiInstructions"]
    J --> M["checklist"]

    K --> N["Development guidance"]
    L --> O["AI implementation instructions"]
    M --> P["Acceptance checklist"]

    N --> Q["BRANCH_GUIDE.md"]
    O --> Q
    P --> Q
    J --> R["Answers"]
    R --> Q

    style A fill:#dcfce7,stroke:#16a34a,color:#111
    style B fill:#dbeafe,stroke:#2563eb,color:#111
    style C fill:#fef3c7,stroke:#d97706,color:#111
    style J fill:#fce7f3,stroke:#db2777,color:#111
    style Q fill:#ede9fe,stroke:#7c3aed,color:#111
```

The **Answers** section records the question prompt and the selected option’s label. Each option can also supply three optional arrays of strings.

| Option field | Guide section | What to include |
| --- | --- | --- |
| `guidance` | Development guidance | Context and practical advice for developers |
| `aiInstructions` | AI implementation instructions | Specific instructions for an AI assistant |
| `checklist` | Acceptance checklist | Verifiable conditions for completing the task |

GDW collects contributions from all selected options by section, in question order. It omits empty sections. Choosing an answer does not change which questions follow.

### Worked example — adding multiple selection to the Webview

Suppose you want to implement multiple selection in the Webview. This is a proposed feature. The questionnaire used to plan the work still accepts one answer per question.

```mermaid
flowchart TD
    A["feature/"]
    A --> B["ui"]
    B --> C["webview"]

    C --> D["General question<br/>What will demonstrate that the task is complete?"]
    D --> E["New or changed behavior"]

    E --> F["Module question – ui<br/>Which UI checks are needed?"]
    F --> G["Both modes"]

    G --> H["Submodule question – ui/webview<br/>Which part of the form changes?"]
    H --> I["Selection or state"]

    I --> J["Combine answers"]

    J --> K["BRANCH_GUIDE.md"]

    style D fill:#dcfce7,stroke:#16a34a,color:#111
    style F fill:#dbeafe,stroke:#2563eb,color:#111
    style H fill:#fef3c7,stroke:#d97706,color:#111
    style K fill:#ede9fe,stroke:#7c3aed,color:#111
```

For the task title **Multiple selection**, GDW can suggest `feature/ui/webview/multiple-selection`.

The answer **Both modes** adds a check for consistency across the two interfaces. The selected submodule remains `ui/webview`, so GDW does not add Quick Pick questions. The resulting checklist might include the following items.

- [ ] Cover the new behavior with a focused test and run `npm test`.
- [ ] Run the same task in both interfaces and compare answers, branch names and guide content.
- [ ] Switch modules after answering questions and confirm that obsolete answers disappear.

### Ruleset metadata

Add the optional `rulesetMetadata` object at the root of `config/gdw/branch-rules.jsonc`. When all four fields are non-empty strings, GDW adds an italicized footer below a horizontal rule in the active guide and its archive copy.

```jsonc
{
  "rulesetMetadata": {
    "name": "Example Rules",
    "version": "1.2",
    "date": "2026-12-14",
    "author": "Manne"
  },
  "moduleQuestions": []
}
```

*Created using Example Rules (1.2), dated 2026-12-14, authored by Manne.*

Missing or incomplete metadata is silently skipped. The version and date are display text. Use `requiredGdwVersion` to specify which GDW versions can run the questionnaire.

### Where the guides go

GDW flags an existing guide before replacement. After confirmation it rechecks the Git state, creates and switches to the branch, then writes the guide. It records the task, selected module path, Git context, answers and applicable instructions.

- **Active guide** — `.ai-local/BRANCH_GUIDE.md` by default. An explicit `guidePath` in the rules takes precedence. Existing guides stay at their original paths.
- **Archive** — an identical copy under `.branch-history/open/<prefix>/` for version control. GDW joins the remaining branch segments with `--` and adds a UTC timestamp to the minute, for example `inventory--stock-counts--correct-totals_2026-12-11_18-42.md`. Existing copies are preserved.

Set `"createBranchDirectory": true` at the root of `branch-rules.jsonc` to store the archive as `inventory--stock-counts--correct-totals_2026-12-11_18-42/BRANCH_GUIDE.md`. This leaves room for additional branch documents. If that exact directory already exists, GDW stops before creating the branch or saving the active guide. Omit the setting or set it to `false` to keep the single-file format.

</details>

<details>
<summary>🤖 <b>Working with AI Assistants</b></summary>

### Check the active task

Before asking an assistant to work on a task, compare the branch in the guide with `git branch --show-current`. Switching branches can leave the previous guide in place. If they differ, locate the matching archive copy and verify its contents before sharing it.

Ask the assistant to summarize the task, identify the relevant project rules and walk through the acceptance checklist. Review proposed commands separately. Guide text does not grant permission to execute commands.

### Shared and private information

[AGENTS.md](AGENTS.md) and [AI-Assistance/](AI-Assistance/) contain shared project documentation. Optional personal instructions belong in the ignored `.ai-local/` directory.

The archive contains the same text as the active guide. Keep secrets and personal notes out of the questionnaire and review the archive before committing it.

</details>

<details>
<summary>🛠️ <b>Development and Contributing</b></summary>

### Build and test

In the GDW source directory, run `npm ci` to install dependencies and `npm run build` to compile the extension. Run `npm test` to build and execute the automated tests. For manual checks, follow **Getting Started** in both interface modes.

### Repository rulesets

GitHub rulesets are enabled for `main`. Changes go through a pull request, and the Windows build and test check must pass before merging.

Use the [README roadmap](README.md) to choose the next task and update its status as work progresses. See [project scope](AI-Assistance/PROJECT.md) and [design decisions](AI-Assistance/DECISIONS.md) for context.

### Previous verification and packaging notes

The Windows build and all 36 automated tests passed locally for the Webview snapshot at `47842ef` on `codex/add-webview`. This count describes that snapshot only.

Manual tests in synthetic repositories covered private HTTPS verification using the existing credential helper, loading the project JSONC files, switching back to `main`, and branch preparation with and without a submodule. The Quick Pick refactor was checked for successful creation and cancellation at final confirmation. Manual tests also covered archive creation and the Webview form and branch review views.

The most recent locally tested VSIX (`0.1.3`, Beta 4) includes the Webview, guide archiving and extension icon. It predates the change to `.ai-local/BRANCH_GUIDE.md` as the default active guide path. Build a fresh package to test the current default in an installed extension.

GDW is licensed under the [MIT License](LICENSE). Public releases require approval and rights clearance. Keep confidential third-party information outside this repository.

</details>
