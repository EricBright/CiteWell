# R42: item-menu unification plan

**Status:** planned 2026-12-01. The first bounded slices are on the R42 test branch; the unified
policy is not implemented yet.

## Why this exists

The first menu fixes were made command by command: global library commands, attachment Open File,
View Online, Show File, Find Full Text, and preview removal. That improves the current menus but
leaves the underlying policy scattered across `buildItemContextMenu()`, `ViewOptions`, and local
`hidden` toggles.

R42 should replace that with one capability model.

## Policy

> A command that can apply to the current selection category stays visible and is disabled when it
> cannot run now. A command is removed only when the feature does not exist in CiteWell.

Examples:

| Command | Visibility rule |
|---|---|
| New, Import, Export, Find | Persistent global commands |
| Open File | Visible only for a selected file-backed child attachment |
| Show File | Persistent in the item context menu; disabled without a file |
| Find Full Text | Persistent for regular items; disabled for media, missing identifiers, existing full text, or read-only libraries |
| View Online | Linked URL attachments only; not parent items |
| Duplicate, Merge, Move to Bin, Export, Report | Visible according to selection category, disabled when inapplicable |

## Phase 1: inventory and decisions

Build a table of every item-context command with:

- the selection categories it applies to;
- whether it is global, selection-specific, file-specific, or feature-absent;
- the current source of visibility and disabled state;
- the intended visible/disabled/removed state.

Resolve the remaining product decisions in that table before changing code.

## Phase 2: one capability model

Introduce a small command contract shared by the item context menu and `ViewOptions`:

```text
id, label, icon, visibleFor(selection), canRun(items), run(items)
```

`buildItemContextMenu()` should render from that model rather than maintaining separate `show`,
`disable`, and `hidden` sets. `ViewOptions` should expose the same contract instead of
`canHandleItem()` plus a separate `disabled` property. The model must preserve per-command
selection and library-editability checks.

## Phase 3: test matrix

Use one table-driven suite covering:

- book;
- journal article;
- video recording / YouTube;
- PDF, HTML/snapshot, and image attachments;
- parent plus child attachment;
- linked URL attachment;
- read-only library;
- trash and feed;
- multiple selection.

For every command assert **visible + enabled**, **visible + disabled**, or **removed** consistently.
The test must fail if a command disappears when it should be disabled.

## Phase 4: acceptance and merge

1. Rebuild the staging app from the R42 branch.
2. Inspect the item and attachment context menus visually.
3. Merge only after the matrix and visual check pass.
4. Keep the Flatpak/systemd Firefox activation issue separate; it is host-side and not part of R42.

## Exit criterion

A single policy and test matrix govern every item-context command; no command is hidden merely
because it is temporarily inapplicable.

*For the full documentation index, see [index.md](index.md).*
