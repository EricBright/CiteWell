# R42: one item-menu policy

**Status:** Phases 1–3 implemented on `test/r42-unified-menu` on 2026-12-02. The item context
menu and the toolbar locate menu now use declarative command rows. The staging-app visual check
passed for a book and a child PDF attachment; a clean full-suite run is still open.

## What the first draft said

The first draft had four phases: inventory, one capability model, a test matrix, and visual
acceptance. Its policy was:

> A command that can apply to the current selection category stays visible and is disabled when it
> cannot run now. A command is removed only when the feature does not exist in CiteWell.

Its proposed command contract was:

```text
id, label, icon, visibleFor(selection), canRun(items), run(items)
```

That was the right direction, but not enough to build from. It did not say what a "selection
category" is, how a command is rendered, where actions live, how separators and order survive, or
how concurrent menu builds are kept from drawing stale state. It also treated "does not apply to
this kind of selection" and "cannot run right now" as one question.

## The two questions

Every command answers two separate questions. This split is the centre of R42.

1. **Does this command belong in the menu for this selection at all?** This is *applicability*.
   It is about object kind, view kind, and selection shape. If it is false, the command is
   **omitted**. Example: Restore has no meaning outside the trash; Merge has no meaning for one
   item; View Online has no meaning for a parent record.
2. **Can it run now?** This is *availability*. It is about transient state: library permissions,
   file access, identifiers, an existing relation, a missing path. If it is false, the command
   stays **visible and disabled**. Example: Show File with no file; Find Full Text with no DOI or
   URL; Add to Collection in a read-only library.

The result is three states, not two:

- **omitted** — structurally irrelevant to this selection;
- **visible + enabled**;
- **visible + disabled**.

A command is removed from the registry only when **the feature does not exist in CiteWell**.
That is different from "the current selection cannot use it". This keeps the context menu useful
without turning every right-click into a list of thirty mostly impossible actions.

The global menubar remains stricter: shared menubar commands stay visible and are disabled outside
the library. A context menu is selection-specific by nature; a menubar is not. R42 applies the
same *model* to both, with a different surface policy.

## Architecture: six layers

No new `.js` file is allowed by the repository rule. The model therefore lives in the existing
menu code in `chrome/content/zotero/`, but the layers stay separate.

### 1. Selection snapshot

One async step reads the current selection and view once. It produces a plain context object:

```text
surface     "context" | "toolbar"
view        library, collection, search, duplicates, publications, feed, trash, recently-read
permissions editable, filesEditable
items       real Zotero items for actions
facts       plain booleans/enums derived from those items
signature   item ids/keys and view ids used to detect a stale build
```

Facts are deliberately concrete: `allRegular`, `anyRegular`, `allNotesOrAttachments`,
`allTopLevel`, `containsFeed`, `containsAnnotation`, `count`, `sameLibrary`, `fileAttachments`,
`linkedURLAttachments`, and so on. Commands do not re-interrogate items with their own loops.

### 2. Capability checks

Expensive or compound checks are named functions over the snapshot: `canFindFile`, `canMerge`,
`canRelate`, `canIndex`, `canRecognize`, `canUnrecognize`, `canDelete`, `canRestore`,
`canOpenFile`, `canShowFile`, `canViewOnline`. They are evaluated lazily and memoized, so a
file path or a database query is not repeated once per command.

A capability that throws is logged and treated as false. It disables that command; it must not
reject the whole menu.

### 3. Command registry

Each command is one record. The record owns policy, not DOM position:

```text
{
  id: "item.findFile",
  group: "locate",
  order: 20,
  surfaces: ["context"],
  applies(ctx): structural test,
  available(ctx): transient test,
  label?(ctx): optional dynamic label,
  icon?: optional icon class
}
```

Static labels and `oncommand` handlers can stay in the XHTML view for now. Dynamic labels and
actions stay with the record. The registry is the only source of visibility, order, grouping and
disabled state. A new command is one row plus its existing action, not six edits spread through
the builder.

### 4. Resolver

The resolver is a pure projection from context to a menu model:

