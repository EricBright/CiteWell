# R43: keyboard and accessibility pass

**Status:** Phase 1 implemented 2026-12-02; Phase 2 keyboard/focus work implemented 2026-12-03.
Phase 3 access keys and the full Orca pass remain. Merged into `citewell` 2026-12-03 (merge `c42e4e72b`).

## Why this exists

R42 made the menus stable and gave every item-context command a stable identity. The remaining HIG
cluster is keyboard and accessibility: the audit still measures 6 of 26 menus and 8 of 199 menu
items with an access key, and the runtime focus/Orca pass has never been done. That number is a
prompt to investigate, not a target.

Accessibility is behaviour first. Shortcuts are accelerators, not the only way to reach a feature.
KDE's HIG says primary workflows must stay visible, and shortcuts or context menus must never be
the sole access to functionality.

## Platform policy

Linux is the only target today, so **KDE Plasma conventions are the default**, not a compromise
between several desktops. The embedded Browse tab is the one deliberate exception: when focus is
inside web content, Firefox/browser conventions win. When focus is in CiteWell's own chrome
(library, item pane, settings, dialogs), the KDE profile wins.

A future macOS or Windows build gets its own platform profile and its own access-key rules. There
is no universal cross-platform shortcut map. The existing `accel` modifier already handles the
main Ctrl/Cmd split; the rest is a profile, not a fork.

Flatpak is a delivery format, not a separate desktop. A future Flatpak on Flathub can run under
GNOME or another desktop; KDE remains the supported default, with a desktop-aware profile only if
broad Flatpak distribution requires it. R43 does not implement Flatpak portals, sandbox
permissions, local-API transport or update handling; those are packaging concerns and must not be
baked into the keyboard/accessibility model.

Precedence, highest first:

1. Plasma global shortcuts. They are external to CiteWell and always win.
2. Browser content while the Browse tab has focus. Firefox handles the key; app shortcuts do not
   fire.
3. CiteWell app chrome. KDE-profile shortcuts and documented app deviations apply.
4. Menu-popup and dialog-local access keys. They are local to that surface.

“No `Meta`” means **CiteWell defines no `Meta` shortcut**. It does not mean that Plasma's own
`Meta` shortcuts are blocked; CiteWell never sees or overrides them.

This ranking must be a runtime routing table, not just policy:

| Context | Owner | App-chrome shortcuts | Local access keys |
|---|---|---|---|
| `browse-content` | Firefox inside the Browse tab | disabled | not applicable |
| `app-chrome` | CiteWell library, item pane, settings | KDE profile | menus only |
| `menu-popup` | the open menu | disabled | menu navigation and access keys |
| `dialog` | modal dialog | only keys explicitly scoped to that dialog | dialog-local access keys |
| no active window | Plasma/window manager | none | none |

Every shortcut row carries a `scope` and is enabled only in the matching context. Browser content
never loses a key to app chrome: `Ctrl+N`, `Ctrl+Shift+N`, `F3` and the rest belong to Firefox
while focus is inside the Browse tab. In app chrome, the KDE profile takes over. A user who wants
New Item while in the Browse tab switches to the library or uses its visible controls.

## The three contracts

These are separate and must not be collapsed into one "shortcut" task.

### 1. Shortcut contract

- Standard actions use a versioned KDE profile derived from `KStandardShortcut`, or record a
  deliberate deviation. CiteWell cannot call `KStandardShortcut` or `KGlobalAccel`; it must mirror
  the values in its own registry and test the real XUL key elements. The profile names its KDE
  source and date; a later KDE change is a deliberate update, not silent drift.
- App-specific shortcuts are **user-assignable**. The existing Preferences → Advanced → Keyboard
  Shortcuts section is the seed, not a complete solution. App chrome keys and browser-content keys
  are separate scopes.
- Do not use `Meta` for app-specific shortcuts; it belongs to Plasma's global shortcuts.
- `Ctrl+Alt` is not an absolute prohibition, but it is commonly global and must be checked against
  Firefox and Plasma. Avoid it unless a conflict check justifies it.
- Use modifier + alphanumeric for app shortcuts. Do not use a bare function key for a custom
  action.
- Every command with a default shortcut must be remappable. A command without a default shortcut
  does not need one invented for it.
- The current editor only supports `Ctrl+Shift` + one character. The target editor must support a
  full key sequence (`Ctrl`, `Shift`, `Alt`, a key, and function keys) before it can claim to remap
  the standard set.

### Migration

Changing platform conventions is a behaviour change, not a silent cleanup.

