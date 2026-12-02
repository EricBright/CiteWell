# R43: keyboard and accessibility pass

**Status:** reviewed draft, 2026-12-02. Planning only; no shortcut or accessibility behaviour has
changed. Development branch: `test/r43-keyboard-accessibility`.

## Why this exists

R42 made the menus stable and gave every item-context command a stable identity. The remaining HIG
cluster is keyboard and accessibility: the audit still measures 6 of 26 menus and 8 of 199 menu
items with an access key, and the runtime focus/Orca pass has never been done. That number is a
prompt to investigate, not a target.

Accessibility is behaviour first. Shortcuts are accelerators, not the only way to reach a feature.
KDE's HIG says primary workflows must stay visible, and shortcuts or context menus must never be
the sole access to functionality.

## The three contracts

These are separate and must not be collapsed into one "shortcut" task.

### 1. Shortcut contract

- Standard actions use the current KDE `KStandardShortcut` defaults, or record a deliberate
  deviation. CiteWell cannot call `KStandardShortcut` or `KGlobalAccel`; it must mirror the values
  in its own registry and test the real XUL key elements.
- App-specific shortcuts are **user-assignable**. The existing Preferences → Advanced → Keyboard
  Shortcuts section is the seed, not a complete solution.
- Do not use `Meta` for app-specific shortcuts; it belongs to Plasma's global shortcuts.
- `Ctrl+Alt` is not an absolute prohibition, but it is commonly global and must be checked against
  Firefox and Plasma. Avoid it unless a conflict check justifies it.
- Use modifier + alphanumeric for app shortcuts. Do not use a bare function key for a custom
  action.
- Every command with a default shortcut must be remappable. A command without a default shortcut
  does not need one invented for it.

### 2. Access-key contract

- Access keys are the underlined letters activated with `Alt`. They are label-derived, localized,
  and **not user-assignable**.
- A key must appear in the localized label, be unique within its scope, and not collide with a
  standard shortcut or a browser/Plasma key.
- Scopes:
  - top-level menubar: unique across the menubar;
  - each menupopup: unique among its direct actionable items, including the submenu parent;
  - each dialog: unique among visible controls that expose an access key.
- Access keys are not a coverage metric. Do not assign one to every item. Use them where they make
  menu discovery genuinely easier, especially the menubar and high-frequency menus.
- KDE/Qt auto-generates menu access keys from labels. XUL does not, so CiteWell needs a
  localized mechanism. Prefer explicit localized attributes for the initial high-value menus; any
  automatic allocator must be tested against every shipped locale before it is trusted.

### 3. Global-shortcut contract

- Plasma owns global shortcuts. CiteWell does not register `Meta` bindings.
- App shortcuts must not override Firefox or Plasma defaults without a recorded reason.
- A "global shortcut" is not an app setting. It is a system-level binding.

## Source of truth

- **Standard defaults:** KDE Frameworks 6 `KStandardShortcut`, fetched 2026-12-02. The plan will pin
  the source and date in the audit table; a later KDE change is a deliberate update, not a silent
  drift.
- **Runtime bindings:** the actual XUL `<key>` elements and menu access keys. A document alone is
  not evidence that a shortcut works.
- **User overrides:** the existing `extensions.zotero.keys.*` preferences and the Preferences
  keyboard section.
- **Accessible semantics:** the Gecko accessibility tree exposed over AT-SPI; Orca is the Linux
  screen reader used for the manual check.

Useful references:

