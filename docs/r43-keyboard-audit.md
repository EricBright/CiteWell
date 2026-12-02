# R43 Phase 0 audit

**Date:** 2026-12-02 · branch `test/r43-keyboard-accessibility` · planning evidence only.

This is the Phase 0 inventory for [R43](r43-keyboard-accessibility.md), kept as a historical
snapshot. Several bindings listed here have since changed; the current map is in the plan. It
records what existed at the audit, what was already conventional, and what needed a decision.
The working policy is **KDE-first for Linux app chrome, browser conventions inside the embedded
Browse tab, and a separate platform profile for any future macOS or Windows build**.

## Environment

- CiteWell source `2026.12.02.SOURCE`; staging window titled `My Library - CiteWell`.
- KDE Plasma on Wayland; Orca **51.1**; AT-SPI2 **2.62.1**.
- Static inventory from `chrome/content/zotero/zoteroPane.xhtml`,
  `chrome/content/zotero/standalone/standalone.js`, `chrome/content/zotero/xpcom/zotero.js`,
  `chrome/content/zotero/preferences/preferences.js`, and the en-US DTD/FTL files.
- Runtime accessibility tree inspected with `pyatspi` while Orca was running. The F10 probe used
  synthesized AT-SPI key events; it is recorded as inconclusive, not as a pass or fail.

## Main-window shortcuts

The existing binding layer is a mixture of XUL `<key>` elements and `Zotero.Keys` preferences.
The preferences are single letters with a fixed `Ctrl+Shift`/`Cmd+Shift` modifier, not arbitrary
key combinations.

| Command | Current binding | KDE standard | Finding |
|---|---|---|---|
| Close | `Ctrl+W` | `Ctrl+W` | conventional |
| Quit | `Ctrl+Q` | `Ctrl+Q` | conventional |
| Find | `Ctrl+F` | `Ctrl+F` | conventional |
| Find next | `F3`, also `Ctrl+G` | `F3` | `Ctrl+G` conflicts with KDE Go to Line |
| Find previous | `Shift+F3` | `Shift+F3` | conventional |
| Undo / redo | platform `Ctrl+Z` / `Ctrl+Shift+Z` | same | conventional |
| Cut / copy / paste | platform `Ctrl+X/C/V` | same | conventional |
| Select all | `Ctrl+A` | `Ctrl+A` | conventional |
| Move to Bin | `Delete` | `Delete` | conventional |
| New browse tab | `Ctrl+T` | browser convention | browser-level, not KDE |
| Focus Browse address | `Ctrl+L` | browser convention | browser-level |
| Back / forward | `Alt+Left` / `Alt+Right` | same | conventional |
| Next / previous tab | `Ctrl+Tab`, `Ctrl+PgDown` / `Ctrl+PgUp` | `Ctrl+PgDown` / `Ctrl+PgUp`, `Ctrl+Tab` | conventional |
| Settings | `Ctrl+,` | `Ctrl+Shift+Comma` | **deliberate deviation or migrate** |
| New Item | `Ctrl+Shift+N` | `Ctrl+Shift+N` is Create Folder | **potential conflict** |
| New Note | `Ctrl+Shift+O` | none | browser `Ctrl+Shift+O` opens Library |
| Focus Libraries | `Ctrl+Shift+L` | none | app-specific |
| Quick Search | `Ctrl+Shift+K` | none | browser `Ctrl+Shift+K` opens Web Console |
| Copy Item Citations | `Ctrl+Shift+A` | none | browser `Ctrl+Shift+A` is Add-ons |
| Copy Items | `Ctrl+Shift+C` | none | app-specific |
| Toggle All Read | `Ctrl+Shift+R` | none | browser hard reload |
| Toggle Read | `Ctrl+Shift+\`` | none | app-specific |
| Save to Zotero | `Ctrl+Shift+S` | `Ctrl+Shift+S` is Save As | **potential conflict; feeds only** |
| Import | `Ctrl+Shift+I` | none | app-specific |
| Import from Clipboard | `Ctrl+Shift+Alt+I` | none | app-specific |
| Advanced Search | `Ctrl+Shift+F` | `Ctrl+Shift+F` is Full Screen | **potential conflict** |

