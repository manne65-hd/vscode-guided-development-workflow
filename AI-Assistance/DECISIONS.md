# Decisions and open points

Agreed principles: generic framework-independent extension; two separate repository-owned configuration inputs; application module catalog is authoritative for module metadata; questionnaire is development-only; dynamic answer-dependent guidance; initial scope feature preparation; avoid overengineering; no confidential third-party content in public project.

Proposals: Guided Development Workflow (GDW), repository guided-development-workflow, version 0.1.0, TypeScript, English public docs/code, MIT license subject to clearance, BRANCH_GUIDE.md, JSON Schema, fast-forward-only Git update, VSIX distribution initially.

Open before implementation: remaining configuration schema details; one or multiple module selection; minimal question types; base branch policy and skip rules; exact wizard sequence; guide lifecycle and collision policy; multi-root behavior (initially reject ambiguity or explicitly select); supported VS Code/VSCodium versions; testing tooling; rights clearance and licensing of any reused code; availability of name/extension identifier.

Configuration paths: load the application module catalog from `config/gdw/modules.jsonc` and the questionnaire from `config/gdw/branch-rules.jsonc`, relative to the opened repository root.

UI priority: complete the core feature preparation workflow with standard VS Code dialogs. After that, evaluate a VS Code Webview editor tab for the single-form questionnaire. Keep Quick Picks and the form as supported interfaces backed by the same questionnaire logic. Store the interface preference in personal VS Code settings once both are available. Consider a dedicated GDW settings view when there are more settings to manage.

Quick Pick refactor: extract the existing VS Code dialogs before adding the Webview. This gives both interfaces a shared workflow for Git checks, question selection, branch creation and saving, so the two interfaces can evolve without duplicating those decisions. The refactor preserves the existing Quick Pick sequence and cancellation points.

Localization: use English as the initial language for GDW-owned UI text. Prepare dialogs, commands and future settings controls for translation as they are developed. Repository-owned questions, answers and guidance use the text supplied by the repository. The language policy for generated guide headings remains open.

Deferred Git learning mode: show and explain the proposed Git commands for manual execution. Decide later whether read-only checks run automatically and whether the mode is enabled in the repository ruleset or through a checkbox in the form.

Now: guided feature preparation. Prepare: schema evolution and later workflow phases without implementing them. Later: GitHub API, PR assistance, marketplace, external contributions only when needed.

Legal: do not assume AI output is free of third-party rights. Review dependencies, preserve required notices, document known external sources, obtain approval for uncertain licenses. No public publication until rights clarified. No legal assurance is implied by these instructions.

## Repository documentation decisions
- Agreed: AGENTS.md and AI-Assistance/ are shared and versioned.
- Agreed: /.ai-local/ is ignored; personal instructions and handover notes are not tracked by GDW.
- Proposed bootstrap: initialize a private GitHub repository with README, clone locally, create docs/project-bootstrap, prepare documentation, commit, push, review a pull request and merge after approval. Public visibility and MIT license remain subject to explicit approval and rights clearance.
- Optional, not decided: independent local Git repository inside .ai-local/ and a separate private remote.