- [KDE HIG: Powerful when needed](https://develop.kde.org/hig/powerful_when_needed/)
- [KDE HIG: Accessibility and inclusiveness](https://develop.kde.org/hig/accessibility/)
- [KDE HIG: Text and labels](https://develop.kde.org/hig/text_and_labels/)
- [KDE HIG: Layout and navigation](https://develop.kde.org/hig/layout_and_nav/)
- [KStandardShortcut](https://api.kde.org/kstandardshortcut.html)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Phase 0 — inventory and runtime probe

No code changes.

1. **Action inventory:** every command that is reachable from a menu, toolbar, dialog or shortcut.
   Columns: command id, label, context, current binding, KDE standard binding, deliberate deviation,
   user-remappable, access key, accessible name.
2. **Runtime shortcut probe:** list the real `<key>` elements and their `key`, `modifiers`,
   `command` and enabled state. Record duplicates and conflicts.
3. **Keyboard probe:** with no mouse, open the menubar, a context menu, a dialog, Settings and the
   item pane. Record whether `F10`, `Menu`, `Shift+F10`, `Esc`, `Tab`, `Shift+Tab`, `Enter`, `Space`,
   arrow keys and `Home`/`End` work. Do not assume Firefox/XUL handles them.
4. **Focus inventory:** tab order on the main window, item tree, item pane, Settings and dialogs;
   visible focus state; focus return after closing menus and dialogs; any trap.
5. **Access-key inventory:** current access keys, their localized labels and their scope. Note
   duplicates, missing letters, and keys that conflict with browser/Plasma bindings.
6. **Orca inventory:** names, roles and states for the main surfaces; duplicate names in a window;
   icon-only controls; tooltips; dynamic status.

The inventory is the deliverable. The first pass is recorded in
[r43-keyboard-audit.md](r43-keyboard-audit.md); focus, real-key F10/Menu/Shift+F10 and Orca speech
are still open.

## Phase 1 — shortcut registry and standard mapping

- Establish a small app-level shortcut registry with the KDE standard default, the current binding,
  scope and an override key.
- Add a versioned standard-shortcut data file under `resource/` if runtime code needs it. This is
  data, not a new JavaScript file.
- Compare the real XUL `<key>` elements with the registry. Fail on duplicate bindings, missing
  standard actions, app-specific `Meta`, and known Firefox/Plasma collisions.
- Decide the Settings shortcut explicitly. CiteWell currently uses `Ctrl+,`; current KDE
  `KStandardShortcut` lists `Ctrl+Shift+Comma`. Keep or migrate only after the inventory records
  the reason.
- Expand the existing Preferences keyboard section to cover every command that already has a
  default shortcut. Do not require every command to have a shortcut.
- Do not build a second global shortcut system; app bindings stay in-app.

## Phase 2 — focus and keyboard access

- Verify `F10`/`Alt` menubar access, `Menu` and `Shift+F10` context-menu access, `Esc` dismissal and
  focus return in the real app.
- Make focus visibly distinct from selection, including inactive-window selection.
- Fix tab order, focus traps, hidden focus and focus that is lost when a menu, dialog or tab
  closes.
- Ensure the default button, cancel path, checkboxes, radios and toggles work from the keyboard.
- Preserve the existing focus-ring mixins and test them in light, dark and high-contrast schemes.

## Phase 3 — access keys and localization

- Start with the top-level menubar and the highest-frequency menus.
- Use the concrete scope model above; validate uniqueness and label membership at runtime, not only
  by grepping XHTML.
- Prefer explicit localized access-key attributes. If an automatic allocator is introduced, it
  must run from the localized label, avoid unavailable letters, and be tested in all eight shipped
  locales.
- Do not add access keys to text fields, search boxes or controls where `Alt+letter` would interfere
  with input methods.

## Phase 4 — Orca and AT-SPI

Run the KDE accessibility checklist manually with Orca:

- every element announces an intelligible name and type;
- no duplicate labels in the same window;
- icon-only buttons have accessible names;
- tooltip text is exposed, not hover-only;
- disabled items announce their disabled state;
- progress, errors and status changes are announced;
- the item tree, item pane and Settings frame are navigable and not silent.

Record the environment: CiteWell version, Orca version, AT-SPI version, desktop theme and scale.
A green test suite does not substitute for this pass.

## Phase 5 — tests and close-out

Static and runtime tests belong in existing suites; no new standalone JavaScript file.

1. **Static:** standard manifest coverage; duplicate bindings; app-specific `Meta`; access-key
   uniqueness per scope; access-key letter present in the localized label; missing accessible name.
2. **Runtime:** `F10`, `Shift+F10`, `Esc` focus return, tab order, focus ring presence, dialog
   focus restore, and a keyboard-only workflow test.
3. **Manual:** the Orca checklist and the recorded keyboard-only walkthrough.
4. **Falsifiability:** break one binding and one access key deliberately and confirm the tests go
   red.

## Acceptance

- Every standard action has a KDE default or a recorded deviation.
- Every command with a default shortcut is remappable; no hidden fixed app shortcut remains.
- No app-specific `Meta` binding; documented Firefox/Plasma conflict check.
- Keyboard-only pass covers the main workflows with no keyboard trap.
- Focus is visibly distinct; dialogs and menus restore focus.
- Orca names, roles and states pass on the main surfaces; no duplicate labels in a window.
- Access keys are localized, unique per scope and used only where useful.
- Static, runtime and manual evidence are recorded.

## Open decisions

1. **Settings shortcut:** keep `Ctrl+,` as a documented deviation or migrate to the current
   KStandardShortcut `Ctrl+Shift+Comma`.
2. **Shortcut editor scope:** cover every command with a default shortcut first, or all commands
   immediately. Recommendation: every existing default first; do not invent shortcuts for actions
   that have none.
3. **Access-key strategy:** explicit localized attributes for menubar/high-frequency menus first,
   or a runtime allocator. Recommendation: explicit first; allocator only if it passes the
   localization tests.

## Out of scope

- Plasma global shortcuts and `KGlobalAccel`.
- A full command-palette redesign.
- Screen-reader support for the removed PDF reader and note editor.
- R44 row shading and R45 Config Editor placement.

*For the full documentation index, see [index.md](index.md).*
