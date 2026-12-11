# GDW planned new features

## Guide the developer back to main

When GDW starts on a feature branch, check for uncommitted changes before offering a switch.

- If there are outstanding changes, show the current branch and ask the developer to review and resolve those changes before switching. Unsaved editor changes must be saved before Git can see them.
- If the working tree is clean, offer to switch to `main`. Recheck the working tree immediately before switching and proceed only after the developer confirms.

The developer handles commits and pushes. A push is optional for switching branches. Updating `main` against `origin` is a follow-up step.

## Support one level of submodules

A module may define one level of submodules. If it has submodules, the developer must select one before continuing. A module without submodules remains directly selectable.

Ask general questions first, then questions for the selected top-level module, then questions for the selected submodule. Use the existing questionnaire order within each group. Include answers, guidance, and checklist items from all applicable groups in the Markdown guide, along with the selected module path.

Suggest `<prefix>/<module>/<submodule>/<task>` when a submodule is selected. Keep `<prefix>/<module>/<task>` for modules without submodules. Preserve support for existing flat catalogs. The examples below show the proposed catalog shape and ruleset references. A tool for authoring rulesets is a separate, later idea.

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

## Enter a complete branch name in the task field

Today, GDW uses `feature/` when the ruleset omits `branchPrefixes`. Keep that behavior for the current beta.

In a future version, when `branchPrefixes` is absent, use the existing task input for both shortcuts:

- An input without a slash remains a human-readable task description. GDW uses it to suggest a name in the existing `feature/<module>/<task>` form, with the task converted to kebab-case.
- An input with a slash is treated as a complete branch name, such as `fix/receiving/delivery-note-validation`. Use the name as entered and validate it with Git. Check that the name is available and show it in the final confirmation.

The developer can enter the full name directly in the task field. The flow does not require editing a generated name to change its prefix. Decide how to collect the human-readable guide title when the developer enters a full branch name.

When `branchPrefixes` is configured, keep the guided task-type selection and fixed prefix.
