# Translating GDW

English is the source language. Translations of the current UI use two files.

- Copy `package.nls.json` in the repository root to `package.nls.<locale>.json` next to it. Keep the keys and translate the values. These strings are used in extension metadata and the Command Palette.
- Copy `l10n/bundle.l10n.json` to `l10n/bundle.l10n.<locale>.json`. Keep the English keys and translate the values. Preserve placeholders such as `{0}`. These strings are used in messages and prompts from the extension code.

For example, the locale suffix for German is `de`. Test with the target VS Code display language and run the GDW command in a configured test repository. Repository-provided module and questionnaire text appears as supplied by the repository.
