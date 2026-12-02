# Project brief

## Purpose
Make development standards easy to follow without searching documentation. Help Git beginners understand what happens and why. Remind developers of relevant decisions before implementation, rather than thinking for them. Support humans and different AI assistants equally. Standards belong in versioned repository configuration, not hardcoded extension logic.

## First usable version
- Start a guided feature branch from a suitable base; explain Git actions.
- Read a repository's application module catalog and separate development questionnaire.
- Ask general and module-specific questions; answers select guidance, implementation instructions and acceptance criteria.
- Suggest a conventional branch name, confirm the plan, safely create and switch to the branch.
- Generate a task-specific Markdown guide containing task, module, answers, base and Git update outcome, guidance and checklist.
- Provide clear errors and cancellation. Do not silently overwrite files or change unrelated work.

## Deferred UI enhancement

Complete the core feature preparation workflow with standard VS Code dialogs before implementing the custom form.

Keep the keyboard-driven Quick Pick workflow available alongside the future form. Let each developer choose the interface in their personal VS Code settings.

Show the module, task description and all applicable questions together in a single form inside VS Code. Use radio buttons for single-choice answers and checkboxes where multiple answers are allowed. Let developers review and edit their answers before previewing the guide.

## Deferred Git learning mode

Offer a mode that shows the proposed Git commands and explains their effects so developers can run the steps themselves. Develop this after the core feature preparation workflow.

## Example questions (not mandatory defaults)
- Which module and task are affected?
- UI-only change, existing API use, compatible API extension, new endpoint, breaking change, or uncertain?
- New permissions? Schema changes? Existing data migration? These last two are independent.
- Changed semantics or existing behavior? Regression tests needed?
- Other repositories affected? Audit requirements? New third-party dependencies or copied code?

Example guidance: preserve existing field names, types, meanings and enum semantics; additive response fields can be compatible if consumers tolerate them. Coordinate API contracts and deployment dependencies. Prefer small, short-lived branches and early integration, not arbitrary deadlines. Review licenses and required notices before adding dependencies.

## Non-goals
No universal workflow engine, framework-specific importers, GitHub integration, PR automation, graphical configuration editor, automatic merges or AI-provider integration. Future phases only if real demand arises. The extension assists; CI, repository protection and reviews enforce rules.
