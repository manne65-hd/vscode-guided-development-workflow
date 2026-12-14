# Guided Development Workflow (GDW)

![Status](https://img.shields.io/badge/status-early%20beta-orange)
![VS Code](https://img.shields.io/badge/VS%20Code-%E2%89%A51.100.0-007ACC)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)

![Windows](https://img.shields.io/badge/Windows-tested-brightgreen)
![Linux](https://img.shields.io/badge/Linux-planned-lightgrey?logo=linux&logoColor=FCC624)
![macOS](https://img.shields.io/badge/macOS-planned-lightgrey?logo=apple&logoColor=white)

![Last Commit](https://img.shields.io/github/last-commit/manne65-hd/vscode-guided-development-workflow)
![Issues](https://img.shields.io/github/issues/manne65-hd/vscode-guided-development-workflow)


![GDW demo: Prepare a branch and generate a branch guide](images/sources/GDW-demo.gif)

GDW is a framework-independent VS Code extension that helps developers prepare a Git branch and turns their answers to project-specific questions into a Markdown guide for developers and AI assistants.

Choose a task type, a module and a task. For example, GDW can suggest `fix/inventory/stock-movements/correct-totals` and include an audit-history check in the guide based on your answers.

## ⚠️ Early Beta

![AI Assisted](https://img.shields.io/badge/AI%20assisted-OpenAI%20Codex-412991)
![Cross Checked](https://img.shields.io/badge/cross--checked-Google%20Gemini-4285F4)

- Use a disposable repository to try GDW!
- A full human code review is pending.
- GDW was developed with assistance from OpenAI Codex,
  with additional cross-checks performed by Google Gemini.

## 🚀 Roadmap

✅ Implemented and tested · ⏳ Suggested next steps · 📅 Backlog

- ✅ **Branch preparation**
  - ✅ Check the working tree, current branch and remote `main`. Show Git commands and results in the GDW output channel.
  - ✅ Offer a confirmed switch to local `main` when the working tree is clean.
  - ✅ Review the branch name, base commit and guide path. Recheck Git state before creating the branch.
- ✅ **Project configuration and interfaces**
  - ✅ Read JSONC catalogs and rules, including configurable branch prefixes.
  - ✅ Ask general questions, then module questions and finally submodule questions.
  - ✅ Support Quick Picks and an optional Webview with English and German interface text.
- ✅ **Branch guides**
  - ✅ Generate guidance, AI instructions and an acceptance checklist from selected answers.
  - ✅ Save the active guide and preserve a timestamped archive copy.
- ⏳ **Suggested next steps for the beta**
  - ✅ Introduce and enforce the optional `requiredGdwVersion`
    parameter in `branch-rules.jsonc`.
    - 💡 Allow repositories to specify GDW version requirements
      to ensure compatibility with their configuration options.
    - 💡 Stop the workflow and inform the developer if the installed
      GDW version does not meet the requirements.
  - ✅ Refactor the questionnaire structure in `branch-rules.jsonc`.
    - 💡 Rename `questions` to `moduleQuestions` for consistency
      with `generalQuestions` and `branchPrefixQuestions`.
  - ✅ Introduce optional branch-prefix-specific questions.
    - 💡 Allow repositories to define questions that apply to specific
      branch prefixes, independently of the selected module.
  - ✅ Extend the `branchPrefixes` configuration with two optional parameters.
    - 💡 `mustPickModule` — Allow developers to skip module selection
      when set to `false`. Display module-specific questions only
      when a module is selected.
    - 💡 `includeGeneralQuestions` — Skip general questions entirely
      when set to `false`.
    - 💡 Both parameters default to `true` to preserve existing behavior.
  - ✅ Introduce the optional repository-wide configuration parameter
    `createBranchDirectory`.
    - 💡 Create a dedicated directory for each branch guide using
      the existing archive naming convention.
    - 💡 Store `BRANCH_GUIDE.md` inside the directory, allowing developers
      to add branch-specific documentation and instructions.
    - 💡 Default to `false` to preserve the existing archive structure.
  - ⏳ Introduce an optional repository-wide `rulesetMetadata` configuration object.
    - `name`
    - `version`
    - `date`
    - `author`
      - 💡 If `rulesetMetadata` is present, all four properties must be specified with non-empty string values.
      - 💡 Append an italicized footer to `BRANCH-GUIDE.md` if ruleset metadata is provided.
      - 💡 Footer format: *Created using `<name>` (`<version>`), dated `<date>`, authored by `<author>`.*
  - ⏳ Make the Webview the default user interface instead of the VS Code Quick Pick interface.
      - 💡 The `gdw.useWebview` setting will default to `true`. Users must explicitly set it to `false` to switch back to the Quick Pick interface.
  - ⏳ Start eating my own dog food.
    - 💡 Use GDW to guide the further development of GDW itself.
  - ⏳ [Branch Guide Sync](AI-Assistance/BRANCH-GUIDE-SYNC.md) —
    keep the active guide aligned with the checked-out branch.
  - ⏳ Build and test a fresh VSIX package.
  - ⏳ Publish the first public beta via GitHub Releases.
  - ⏳ Verify cancellation at every dialog in both interfaces.
  - ⏳ Complete a human code review.
- 📅 **Workflow improvements**
  - 📅 **Related open guides** — find work on the same module before creating a branch.
  - 📅 **Guided base update** — offer a confirmed fast-forward when local `main` is behind.
  - 📅 **Full guide preview** — review the Markdown before creating the branch or writing files.
  - 📅 **Git learning mode** — explain commands and let the developer run them manually.
  - 📅 **Full branch name input** — accept a complete branch name in the task field when prefixes are unconfigured.
- 🧩 **Create Related Projects**
  - 📅 **GDW Demo Project**
    - 💡 A sample repository containing a monolithic Laravel application,
      serving both as a testing environment and a demonstration
      of GDW in a realistic development workflow.
  - 📅 **GDW Configuration Editor**
    - 💡 A dedicated editor for creating and maintaining `modules.jsonc`
      and `branch-rules.jsonc` files.
- 🧪 **Cross-Platform Testing**
  - ✅ Windows
    - ✅ Automated build and test workflow using GitHub Actions.
  - 📅 Linux
    - 📅 Set up automated builds and tests using GitHub Actions.
    - 📅 Verify platform-specific Git and file system behavior.
  - 📅 macOS
    - 📅 Set up automated builds and tests using GitHub Actions.
    - 📅 Verify platform-specific Git and file system behavior.

<details>
<summary><b>Backlog details and open decisions</b></summary>

- **Branch Guide Sync** concerns switching between existing branches. Today the local guide can still describe the previous branch. The proposal explores a pointer to the archived guide and a Git hook.
- **Related open guides** concerns starting a new branch. Match the exact module and submodule across prefixes. Let the developer open a match or continue. Moving guides out of `open` is currently manual. Decide whether to inspect local files, fetched references or remote branches to include work that teammates have pushed but have yet to merge.
- **Guided base update** would change Git state before branch creation. Ask separately for permission, then reload configuration from the updated base. Decide how to handle diverged histories and whether a developer may explicitly skip the update.
- **Full guide preview** would extend the existing branch review in both interfaces. Today GDW opens the full guide after saving.
- **Git learning mode** needs a decision on where to enable it and whether read-only checks still run automatically. See [design decisions](AI-Assistance/DECISIONS.md).
- **Full branch name input** would apply only when `branchPrefixes` is absent.
  - Without a slash, keep generating a `feature/` branch from the module path and a kebab-case task description.
  - With a slash, accept the entire name, for example `fix/receiving/delivery-note-validation`. Validate it with Git, check availability and show it for confirmation. Decide how to collect a readable guide title.
  - With configured prefixes, keep the guided selection and fixed prefix.

</details>

## 📖 Documentation

See the [GDW documentation](DOCUMENTATION.md) to try GDW locally, configure your
project, understand the Git checks and learn how branch guides are generated.
