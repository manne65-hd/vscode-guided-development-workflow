# GDW planned new features

See [CURRENT-STATUS.md](CURRENT-STATUS.md) for the implemented workflow, including the switch to local `main`, submodules, archive copies and the optional Webview.

## Show related open branch guides

Before creating a branch, consider showing open guides for the same module path, across branch prefixes. An exact module and submodule match is enough for a first version. The developer can open a matching guide or continue with their own branch.

GDW already writes archive copies to `.branch-history/open/<prefix>/`. Moving a copy out of `open` is a manual step. To include guides that colleagues have pushed before merging, GDW would need to inspect remote branches or their fetched refs. The source of those results and the scope of the lookup remain open.

## Guided base update and full guide preview

Offer an explicit fast-forward update when local `main` is behind `origin/main`, then load configuration from the updated base. The update is a separate Git change before branch creation. Decide how to handle histories that cannot be fast-forwarded and whether to offer a deliberate skip.

Give the developer a full Markdown preview before confirming branch creation and file changes. Both interfaces already show the branch name, base commit and guide destination before confirmation.

## Git learning mode

Show and explain the proposed Git commands so the developer can run them manually. Decide whether read-only checks still run automatically and where the mode is enabled. See [DECISIONS.md](DECISIONS.md).

## Enter a complete branch name in the task field

Today, GDW uses `feature/` when the ruleset omits `branchPrefixes`. Keep that behavior for the current beta.

In a future version, when `branchPrefixes` is absent, use the existing task input for both shortcuts:

- An input without a slash remains a human-readable task description. GDW uses it to suggest a name in the existing form for the selected module path (for example `feature/<module>/<task>`), with the task converted to kebab-case.
- An input with a slash is treated as a complete branch name, such as `fix/receiving/delivery-note-validation`. Use the name as entered and validate it with Git. Check that the name is available and show it in the final confirmation.

The developer can enter the full name directly in the task field. The flow does not require editing a generated name to change its prefix. Decide how to collect the human-readable guide title when the developer enters a full branch name.

When `branchPrefixes` is configured, keep the guided task-type selection and fixed prefix.
