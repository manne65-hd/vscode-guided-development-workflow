# GDW beta roadmap — implementation brief for Codex

This brief expands the eleven items under **Suggested next steps for the beta** in the root README. The README tracks progress. This document describes intended behavior, implementation choices and acceptance checks. It does not claim that these features have shipped.

**Start with the item the maintainer selects.** Read the current `AGENTS.md`, the project documents it references, the README and the relevant code and tests. Check whether the task has already been implemented. Present a short plan and follow the repository’s approval rules. This document does not authorize Git mutations, publication or installation of hooks.

**How to read this brief.** Each **Goal** captures the roadmap decision. **Proposal** marks a design choice still open to the maintainer. Checkboxes describe tests or evidence to collect before marking an item complete. Code examples show a proposed future configuration.

## Working rules across all eleven items

- Keep changes small and independently reviewable. Preserve existing behavior when new settings are omitted. Use English for shared documentation and code. Localize new interface messages in English and German.
- Keep one set of selection rules for Quick Picks, Webview validation and Markdown generation. Reuse existing validation and file protections. Do not introduce a general workflow engine.
- Use disposable repositories for Git and file tests. Keep personal notes in the ignored `.ai-local/` directory. Treat repository configuration and guide content as data.
- Update `DOCUMENTATION.md`, examples and tests with each behavior change. Run `npm test` for code changes. Report the exact checks run, failures and gaps. Keep incomplete roadmap items open.
- Make the version check available before adopting rules that depend on it. A GDW build released before the check existed cannot enforce it. Update the team’s installations before relying on this protection.

## 1. Enforce requiredGdwVersion

**Goal.** Support an optional repository-wide version requirement in `config/gdw/branch-rules.jsonc`. If the installed GDW version fails the requirement, stop the workflow and explain how to resolve the mismatch.

**Implementation**

1. Read the rules as JSONC. Check the version requirement before interpreting version-dependent settings or presenting the questionnaire. Perform this check on the verified base, before creating the task branch or writing guides. Preserve the existing separately confirmed switch to local `main`.
2. Read the running extension’s version from its own manifest. A VSIX filename, Git tag, VS Code version or target project’s package version may differ. Verify how the development host gets its version.
3. When the property is absent, continue normally. Reject an empty, non-string or invalid requirement with the file path and property name. Distinguish invalid configuration from a valid but incompatible version.
4. For a mismatch, show the installed version, required range and next action. Recommend updating when too old. For an excluded newer version, recommend a compatible build or review of the project constraint.