- New Item moves to `Ctrl+N`; New Collection takes the KDE Create Folder convention
  `Ctrl+Shift+N`. The old New Item binding cannot remain as an alias because it becomes the New
  Collection binding.
- Settings moves to `Ctrl+Shift+Comma`; `Ctrl+,` is not kept as a hidden second default unless the
  release explicitly documents it as a temporary alias.
- Find Next keeps `F3` and drops `Ctrl+G`, which conflicts with KDE Go to Line.
- Actions that have no free KDE-safe binding (for example Save to Zotero or Advanced Search) get
  no default and remain assignable in the editor.
- A release note and an in-app shortcut summary must name the changed bindings. A one-release
  compatibility alias is allowed only where it does not collide.

### Collision taxonomy

“Collision” means different things in different scopes. A migration check must test all of them:

1. **Plasma global:** a `Meta` binding or a registered global shortcut. CiteWell never overrides it.
2. **Browser content:** a Firefox key while the Browse tab has focus. CiteWell disables app-chrome
   shortcuts there rather than fighting the browser.
3. **App chrome:** two app shortcuts with the same key/modifiers, or an app binding that repurposes
   a KDE standard without a recorded deviation.
4. **Menu/dialog access key:** two access keys in the same scope, or an access key that is not in
   the localized label.
5. **Locale:** an access key that is valid in English but duplicates or disappears in another
   shipped locale.
6. **Migration:** an old binding that maps to the new binding of a different action. That old binding
   is removed, not aliased.

An alias is allowed only when it passes all six checks.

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
- Apply the final key map: New Item `Ctrl+N`, New Collection `Ctrl+Shift+N`, Settings
  `Ctrl+Shift+Comma`, Find Next `F3`, and no `Ctrl+G` for Find Next. Remove defaults that cannot
  avoid a KDE/Firefox collision; leave those actions assignable in the editor.
- Expand the existing Preferences keyboard section from `Ctrl+Shift` + one character to a full key
  sequence, covering every command that already has a default shortcut.
- Do not require every command to have a shortcut. Do not build a second global shortcut system;
  app bindings stay in-app.

## Phase 2 — focus and keyboard access

- Verify `F10`/`Alt` menubar access, `Menu` and `Shift+F10` context-menu access, `Esc` dismissal and
  focus return in the real app.
- Make focus visibly distinct from selection, including inactive-window selection.
- Fix tab order, focus traps, hidden focus and focus that is lost when a menu, dialog or tab
  closes.
- Ensure the default button, cancel path, checkboxes, radios and toggles work from the keyboard.
- Preserve the existing focus-ring mixins and test them in light, dark and high-contrast schemes.

## Phase 2 audit (2026-12-02)

The keyboard-context path is already implemented in the virtualized table: `ContextMenu` or
`Shift+F10` calls the item context-menu handler. A new test selects a row, sends the key, and
asserts that the handler is called. No product change was needed.

Already covered by existing tests:

- tab and Shift+Tab order across the main pane (`#focus`);
- a computed `box-shadow` focus ring after keyboard focus reaches the Advanced Search button;
- item-menu rendering and context-menu construction;
- Settings from `Ctrl+Shift+Comma` (app capture route).

Resolved by the 2026-12-03 implementation: real-key `F10`/`Alt` menubar access, a selected-row
focus marker verified in light and dark, dialog focus return, and the empty-library tab trap. Still
open: high-contrast screenshot verification, the Settings menubar access key, the runtime
browser-content/app-chrome context matrix, and the complete Orca name/role/state pass.

## Phase 2 implementation (2026-12-03)

The Phase 2 probe found a real structural defect: the menubar was an `<html:div type="menubar">`,
not a XUL toolbar. F10 and Alt showed the mnemonic underlines, but the native toolbar/menubar
keyboard owner was absent, so arrows did nothing. The menubar is now a real
`<toolbar type="menubar" mode="text">`; the Settings command is a menubar `<menu>` with no
popup, between Tools and Help.

Real-key evidence on **native Wayland** (staging app; `ydotool` injected kernel key events and
AT-SPI read focus). Native Wayland is the only target; X11/XWayland is not tested or supported:

- F10 focuses File; Down opens the File menu; arrow keys move through the menu and submenu; Escape
  returns focus to Quick Search.
- Alt+F opens File; Escape returns to Quick Search.
- Shift+F10 opens the collection context menu; Escape returns to the selected tree item.
- Ctrl+Shift+Comma opens Settings; Ctrl+W returns focus to Quick Search.
- Ctrl+Shift+N opens New Collection on the name field; Tab cycles Create in → Cancel → Create
  Collection; Escape cancels and returns focus.
