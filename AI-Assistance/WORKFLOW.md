# Initial development workflow

1. Review planning documents and resolve minimum open decisions. Do not implement everything at once.
2. Scaffold a minimal TypeScript VS Code extension using current official tooling; verify Node, npm, Git and VS Code compatibility. Explain each step.
3. Run a minimal command in Extension Development Host (F5).
4. Create disposable local Git fixtures; implement and test configuration loading and validation, question evaluation and Markdown generation.
5. Implement safe Git preflight and branch creation with tests for dirty tree, invalid names, existing branches, failed updates and cancellation. Test against temporary repositories only.
6. Connect the wizard using standard VS Code dialogs, show proposed actions and obtain confirmation before mutation. Verify generated guidance and failure behavior.
7. Run tests, review dependency licenses, package a local VSIX and test installation. Publish only after explicit approval and rights clearance.

Defer the custom questionnaire form and the Git learning mode until the core workflow is functional.

Proposed wizard: select repository and base; check status; explain update and ask approval (default update; deliberate skip requires reason if enabled); update safely; load current configuration; choose module; enter task; answer relevant questions; preview branch and guidance; confirm; create branch and guide. An update is a mutation even before final branch confirmation; make this clear. Never continue from unresolved conflicts.

Git learning: explain commands and effects. No automatic push or merge. Use short feature branches, small PRs and review. Public contributions later: CONTRIBUTING.md, license checks and possibly DCO. No need for community infrastructure now.

## Repository bootstrap (proposed)
Initialize GitHub with a README, clone locally, prepare documentation on a short-lived branch, explicitly stage public files, review the staged diff, commit, push and review a pull request before merging. Keep .ai-local/ ignored. Each Git mutation requires explicit approval when performed by an assistant.
