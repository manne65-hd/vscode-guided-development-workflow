# Capture a supplier delivery note reference

Allow staff to record an optional supplier delivery note reference when creating a goods receipt.

## Context

- Module: Goods Receiving (`receiving`)
- Base: `main` at `d34db33`
- Base update: Already up to date
- Feature branch: `feature/receiving-delivery-note-reference`

## Answers

- How does this task affect the API? — Extend an existing API compatibly
- Does the database schema change? — Yes
- Do existing records need to be updated? — No
- Is the supplier delivery note reference required? — Optional

## Development guidance

- Preserve existing field names, types, and meanings. Check that clients tolerate the new response field.

## AI implementation instructions

- Use the repository's migration mechanism to update the schema.
- Allow a receipt to be saved without a supplier delivery note reference.

## Acceptance checklist

- [ ] Verify that an existing request without the new field still succeeds.
- [ ] Verify that the schema migration succeeds with existing records.
- [ ] Verify that records saved before the change remain usable without a backfill.
- [ ] Verify that a receipt can be saved both with and without a reference.