The shortcut preferences UI currently exposes only New Item, New Note, Focus Libraries, Quick
Search, Copy Item Citations, Copy Items, and Toggle All Read. It edits one character and assumes
`Ctrl+Shift`; it cannot represent `Ctrl+W`, `Alt+Left`, `F3`, or a full key sequence.

## Access keys

Access keys come from two places: DTD entities in the legacy XUL menus and Fluent `.accesskey`
attributes in the translated labels. A grep of only `accesskey=` in XHTML is therefore incomplete.

### Top-level menubar

| Menu | Access key | Source |
|---|---|---|
| File | `F` | DTD |
| Edit | `E` | Fluent `menu-edit` |
| View | `V` | DTD |
| Tools | `T` | DTD |
| Help | `H` | DTD |
| Go | `G` | reader-only |
| Settings | none | toolbar button, not a menu |

### Menu items with access keys today

- File: Close `C`, Exit `x`, Find `F`.
- Edit: Undo `U`, Redo `R`, Cut `t`, Copy `C`, Paste `P`, Delete `D`, Select All `A`, Find in Page
  `F`, Find Again `g`, Switch Text Direction `w`.
- View, Tools, Go: no item access keys in the main library menu.
- Help: Support and Documentation `D`, Debug Output Logging `L`, Check for Updates `U`, About `A`.

This is the current main-window set, not a complete keyboard path. Most menu items have no access
key, and the missing ones are not automatically a defect: KDE/Qt generates menu mnemonics from
labels, while XUL requires them explicitly and they must be localized.

## Focus and accessibility tree

The main frame exposed these named surfaces:

- menu bar `Application`: File, Edit, View, Tools, Settings, Help;
- toolbar buttons: New Collection, Filter Collections, New Item, Add Item(s) by Identifier, Add
  Attachment, New Note, Quick Search mode, Advanced Search;
- trees: Collections, Items;
- item pane: Title, Item Details, Info, Abstract, Attachments, Notes, Libraries and Collections,
  Tags, Related;
- page tabs: Item Details, Locate, Toggle Item Pane.

The tree probe did not find a focused menu after synthesized F10. That is **inconclusive**: the
event may not have reached Gecko's native menubar handling. A real keyboard pass is still required.

Not yet recorded:

- focus order through the main window and dialogs;
- focus visibility in light, dark and high-contrast themes;
- focus return after closing menus and dialogs;
- keyboard traps;
- Orca speech for names, roles, states and duplicate labels;
- icon-only controls and tooltip exposure;
- `Menu`/`Shift+F10` context-menu access.

## Initial findings

1. **The shortcut editor is narrower than the shortcut set.** It assumes `Ctrl+Shift` + one letter.
   It cannot remap the existing standard shortcuts or the larger key combinations.
2. **Several existing bindings collide with KDE or Firefox conventions:** `Ctrl+Shift+N`,
   `Ctrl+Shift+S`, `Ctrl+Shift+F`, `Ctrl+G`, `Ctrl+Shift+O`, `Ctrl+Shift+K`, `Ctrl+Shift+A`,
   `Ctrl+Shift+R`.
3. **`Ctrl+,` for Settings is a deliberate deviation** from the current KDE
   `Ctrl+Shift+Comma`; it must be either accepted in the inventory or migrated.
4. **Access-key coverage is low but not a target.** The menubar has the expected top-level keys;
   most menu items do not. Adding 199 English letters would be wrong.
5. **Access keys have two localization sources.** Any validator must read DTD and Fluent, not just
   XHTML attributes.
6. **AT-SPI exposes useful names for the main surfaces**, but the F10/focus/Orca evidence is not yet
   sufficient to accept R43.

## Next Phase 0 actions

1. Complete the shortcut table for all dialogs and toolbar actions, including dynamic keys from
   `Zotero.Keys`.
2. Run the keyboard-only walkthrough with a real keyboard on the staging app: F10, Alt, Menu,
   Shift+F10, Esc, Tab, Shift+Tab, Enter, Space, arrows, Home/End.
3. Record focus order, focus ring screenshots and dialog focus return.
4. Run Orca with speech and record names, roles, states, duplicate labels and icon-only controls.
5. Decide the Settings shortcut, shortcut-editor scope and access-key strategy before Phase 1.

*For the full documentation index, see [index.md](index.md).*