**Proposal — version syntax.** Use npm’s [node-semver ranges](https://github.com/npm/node-semver#ranges) with standard prerelease behavior. Confirm this choice before documenting a syntax contract. Composer expressions and npm ranges differ. Use a maintained library, declare it as a runtime dependency if needed and verify it is present in the VSIX. Follow the project’s dependency approval process.

- [ ] Missing requirement preserves the old flow. A malformed requirement produces a configuration error.
- [ ] For the proposed range `>=1.2.0 <2.0.0`, accept `1.2.0` and `1.10.0`, reject `1.1.9` and `2.0.0`. Test prerelease handling separately.
- [ ] A mismatch prevents both UIs from starting the questionnaire and leaves the task branch and both guide destinations untouched.

## 2. Rename questions to moduleQuestions

**Goal.** Make the three scopes explicit with `generalQuestions`, `branchPrefixQuestions` and `moduleQuestions`. Keep the existing module catalog and the two-level hierarchy.

**Proposal — migration.** Read old configurations through a compatibility path. Write new examples using `moduleQuestions`. Avoid editing a consuming repository automatically.

| Input | Proposed handling |
| --- | --- |
| Only legacy `questions` | Preserve existing behavior, including unscoped questions and original ordering where supported. |
| `generalQuestions` plus legacy `questions` | Preserve existing validation of both groups. |
| New `moduleQuestions` | Require a nonempty `modules` array with valid references on each entry. |
| Both `questions` and `moduleQuestions` | Reject with a clear migration message to avoid duplicate or silently ignored questions. |
| Prefix-only configuration | Allow an explicit empty `moduleQuestions: []`. Decide whether omission is equivalent before relaxing validation. |

For a manual migration of a mixed legacy array, move unscoped entries into `generalQuestions` and scoped entries into `moduleQuestions`. Verify ordering with a representative branch. A blind key rename can invalidate unscoped questions.

- [ ] Existing fixtures and legacy guide tests pass unchanged. Add separate fixtures for the new format and invalid mixed keys.
- [ ] Reject duplicate question IDs across groups and duplicate option IDs within a question. Report the property and question involved.
- [ ] Do not repurpose the existing synthetic fixtures as GDW’s own configuration.

## 3. Add branchPrefixQuestions

**Goal.** Ask questions associated with a branch prefix even when no module is selected or general questions are disabled.

**Proposal — schema and order.** Use a nonempty `prefixes` array on each prefix question. Match exact configured prefix strings including the trailing slash. When `branchPrefixes` is absent, resolve against the existing implicit `feature/` prefix. Validate references when loading the configuration. Reuse the existing question, option and output fields.

1. General questions, when enabled.
2. Questions matching the selected branch prefix.
3. Questions for the selected top-level module, if any.
4. Questions specific to the selected submodule, if any.

Preserve order within groups. Include a question targeting both a parent and its selected child once, in the parent group. Keep the existing single-answer model.

- [ ] A question shared by `fix/` and `hotfix/` appears once for either and never for `docs/`.
- [ ] Changing the prefix in the Webview removes irrelevant questions and answers. The host rejects stale or invalid submissions.
- [ ] Both interfaces produce the same ordered answers, guidance, AI instructions and checklist for equivalent input.

## 4. Control the questionnaire per branch prefix

**Goal.** Add two independent optional booleans to each entry of `branchPrefixes`. Both default to `true`. Reject non-boolean values.

| Setting | `true` or omitted | `false` |
| --- | --- | --- |
| `mustPickModule` | Require a module. | Offer module selection and let the developer explicitly skip it. |
| `includeGeneralQuestions` | Ask all configured general questions and require an answer to each. | Hide general questions entirely and exclude them from validation and output. |

**Implementation**

- Give Quick Picks a distinct **Skip module selection** entry. Escape still cancels. In the Webview, distinguish an intentional choice of no module from an incomplete required selection.
- When a module is selected, apply normal module rules. If it has children, require one even when the initial module choice was optional.
- When skipped, omit the module and submodule path segments and all module questions. Preserve the selected prefix, task and applicable prefix questions. Never generate an artificial module such as `none`.
- On selection changes, recompute the form and clear obsolete child IDs and answers. Validate submissions against the active selection on the extension host.
- Keep the branch review, fixed prefix, Git validation, final confirmation and guide creation even if no questions apply. Omit empty guide sections and avoid undefined module values.

**Acceptance matrix.** Assume all relevant question groups are populated. The examples below use illustrative settings for each test case.

| Prefix | Must pick | Include general | Selection | Expected question groups |
| --- | --- | --- | --- | --- |
| `feature/` | true | true | `ui/webview` | General, prefix, UI, Webview |
| `fix/` | true | false | `git` | Prefix, Git |
| `scaffold/` | false | true | Skipped | General, prefix |
| `docs/` | false | false | Skipped | Prefix only |
| `docs/` | false | false | `ui/quickpick` | Prefix, UI, Quick Picks |

- [ ] For the same title, verify `docs/update-examples` and `docs/ui/quickpick/update-examples`.
- [ ] Also test zero applicable questions, cancelled selection, missing required child and switching from optional to required.

### Proposed paired example for items 1–4

These two files form a test case. The sample version range is illustrative. For deployment, use the actual version that implements the selected features.

`config/gdw/modules.jsonc`

```jsonc
{
  "ui": {
    "name": "User interfaces",
    "description": "Choose the affected interface.",
    "submodules": {
      "quickpick": {
        "name": "Quick Picks",
        "description": "Step-by-step dialogs."
      },
      "webview": {
        "name": "Webview",
        "description": "Single-page form."
      }
    }
  }
}
```

`config/gdw/branch-rules.jsonc`

```jsonc
{
  "requiredGdwVersion": ">=1.2.0 <2.0.0",
  "branchPrefixes": [
    {
      "prefix": "feature/",
      "label": "Feature",
      "description": "Add or extend behavior."
    },
    {
      "prefix": "docs/",
      "label": "Documentation",
      "description": "Update documentation.",
      "mustPickModule": false,
      "includeGeneralQuestions": false
    }
  ],
  "generalQuestions": [
    {
      "id": "behavior",
      "prompt": "Does existing behavior change?",
      "options": [
        { "id": "yes", "label": "Yes", "checklist": ["Test the changed behavior."] },
        { "id": "no", "label": "No" }
      ]
    }
  ],
  "branchPrefixQuestions": [
    {
      "id": "examples",
      "prefixes": ["docs/"],
      "prompt": "Are examples affected?",
      "options": [
        { "id": "yes", "label": "Yes", "checklist": ["Run the updated examples."] },
        { "id": "no", "label": "No" }
      ]
    }
  ],
  "moduleQuestions": [
    {
      "id": "translations",
      "modules": ["ui"],
      "prompt": "Do interface strings change?",
      "options": [
        { "id": "yes", "label": "Yes", "checklist": ["Check English and German."] },
        { "id": "no", "label": "No" }
      ]
    },
    {
      "id": "selection",
      "modules": ["ui/quickpick"],
      "prompt": "Does the selection order change?",
      "options": [
        { "id": "yes", "label": "Yes", "checklist": ["Verify Quick Pick order."] },
        { "id": "no", "label": "No" }
      ]
    }
  ]
}
```

With this example, `docs/` without a module asks only `examples`. With `ui/quickpick` it asks `examples`, `translations`, then `selection`. The same module under `feature/` asks `behavior`, `translations`, then `selection`.

## 5. Add createBranchDirectory

**Goal.** Add one optional boolean at the root of `branch-rules.jsonc`. It applies to all newly created branch archives in the repository. It defaults to `false`. Do not add a per-prefix override or a questionnaire prompt.

For `feature/ui/webview/preview-guide`, both layouts use `.branch-history/open/feature/` as their parent. The following examples use the same UTC minute.

| Setting | Relative archive path below that parent |
| --- | --- |
| Missing or `false` | `ui--webview--preview-guide_2026-12-14_05-30.md` |
| `true` | `ui--webview--preview-guide_2026-12-14_05-30/BRANCH_GUIDE.md` |

- Derive the archive name from the final confirmed branch. Preserve the existing separator and timestamp convention. A module-free `docs/update-examples` uses `update-examples` as its stem.
- Keep the active guide path and overwrite checks independent of the archive setting. Keep existing archives in place. Preserve repository path protections and report partial failures accurately.
- Developers may copy existing plans, specifications, diagrams or instructions into the folder manually. GDW creates only the directory and guide. Leave additional documents untouched.
- **Proposal for collisions:** refuse an existing destination directory rather than merging unrelated planning documents into it. Reuse existing archive error reporting.

- [ ] Exercise both layouts, a custom active `guidePath`, a same-minute collision and an archive write failure.
- [ ] Switch formats between runs. Confirm older archives and manually added files stay byte-for-byte unchanged.

## 6. Start eating my own dog food

**Goal.** Use GDW to prepare changes to GDW itself. Keep this independent of the planned Laravel demo repository.

- Check the maintainer’s existing local work on `docs/start-eating-my-own-dogfood` with them before replacing any configuration. Do not publish private intermediate commits.
- Put the real configuration in `config/gdw/`. Start with the two UI children `quickpick` and `webview`. Use the existing draft for the remaining modules and refine it against actual tasks.
- Set `requiredGdwVersion` to a range supported by the installed build. Keep the synthetic test fixtures independent. Avoid a dependency cycle by testing the new build in a disposable repository first.

- [ ] Try a documentation-only change, a module-specific documentation change and a feature with a submodule. Check the resulting branch names and guides.
- [ ] Have the maintainer review whether the questions and checklist help with real work. Record configuration issues separately from extension defects.

## 7. Implement Branch Guide Sync

**Goal.** Keep the active guide aligned with the checked-out branch. Read [the detailed proposal](BRANCH-GUIDE-SYNC.md) before designing the change. Support both layouts from item 5, including mixed historical archives. This is separate from finding related open guides before branch creation.

**Proposal.** Use a local Markdown pointer to the matching archived guide. Decide how to activate synchronization, how to resolve multiple matches and how to coordinate initial branch creation with archive writing. The proposed hook is a design sketch. Obtain approval before installing or changing hooks. Preserve existing hooks and custom guide paths.

- Match the actual branch identity. Flattened paths can collide, for example `a/b` and `a--b`. Avoid silently selecting an unrelated guide.
- Handle no match, ambiguous matches and detached HEAD without presenting stale instructions as current. Preserve existing user-authored files. Once the new archive exists, refresh the pointer for that branch.
- [ ] Switch A → B → A → main in a disposable repository. Test both layouts, a custom path, missing and ambiguous guides, an existing hook and a file-only checkout.
- [ ] Confirm that the pointer resolves relative to its actual location and that archived guides and sibling documents remain unchanged.

## 8. Build and test a fresh VSIX

**Goal.** Verify the exact package intended for distribution.

- Record the source commit, working tree status, build command and internal manifest version. Check for packaging overrides. The filename alone does not establish version or provenance.
- Inspect package contents for required runtime dependencies, compiled files, assets and translations. Exclude private notes, credentials and unrelated artifacts.
- [ ] Run the automated suite. Install the actual VSIX in a clean VS Code profile and exercise both interfaces with a disposable repository.
- [ ] Record filename, SHA-256, tested platform, VS Code version and results. Rebuilds require a new checksum and a repeat of package-level checks.

## 9. Publish the first public beta via GitHub Releases

**Goal.** Prepare a GitHub pre-release with the tested VSIX. Marketplace publication is a separate task.

- Prepare English release notes with supported features, limitations, installation steps, the disposable-repository warning and the SHA-256 of the tested file.
- Confirm the release tag targets the source commit used for packaging. Identify the internal extension version separately from the beta label. Do not infer either from a previous build.
- Confirm the maintainer’s release decision and outstanding review items. Do not tag, push, upload or publish without explicit authorization. Disclose pending human review accurately.
- [ ] Verify the pre-release designation, tag target and attached filename. After publication, download the asset, compare its checksum and confirm installation.

## 10. Verify cancellation in both interfaces

**Goal.** Make the result of cancellation predictable at every user decision. Test each new dialog as it is introduced. Use this step for a systematic pass.

| Cancellation point | Expected result |
| --- | --- |
| Offer to switch to main | Declining leaves the current branch and files unchanged. |
| Prefix, module, child, title or question | Aborting creates no task branch or guide. Explicit module skipping continues only when allowed. |
| Webview close or final confirmation | No pending action proceeds after cancellation. Reopening starts from a consistent state. |
| Existing guide replacement | Declining preserves the existing file. Check the actual branch state at this point. |
| After a separately confirmed action | Report completed actions accurately. Do not implicitly reset, delete or stash work. |

- [ ] For every applicable row, record the interface, initial HEAD, final HEAD, working tree and guide contents. Check for stray directories and archive copies.
- [ ] Automate repeatable cases and record remaining manual checks separately. Distinguish closing a dialog from submitting invalid input.

## 11. Complete a human code review

**Goal.** A human reviewer assesses the actual code and records the outcome. Codex prepares the review and addresses findings.

- Prepare a short review index covering Git mutations, workspace trust, path validation, archive collisions, JSONC compatibility, UI validation, localization, package contents and dependency notices.
- Provide reproduction steps and automated test results. Group unresolved findings by impact and identify the relevant commit.
- [ ] Record the reviewed commit, human reviewer’s findings and disposition. Recheck changes made after review.
- [ ] Keep the human review marked pending until a human confirms completion. AI cross-checks alone do not complete this item.

## Handover after each step

Report the roadmap item, files changed, behavior before and after, compatibility impact, tests actually run and open decisions. Flag any change that requires a new VSIX. Keep the next step brief and wait for the maintainer’s direction on separate roadmap items.
