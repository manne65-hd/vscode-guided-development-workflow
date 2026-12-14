# Architecture proposal

TypeScript VS Code extension, framework-neutral, no application runtime dependency. Use standard VS Code dialogs initially. Quick Picks and the Webview form share questionnaire evaluation and guide generation. Separate configuration parsing/validation, questionnaire evaluation, Git adapter, Markdown generation and UI orchestration to permit unit testing. Avoid unnecessary abstractions.

## UI localization

Use VS Code's localization API for extension-host UI messages and package.nls.json for manifest labels. See [the translation notes](../l10n/README.md) for the file layout. Keep VS Code APIs out of questionnaire evaluation and Markdown generation.

## Workflow and user interfaces

The extension entry point (`src/extension.ts`) coordinates repository checks, questionnaire order, branch validation and creation, and saving the guide and archive copy. The Quick Pick UI (`src/quick-pick-ui.ts`) presents selections, text inputs, confirmations and notifications, and opens the saved guide. It returns selections or cancellation to the entry point, which decides how to proceed.

```mermaid
flowchart LR
    Workflow[Shared workflow] -->|Prompts and choices| QuickPick[Quick Pick UI]
    QuickPick -->|Selections or cancellation| Workflow
    Workflow -->|Git checks and branch creation| Git[Git adapter]
    Workflow -->|Generate and save| Guide[Guide and archive copy]
    Webview[Webview] -.->|Same inputs and cancellation| Workflow
```

The Webview receives display data and submits selections. GDW validates those selections against the loaded configuration before proposing a branch name. The user-only `gdw.useWebview` setting defaults to `true`. Set it to `false` to use Quick Picks.

## Two independent inputs
1. Application module catalog (`config/gdw/modules.jsonc`): stable technical IDs, display names and descriptions. The application owns this information; extension only reads it. Other projects may manually create a catalog or export their existing metadata to the supported JSON format. No PHP execution or framework-specific importers.
2. Development questionnaire (`config/gdw/branch-rules.jsonc`): repository-specific questions, options, rules and guidance referencing module IDs. Application runtime does not consume this file. General questions apply to every selected module and come before any questions specific to that module. No hardcoded business modules. Both files are read relative to the opened repository root. GDW parses both files as JSON with comments using the MIT-licensed [jsonc-parser from Microsoft](https://github.com/microsoft/node-jsonc-parser). Consider a configurable catalog path and JSON Schema for editor validation in future versions.

Illustrative module catalog: {"inventory":{"name":"Inventory","description":"Inventory operations"}}.

Questionnaire: start with simple choice questions and free text where useful. Map selected options to static guidance, AI instructions and checklist items. No arbitrary expressions or executable commands. The remaining schema details and conditional question support are open. Validate unknown module references, duplicate IDs and invalid configuration.

After module selection and a short task description, ask optional `generalQuestions` in array order, then matching `branchPrefixQuestions`, then matching entries from `moduleQuestions`. Preserve the configured order within each group. Require the `moduleQuestions` array and allow it to be empty. Omit `modules` on general questions, and list at least one module ID on each module question. The old `questions` key is ignored. Each branch prefix can allow explicit module skipping or omit general questions. Both interfaces and the guide use the same question selection based on the prefix and any selected module.

## Output
GDW reads the optional `guidePath` from the repository questionnaire. The default is `.ai-local/BRANCH_GUIDE.md`. Consuming repositories can ignore `/.ai-local/` to keep the active guide local. Existing guides stay at their original paths. Use a forward-slash-separated Markdown path relative to the single opened local repository root. The prototype checks for an existing guide before asking questionnaire questions. It creates parent directories as needed and asks for explicit confirmation before saving or replacing a guide. A replacement is checked against the originally observed file just before writing it.

After saving the current guide, GDW writes an identical copy to `.branch-history/open/<prefix>/`. The archive filename joins the remaining branch segments with double hyphens, separating the module, optional submodule, and task. It ends with a UTC timestamp to the minute, for example `inventory--stock-counts--correct-totals_2026-12-11_18-42.md`. GDW preserves existing archive copies and reports an archive write failure separately.

The guide contains task summary, module ID/name, base branch and commit, branch name, update decision/outcome/reason, answers, human guidance, AI instructions and checklist. AGENTS.md in consuming repositories should explicitly tell assistants to read the guide when present. Track archive copies separately from the active guide. Never silently overwrite existing guides.

## Security and Git
The current feature-branch prototype requires a clean working tree on `main`, with no operation in progress and an exact match to `main` on `origin`. It proposes `feature/<module>/<task>` in kebab-case and lets the developer edit the proposal. After confirmation it rechecks the base and branch name, creates and switches to the branch from the confirmed commit, then saves the guide. If saving fails after the switch, the new branch remains checked out and GDW reports the partial result.

Use argument-array process invocation (execFile/spawn without shell), validate branch names with git check-ref-format --branch and constrain output paths to the repository. Respect workspace trust. Verify selected repository, current branch, clean working tree, upstream and operation state. Handle detached HEAD, conflicts, existing branches and failed updates. Prefer explicit fast-forward-only update, never automatic merge/rebase/stash/reset. Revalidate state before mutation; load current configuration after base update. No credentials in logs or guides. Test cancellation and partial failures. Exact base branch policy and skip-update policy remain open.