```text
[
  { group: "open",    items: [{ id, disabled, label }, ...] },
  { group: "create",  items: [...] },
  ...
]
```

It evaluates `applies` first, then `available`; it never mutates a command object. It emits groups,
not separators. Separators are derived later from non-empty groups.

### 5. Renderer

The renderer applies the model to the existing XUL menu:

- every core item carries a stable `data-item-command` id;
- no `menu.children[index]` lookups and no positional parity;
- all core items are placed in registry order, before any `.zotero-custom-menu-item`;
- hidden/disabled and labels are reset on every build;
- separators are inserted only between non-empty groups;
- plugin items and the plugin separator/group are left to `Zotero.MenuManager`.

This keeps the static XHTML as the view layer. It is lower risk than generating every menu item
from JavaScript, and it preserves existing l10n, icons, submenus, accesskeys and plugin counts.
The registry still remains the single source of policy, order and state. A contract test prevents
the view and registry from drifting. The three locate commands (Open File, View Online, Show File)
are static rows too; the old dynamic context builder is no longer called. The toolbar locate menu
still uses the older `ViewOptions` objects and is the remaining Phase 3 adapter.

### 6. Actions

Actions remain the existing `ZoteroPane` methods and XHTML `oncommand` handlers in this phase.
The menu model is advisory: every destructive action still re-checks permissions when it runs.
Moving all actions into the registry is a later cleanup, not a prerequisite for R42.

## Concurrency and failure rules

- A monotonic build token and a selection signature guard every async build. If the selection or
  view changes while the model is being built, the build is abandoned; the popup is not opened
  with stale items.
- `onItemsContextMenuOpen` and the toolbar locate menu get separate snapshots. They do not share
  mutable `ViewOptions` state.
- No command object stores `disabled`, `l10nId` or a selected-item list between builds.
- If an `applies` check throws, omit the command and log. If an `available` check throws, keep the
  command visible and disabled.
- The add-attachment submenu listener is registered once, not once per menu build.

## Command inventory

Abbreviations: **R** regular item, **N** note, **A** attachment, **FA** file attachment,
**UA** linked-URL attachment, **multi** more than one item, **lib** editable library, **files**
filesEditable.

