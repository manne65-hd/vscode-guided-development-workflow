# Guided Development Workflow (GDW)

GDW is a framework-independent VS Code extension that guides developers through preparing a feature branch, understanding the Git checks and turning questionnaire answers into a Markdown guide for developers and AI assistants.

> **Early beta.** GDW was developed with assistance from OpenAI Codex. The core workflow has automated tests and has been tried manually in a disposable repository. A full human code review is pending. Use a disposable repository to try this version.

## What works today

- Checks that the working tree is clean, that `main` is checked out and that it matches the current `main` on `origin`.
- Asks general questions before asking questions specific to the selected module. Uses the answers to generate guidance and a checklist.
- Suggests an editable branch name such as `feature/inventory/show-stock-levels`. After confirmation, GDW creates and switches to the branch and saves the guide to `.ai-local/BRANCH_GUIDE.md` by default.

GDW reads its configuration from the opened repository root. Add the module catalog at `config/gdw/modules.jsonc` and the questionnaire at `config/gdw/branch-rules.jsonc`. To try GDW, copy [modules.jsonc](test/fixtures/modules.jsonc) and [branch-rules.jsonc](test/fixtures/branch-rules.jsonc) to those paths in your disposable repository, then commit and push them on `main`.

Add `/.ai-local/` to the consuming repository's `.gitignore` to keep the active guide local. GDW also writes an archive copy under `.branch-history/open/` for version control. An explicit `guidePath` in `branch-rules.jsonc` takes precedence over the default. Existing guides stay at their original paths.

The optional `branchPrefixes` array controls the task types and their display order. Each entry supplies a lowercase `prefix` ending in `/`, a `label`, and a `description`. The chosen prefix stays fixed when editing the proposed branch name. Existing rulesets without this array use `feature/`. Both configuration files accept comments and trailing commas.

If you are upgrading, move the previous `config/modules.json` and `.vscode/branch-rules.json` files to the new paths above. Both files can keep their existing contents during the move.

The remote comparison supports local and HTTPS remotes. For private HTTPS repositories, Git can use an existing credential helper configured at the user or system level. If Git needs an interactive sign-in, GDW reports that the comparison could not be verified. Authenticate through your usual Git workflow and try again.

## Try it locally

1. Open the GDW project folder in VS Code and run `npm ci`.
2. Press `Ctrl+F5` to open the Extension Development Host.
3. In the test window, open the root of a disposable local Git repository with a clean `main` that matches `main` on `origin`. A local bare repository can serve as `origin`.
4. Open the Command Palette and run **GDW: Prepare Feature Branch**.

GDW uses Quick Picks by default. Enable `gdw.useWebview` in your VS Code user settings to select the task type, module and optional submodule, describe the task, and answer the questionnaire in one form. The Webview also lets you review and edit the branch name and confirm branch creation and file changes before GDW proceeds.

Run `npm test` to build the extension and run the automated tests. Public release and the proposed MIT license are subject to approval and rights clearance. Keep confidential third-party information outside this repository.

## Repository rulesets

GitHub rulesets are enabled for `main`. Changes go through a pull request, and the Windows build and test check must pass before merging.

## AI assistance

[AGENTS.md](AGENTS.md) and [AI-Assistance/](AI-Assistance/) contain shared project documentation. Optional personal instructions belong in the ignored `.ai-local/` directory.