- In the empty library, Tab from Advanced Search reaches the items-pane message and its “Browse
  the web” link; Enter opens the Browse tab. The selected-row focus marker renders on Wayland.

The implementation is XUL/Gecko and CSS only. No X11-specific code was added, and X11/XWayland
is not a supported or tested target.

Settings is a command menu with no popup. Native F10/arrow navigation includes it, mouse click
runs the command without a dropdown, and a `<key>` bound from the localized `menu-settings`
access key opens it. Enter on the focused Settings item is a no-op because the native menubar has
no command for an empty menu; use the access key or `Ctrl+Shift+Comma`.

Focus is now distinct from selection: a selected virtualized-table row gets a dotted
`SelectedItemText` outline only while its table has focus. Light and dark themes were checked; the
inactive selection keeps the existing dimmed background, and the marker uses the system text color
so a high-contrast scheme can supply its own contrast.

The empty-library tab trap is fixed. When an items-pane message is shown (welcome text, loading or
error), Tab from Advanced Search now focuses the message block instead of staying on the button.
The message is a normal focus stop, and “Browse the web” is a focusable link activated by Enter or
Space.

New Collection opens with focus in the name field; Tab cycles Name → Create in → Cancel → Create
Collection; Escape cancels and returns focus to Quick Search, and Enter creates the collection and
returns focus. Closing Settings returns focus to Quick Search.

The first Orca pass (Orca 51.1, AT-SPI 2.62.1, Plasma Wayland, dark theme) also drove three fixes:
page tabs expose `role=tab`, `aria-selected` and an accessible name; the Settings iframe has a
title; and the Item Pane Header menulist is labelled by its visible label. The Settings navigation
list box still has no accessible name.

A private D-Bus/AT-SPI session for a clean Orca log is not currently workable: Gecko and Orca still
try to activate `org.a11y.Bus` on the private session bus, and that service activation is denied;
the host bus works but mixes host applications into the speech log. The owner does not use Orca and
treats it as nice-to-have, so Phase 4 is **deferred** rather than spending a VM/session setup budget
on it. The focus ring is now asserted to use the selected row's text color, which is the system
contrasting color in light, dark and high-contrast schemes; a forced high-contrast screenshot is
still open.

Regression coverage: `zoteroPaneTest` 117/117, `tabsTest` 1/1, `settingsTabTest` 8/8, and the full
suite **2780/2780** with `CI=1 ./test/runtests.sh -r 2` (exit 0). The new guards cover the native
menubar structure and visible Settings command, the selected-row focus marker, the empty-items-pane
tab trap, dialog focus return, and tab role/name/selected state.

## Phase 5 context matrix (2026-12-03)

`ZoteroPane.getKeyboardContext()` classifies the current key owner as `browse-content`,
`menu-popup` or `app-chrome`. App-chrome shortcut capture now returns immediately outside
`app-chrome`, so a scoped shortcut cannot consume a key that belongs to browser content or an open
menu. The runtime test opens a Browse tab, focuses its `<browser>`, dispatches the Settings
shortcut, and asserts it does not fire; it then opens the Help popup and repeats the assertion.
Dialogs are separate windows and keep their own local keys; Plasma's `Meta` shortcuts remain
external because CiteWell defines no `Meta` binding.

This covers the browser-content/menu-popup/app-chrome matrix. The no-active-window and external
Plasma-global cases are properties of the window manager, not app code.

## Phase 3 audit (2026-12-03)

The top-level menubar is the first access-key scope. Its six items have unique keys in every
shipped locale, and Settings now has a localized access key wired through a `<key>` element.
The audit also found that the inherited Firefox menubar keys are not uniformly label-derived in
translation: Spanish uses F for “Archivo” and H for “Ayuda”, French uses n for “Édition” and V for
“Affichage”, and the CJK locales keep Latin F/E/V/T/H and n for “Settings” against CJK labels.

Those are upstream Firefox conventions, not CiteWell strings. Rewriting them would diverge from
Firefox muscle memory and force eight locale changes for no proven gain. **Decision:** inherited
upstream menubar access keys are accepted deliberate deviations and are validated for uniqueness
and scope, not for literal label membership. The strict label-membership rule applies to new
app-owned access keys, including the Settings command menu. High-frequency menu items remain
optional; access-key coverage is not a target.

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