| Command | Applies (otherwise omitted) | Disabled when | R42 note |
|---|---|---|---|
| Show in Library | non-trash, non-empty; not library root | selection spans libraries | Current only handles a single item; extend to multi |
| Add Note | single R, non-feed | `!lib` | **Currently never shown**; Markdown-note feature still exists |
| Add Attachment | single R, non-feed | `!lib`; file/link children also need `files` | **Currently never shown**; listener is added per build |
| Find Full Text | any R, not duplicates/feed | `!files` or no selected R eligible | Current is close; keep visible disabled |
| Toggle Read | feed view / feed items | never | Label changes between read and unread |
| Change Parent Item | all N/A | `!lib` | Current only shown for N/A; keep visible disabled in read-only |
| Add to Collection | top-level items, non-feed | `!lib` | Current hides in read-only; show disabled instead |
| Remove from Collection | collection, publications, recently-read | child not removable | Label varies by view |
| Duplicate and Convert | single book/bookSection, not publications | `!lib` | Current |
| Duplicate Item | single R, not publications | `!lib` | Current |
| Restore to Library | trash | not restorable | Current |
| Move to Trash | non-trash, non-feed | `!lib`; any FA and `!files` | Current |
| Delete from Library | trash | not deletable | Current |
| Merge Items | multi R, non-feed, not duplicates | not mergeable | Current hides; duplicates view keeps its own merge flow |
| Relate Items | multi, non-feed | all already related | Current |
| Export | non-feed, includes R or N | no exportable content | Current hides pure-A selections and disables empty notes |
| Create Bibliography | non-feed, includes R | no R | Current hides pure-A selections; keep that omission |
| Create Report | non-feed | selection spans libraries | Current |
| Retrieve Metadata | PDF/EPUB A | `!canRecognize` | Current hides; show disabled when it cannot run |
| Unrecognize | PDF/EPUB A | `!canUnrecognize` | Current hides; show disabled |
| Create Parent | top-level A | `!files` | Current |
| Reindex | A | `!canReindex` | Current hides; show disabled |
| Open File | selection resolves to a file-backed attachment (child, or a parent's best child) | no path | Current only offers this for a child attachment and hides it when the path is missing. Replaces the parent's mislabelled View in Tab/Window action |
| Show File | any item | no file-backed child/attachment | Current |
| View Online | UA | no valid URL | Current hides invalid URL; show disabled |
| View in Tab/Window | **retired** | — | The label promised an in-app view but `Zotero.FileHandlers.open()` hands the file to the host (D30). The parent case moves to Open File; the toolbar copy is gone as well |
| External/Internal Viewer | **retired** | — | `canHandleItem()` already returns false; remove dead rows |
| PubMed / PMC | toolbar only | no PMID/PMCID | Keep as toolbar-only locate commands |
| Library Lookup | toolbar only | no resolver | Keep toolbar-only |
| Locate engines | toolbar/context after core | — | Dynamic locate engines stay a separate appended group |

The inventory resolves the immediate one-off bugs too: Add Note and Add Attachment come back;
Add to Collection, Retrieve Metadata, Unrecognize, Reindex and Open File become visible disabled
when their precondition fails; View in Tab/Window and the external/internal viewer disappear.

## Surface policy

| Surface | Contents | Rule |
|---|---|---|
| Item context menu | core commands + applicable locate commands | structural omission, transient disable |
| Locate toolbar | locate commands, no core item commands | same rows, `surface: "toolbar"` |
| Menubar | shared commands | already stable; unchanged by R42 |
| Plugins | `.zotero-custom-menu-item` | untouched; counted by `MenuManager` after core render |

The context menu caps locate options at 20 selected items, as today. That is a performance rule,
not a command policy; the core menu is unaffected.

## Migration plan

Each phase is a layer, not a command. There is no "fix Show File, then fix Find Full Text" branch.

### Phase 0 — decisions (done 2026-12-02)

The four decisions below are approved.

### Phase 1 — snapshot, facts, capabilities (done 2026-12-02)

`ZoteroPane._itemMenu.buildContext()` now snapshots the selection and view, derives facts, and
memoizes the named capabilities. The truth-table tests cover regular items, child PDFs, parents
with file children, linked URLs, empty selections, feeds, multi-select, read-only views and trash.

### Phase 2 — resolver and static renderer (done 2026-12-02)

The old `options` array, `m` index map and `show`/`disable`/`multiple` Sets are gone from
`buildItemContextMenu()`. Every static item carries `data-item-command`; the renderer orders
them, applies labels and disabled state, and generates separators. Add Note and Add Attachment
return; Add to Collection, Retrieve Metadata, Unrecognize, Reindex and Open File stay visible
disabled when their precondition fails; Open File now covers a parent's best child.

### Phase 3 — toolbar locate adapter (done 2026-12-02)

`locateMenu.js` no longer has the mutable `ViewOptions` objects or the in-app View in Tab/Window
commands. The sidebar locate menu renders `LocateCommands` rows: Open File, View Online, PubMed,
PubMed Central, Library Lookup, then the dynamic locate engines and Manage Lookup Engines. The item
context menu's locate rows remain in the item registry. `buildContextMenu()` is retained only for
compatibility with the old test; it renders no toolbar-only commands.

### Phase 4 — contract, matrix, visual check (in progress)

The model, DOM contract, separator and locate-row tests pass. The full suite is not clean:
`collectionTreeTest`'s Publications wizard tests fail with `Zotero_Publications_Dialog is not
defined` and cascade into timeouts. With `CI=1` the first, explicitly skipped test does skip; the
other three are unguarded and fail. The dialog failure is outside this menu change and needs its
own triage. The real staging-app visual check is also still open. Merge to `citewell` only after those agree.

## Tests

Tests stay in the existing suites; no new standalone JS file.

1. **Truth table.** One case per context: book, journal article, video, PDF, HTML, image, linked
   URL, parent + child, multi regular, multi mixed, read-only, trash, feed, duplicates,
   publications, recently-read, cross-library, empty. Each case lists expected omitted, enabled
   and disabled commands. A command that disappears when it should be disabled fails the test.
2. **Contract.** Every `[data-item-command]` has exactly one registry row; every row has one DOM
   element; ids are unique; no retired id remains; every group is known.
3. **Renderer.** No positional lookups; order matches the registry; no leading, trailing or double
   separators; plugin sentinel item survives a build.
4. **Staleness.** A deliberately delayed capability, with a selection change before it resolves,
   must not render the old selection.
5. **Behavior.** Add Note and Add Attachment visible for a regular item; Open File enabled for a
   child file and for a parent with a best file child; Open File disabled for a missing path;
   View Online omitted for parents and local files; View in Tab/Window absent; read-only commands
   visible disabled.
6. **Falsifiability.** For at least the destructive and file commands, break the expected state
   deliberately once and confirm the matrix goes red. A green suite that cannot fail is not
   evidence.

## Acceptance

- No command is hidden merely because a transient precondition failed.
- No command is visible when its feature is absent.
- No menu has an empty separator, duplicate separator, or separator at an edge.
- Add Note, Add Attachment, Open File, Show File, Find Full Text, View Online, Restore/Delete,
  Merge/Relate, Export/Bibliography/Report, Retrieve Metadata/Unrecognize, Create Parent and
  Reindex each have a clear row in the inventory and a test case.
- Read-only, trash, feed, duplicates, publications, recently-read and cross-library are covered.
- A plugin sentinel menu item is preserved and counted.
- Visual check: book, journal article, video, PDF, HTML, linked URL, parent + child, read-only,
  trash, feed, multi.
- Targeted menu/item-pane tests pass; `xtask` tests pass; docs checks pass.

## Decisions (approved 2026-12-02)

1. **Applicability vs availability.** Accept that context menus omit structurally irrelevant
   commands, while transient failures stay visible and disabled. This is what keeps a context menu
   from becoming a thirty-item disabled list. The global menubar stays fully stable.
2. **Retire View in Tab/Window and widen Open File.** The command no longer tells the truth:
   there is no in-app reader or note editor; the file goes to the host. Remove it. In the same
   step, Open File must cover a parent whose best child is a file, so removing the mislabelled
   command does not remove the parent's only direct file-opening action. The old test that
   asserted "no Open File on a parent" is reversed deliberately.
3. **Restore Add Note and Add Attachment.** Both features still exist; they were hidden by the
   note-editor removal. They return as normal rows.
4. **Pure-attachment output commands.** Keep Export and Create Bibliography omitted for an
   attachment-only selection, because neither command can consume an attachment. This is a
   structural omission, not a temporary disable.

## Implementation notes

- `ZoteroPane._itemMenu` is the item model and resolver. `ZoteroPane._itemMenuRenderer` is its
  DOM projection. `ZoteroPane.openSelectedFiles()` and `openSelectedURLs()` are the two new
  actions; Show File reuses `showItemsInFilesystem()`.
- `Zotero_LocateMenu` now has a small `LocateCommands` table for the sidebar: Open File, View
  Online, PubMed, PubMed Central and Library Lookup. It keeps the dynamic locate engines and
  Manage Lookup Engines after those rows. The sidebar no longer carries the obsolete
  tab/window-mode plumbing.
- The add-attachment submenu listener is now declared once in `zoteroPane.xhtml`; the old
  per-build listener is gone.
- `ZoteroPane.buildItemContextMenu()` returns `false` when the selection changes during the async
  build, and `onItemsContextMenuOpen()` does not open a stale popup.
- `_itemMenu` and `_itemMenuRenderer` are internal test seams, not a public plugin API.

## Out of scope

- The collection context menu.
- The global menubar (already covered by the first slice).
- Plugin API behavior; R42 only preserves plugin items.
- Keyboard mnemonics and accesskeys (R43).
- The Flatpak/systemd Firefox activation issue; it is host-side.

*For the full documentation index, see [index.md](index.md).*