1. **Static:** KDE profile coverage; duplicate app-chrome bindings; app-defined `Meta`; access-key
   uniqueness per scope; access-key letter present in every shipped locale; missing accessible
   name; migration collision catalogue; alias allowed only after all six collision classes pass.
2. **Runtime context matrix:** `browse-content`, `app-chrome`, `menu-popup`, `dialog` and no
   active window. For each, assert which owner handles the key and that the other owners do not.
   Specifically assert that app-chrome keys do not fire in `browse-content`, and that Plasma’s
   external `Meta` shortcuts are not consumed by CiteWell.
3. **Runtime focus:** `F10`, `Shift+F10`, `Esc` focus return, tab order, focus ring presence,
   dialog focus restore, and a keyboard-only workflow test.
4. **Manual:** the Orca checklist and the recorded keyboard-only walkthrough.
5. **Falsifiability:** break one binding, one context rule and one access key deliberately and
   confirm the tests go red.

## Acceptance

- Every standard action has a KDE default or a recorded deviation.
- Every command with a default shortcut is remappable; no hidden fixed app shortcut remains.
- No app-specific `Meta` binding; documented Firefox/Plasma conflict check.
- Keyboard-only pass covers the main workflows with no keyboard trap.
- Focus is visibly distinct; dialogs and menus restore focus.
- Orca names, roles and states pass on the main surfaces; no duplicate labels in a window.
- Access keys are localized, unique per scope and used only where useful.
- Static, runtime and manual evidence are recorded.

## Final decisions

KDE-first is the approved direction. These are the plan's defaults:

1. **Settings:** migrate to `Ctrl+Shift+Comma`; do not keep `Ctrl+,` as a hidden default.
2. **New Item / New Collection:** `Ctrl+N` and `Ctrl+Shift+N`; clean break because the old New Item
   key becomes the New Collection key.
3. **Shortcut editor scope:** every command with a default first; full key sequences supported; do
   not invent defaults for commands that have none.
4. **Access-key strategy:** explicit localized attributes for the initial high-value menus;
   allocator only after the all-locale tests exist.
5. **Migration:** clean break for colliding keys; aliases only for non-conflicting conveniences.
   Release note and in-app shortcut summary are required.
6. **Browser content:** Firefox conventions inside the Browse tab; CiteWell app shortcuts never
   fire there.
7. **Access keys:** not user-assignable; localized and unique per scope; no coverage target.

## Phase 1 implementation (2026-12-02)

Implemented on `test/r43-keyboard-accessibility`:

- `Zotero.Keys` now parses and matches full sequences (`Ctrl+N`, `Ctrl+Shift+N`,
  `Ctrl+Shift+Comma`, `F3`, punctuation and function keys) instead of assuming `Ctrl+Shift` plus
  one letter. Legacy single-letter preferences are still read.
- `resource/keyboard/kde-shortcuts.json` records the KDE Frameworks 6 profile, source and retrieval
  date. A test loads it; it is the reviewable version pin, not a second runtime key table.
- New Item is `Ctrl+N`; New Collection is `Ctrl+Shift+N` and is handled in app chrome only. Existing
  `newItem` preference values of `N` map to `Ctrl+N`, avoiding the old collision.
- Settings uses `Ctrl+Shift+Comma` through the app-level keyboard capture, keyed by physical
  `Comma`, because the shifted character is layout-dependent. A synthetic-key test verifies the
  route without opening the Settings window.
- Find Next is `F3` only; `Ctrl+G` is removed. Advanced Search no longer has a default shortcut
  because `Ctrl+Shift+F` is KDE Full Screen.
- The Preferences editor now accepts full sequences, exposes New Collection, Toggle Read, Save to
  Zotero and Show Tabs Menu, and normalizes input on blur. Changes still take effect after restart.
- Tests cover sequence normalization, the KDE profile, the key map, every editor field, the
  Settings capture route, the XUL `accel` modifier and Shift+F10 context-menu routing. Full suite:
  **2774/2774** (`CI=1 -r 2`).

Still open for Phase 2/4:

- the real-key `F10`/`Menu`/`Shift+F10` and focus-order pass;
- visible focus in light, dark and high-contrast themes;
- dialog focus return and keyboard traps;
- Orca speech for names, roles and states;
- the runtime context matrix for browser content and app chrome.

## Out of scope

- Plasma global shortcuts and `KGlobalAccel`.
- A full command-palette redesign.
- Screen-reader support for the removed PDF reader and note editor.
- R44 row shading and R45 Config Editor placement.

*For the full documentation index, see [index.md](index.md).*
