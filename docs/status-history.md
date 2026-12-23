# Status history

Dated handoffs through 2026-12-23, kept for context. The current state is in [status.md](status.md).

## Handoff 2026-12-23 (release 2026.12.23.000)

**Release.** [`v2026.12.23.000`](https://github.com/EricBright/CiteWell/releases/tag/v2026.12.23.000) is live from `f32e9e23e` (published 2026-12-23T23:32:25Z). Full
gate on the release tree `20261223T232119Z-full` passed lint **783**, typecheck, contract, build
and **2837/2837** tests. The tag points at the release commit; the release is latest and not a
prerelease. The three uploaded assets match the local digests: AppImage **102 files**,
**119,028,216** bytes, SHA-256
`ea6f9b08936d50e75b02bf40d91e748a45366d2fa1cee29747cecf89d8fb805c`; zsync SHA-1
`8e711099c8bbf7426a0a37cf283c82b5e11da665`; embedded version
`2026.12.23.000.SOURCE.f32e9e23e`. The zsync `File-Hash` matches the AppImage digest, and
`releases/latest/download/CiteWell-x86_64.AppImage.zsync` resolves. Post-release `version` is
`2026.12.23.SOURCE`.

**Contents.** Agent writes are undoable in one step (D80); the typed Original Date contract is
backported with schema v48 and a one-time migration (D81/R48); local-resource reads avoid the
Firefox 153 slow synchronous XHR path; and bundled translators match the 10.0.11 pin
(`90d3b66f`). The D59 compatibility claim is `11.0.0` for the 11.0 date/schema encoding. The
release notes carry the upgrade warning: a forced backup precedes the schema conversion, and
rolling back after conversion requires restoring that backup.

**Post-release.** The tagged release commit is the source; the post-release commit resets
`version` and records this handoff. No code changes follow the release-tree full gate.

**Resume.** The release is complete and no release work is queued. Start with R6 (behaviour spec
and tests), then R45 (Config Editor/Memory Info decision), then the screenshots/README polish;
[status.md](status.md) is the current state.

## Handoff 2026-12-23 (typed Original Date compatibility)

**Decision.** D81/R48 accepts the narrow backport of 11.0's typed Original Date contract onto the
10.0 engine. The global schema pin is `d090a8b` (v48); the normalized v44 (`70c3aa9`) to v48 diff,
excluding `version` and locales, adds only `meta.fields.originalDate = {"type":"date"}`. The
migration is automatic inside the existing global-schema transaction/forced backup, with no
migration UI and backup-restore rollback only.

**Implementation (`752c99b6f`).** `ItemFields.isDate()` resolves base-mapped type fields such as
`priorityDate`. The schema upgrade converts raw date-field values to multipart dates through
`_getDateFieldIDs`/`_updateItemDataValues`, after `Zotero.Date.init()` and inside the existing
transaction; it is idempotent and adds no DDL. Search follows upstream `04796dff2`: field/datefield
aliases come from the current schema, datefield text operators stay valid for saved searches, and
`search.js` uses upstream's explicit date-operator list; `dateAdded`/`dateModified`/`lastRead`
behavior is unchanged. Item-pane tooltips and date rows classify through `isDate`, with a local
exception that keeps Original Date from parsing today/yesterday/tomorrow. In-process Zotero APIs,
`/api/schema`/`Zotero-Schema-Version`, local-API item JSON and the database format are the
compatibility surface; connector, translator, LibreOffice and agent wire formats are unchanged,
and no adapter or new JS module was added. The D59 compatibility claim is `11.0.0` for the 11.0
date/schema encoding.

**Test stabilization.** The pre-existing read-only label-focus test flaked again (the window
reported active before document focus was granted). It now calls `win.focus()`, waits for the
active window and `document.hasFocus()`, then polls for the focused field; the focus assertion
remains. No product behavior changed.

**Gates.** Full gate `20261223T224549Z-full`: lint floor **783**, typecheck, contract, build and
**2837/2837** tests. Focused data suites **407/407**, `itemPaneTest` **76/76**, and
translator/connector/fixture suites **136/136**. `test/known-failures.txt` is empty. No release;
version remains `2026.12.17.SOURCE`. The compatibility-claim update (`2f6b81a5e`,
`zoteroCompatVersion = 11.0.0`) passed full gate `20261223T230820Z-full` with the same counts.

## Handoff 2026-12-23 (main-line triage, local-URL fix and translator refresh)

**Upstream triage.** `upstream/main` moved from `f765caea8` to `9007b363d` (12 commits) and is now
12.0 development; `upstream/11.0` is the stable branch at `05bb14227`, while `upstream/10.0` stays
at 10.0.11 (`9861934b5`). There were no security fixes. Reviewed all twelve and recorded them in
[upstream-ports.md](upstream-ports.md).

**Local-URL read fix.** Ported `ae95feae0` in `47e266eb5`, with three upstream regression tests in
`fileTest.js`. The reader-specific trigger is gone, but CiteWell's Linux runtime is Firefox
153.9.0esr and still calls `getContentsFromURL()` for preference panes, citation data, locale XML,
CSL XSL, Locate files and scaffold templates. Focused `fileTest`: **53/53**.

**Translators.** Bumped the bundled translators from `9d04f4b` to `90d3b66f`, matching
`upstream/10.0`'s 10.0.11 pin, and updated `resource/schema/repotime.txt` (`6ff0e143d`). Main's
later `3c096d46` (beck-online) is one commit beyond the stable pin and stays not taken for now.

**Test stabilization.** The initial full gate on the adoption tree failed only the existing
`itemPaneTest` label-focus test. The same test failed on baseline `211b21550`; one frame after
`activateZoteroPane` makes it pass. Added that wait in `77e1357ad`; no product behavior or assertion
changed.

**Mirror and branch notes.** Local `main` was fast-forwarded from `f765caea8` to `9007b363d` and
`origin/main` was updated to match. Upstream promoted `main` to 12.0 development on 2026-12-21;
`11.0` is the stable branch. CiteWell remains on `upstream/10.0` (D1). The current branch docs
record the new topology; dated older handoffs are left as written.

**Gates.** The first full gate failed only the focus test above. Full gate `20261223T205216Z-full`
then passed **2828/2828** tests (lint 783, typecheck, contract, build), and `gate.py verify` matched
the tree. Focused `fileTest` **53/53** and the repaired focus test passed before the full run.

## Handoff 2026-12-17 (agent-write undo)

**Agent undo.** Committed `dd683a727`, D80. Agent writes for item creation/updates, collection
creation and membership, Markdown notes, and file/URL attachments now enter the undo stack as one
step labelled **Agent changes**; job variants reuse the same handlers. New rows move to trash on
undo and redo restores them. The opt-in creation seam is `DataObject.save({ undoAction })`, limited
to item/collection objects in libraries with a trash. `translate.save` is excluded because its
translator writes span transactions; undo is row-level and does not restore files. Request/job
records stay immutable, so a repeated `requestId` after undo returns the cached result. Reviewed
`adomasven/zotero` `mcp-clean` for agent-interface ideas but took only the undo pattern, not its
embedded server, permissions, or reader/note tools. Focused suites **88/88**; full gate
`20261217T195109Z-full` passes lint 783, typecheck, contract, build and **2825/2825** tests. The
final README-only edit (`7975de033`) passed fast gate `20261217T202355Z-fast`.

**README.** Committed `7975de033`: the current Zotero engine/data-model relationship and attribution
stay; "fork" wording and the duplicated bug-reporting note are gone; the limits section compares
CiteWell with a research workspace. Branch genealogy stays in technical docs.

## Handoff 2026-12-17 (10.0.11 port, release and upstream ledger)

**Upstream port.** `upstream/10.0` moved to 10.0.11 (`9861934b5`). Ported the applicable security
fixes in `45c1155bc`: stored-file path confinement (`b5986b714`), `OS.Path.join` fallback
normalization (`1b27312a7`), XPI document-load blocking (`8e78f9050`), BrowserRequest hostname
matching (`5f149f3d8` and its test follow-up `7218448ae`), connector attachment URL enforcement
(`c612cb2c6`), and HTTP-only feed loading (`0d292cb50`). The upstream MIME handler test is merged
into `mimeTest.js` rather than adding a new JavaScript module (D4/D12). Focused suites **429/429**.

**Skipped.** The PDF export filename filter has no write path behind the stub PDFWorker; external
page validation and AppleScript changes are dead in the system-handler path; the note editor and
reader commits target removed surfaces; and the translator/submodule/version updates are
separate maintenance.

**Tracking.** New [upstream-ports.md](upstream-ports.md) records every reviewed commit after the
`864b2d47e` fork base as ported, covered, not taken or skipped. It also surfaces older still-applicable
but untaken candidates (Unfiled Items drops, Mendeley relink/import wizard, Advanced Search in
Feeds, tag-swatch spacing, bookmarklet CORS headers and bundled translators) so they do not need
to be rediscovered.

**Release.** `v2026.12.17.000` is live from `86126ced5`. Full gate `20261217T182330Z-full` passes
lint 783, typecheck, contract, build and **2815/2815** tests. AppImage: 101 files, 118,995,448
bytes; SHA-256 `1ae706cd6b6c98fe1e907e267c824dad5572318e085d875baf7aa55ab284e310`; zsync SHA-1
`14d1dd3f4369abb951d05b7dfb5df4c30652b0a4`. Embedded version:
`2026.12.17.000.SOURCE.86126ced5`. Post-release version is `2026.12.17.SOURCE`.

**Mirror.** Local `main` was fast-forwarded from `c4077a9e3` to `upstream/main` `f765caea8`;
`origin/main` carries the same mirror. Upstream remains fetch-only (D1, D2, D28).

## Handoff 2026-12-14 (security release and upstream fixes)

**Upstream triage.** `upstream/10.0` had not moved since 2026-12-05; the 21 new commits were on
`upstream/main` (11.0 development). Ported four small fixes from that line: the data-directory
startup picker waits for the main window to load and parents its warnings (`0702845f0`), an
IOUtils `NotAllowedError` opens the access-denied dialog (`8404ffd67`), an exact child attachment
or annotation key matches in Title/Creator/Year quick search (`7371c34ca`), and the tabs menu
filters case- and accent-insensitively (`f56e46912`). The tabs menu also no longer assumes every
non-library tab has an item; Browse/Settings tabs use their own icons. Skipped: reader/EPUB,
Transifex and locale updates, Windows installer and CI commits, the sync-shaped local-API settings
feature, and the window-state tolerance already covered by `_getHook`.

**ESR.** Linux moved from Firefox 153.7.0esr to **153.9.0esr**, two same-branch point releases;
`fetch_xulrunner` downloaded and patched the runtime. D15 and the current docs record the new pin.

**Release.** `v2026.12.14.000` is live from `96a5dccad`. Full gate `20261214T153637Z-full` passes
lint 783, typecheck, contract, build and **2810/2810** tests. AppImage: 101 files, 115,558,904
bytes; SHA-256 `8a0d54f42a2f8143386d79b0c33de51ea0c6ce96b36eacead139aba70faeef41`; zsync SHA-1
`45463d8328674aa6b89c4b4ccdc4194b6aaa9d81`. Post-release version is `2026.12.14.SOURCE`.

**Tripwire.** The ESR tripwire's only scheduled run (2026-11-30) failed before comparing: it
read downloaded xulrunner tarballs, which CI does not have. It now reads `GECKO_VERSION_LINUX` from
`app/config.sh` and strips Mozilla's `esr` suffix (`9a49bb9f5`). Manual dispatch run `49331302629`
succeeded with `pinned=153.9.0 latest=153.9.0 newer=no`; no issue was expected. R46 records the
remaining gap (`6d049f41d`).

## Handoff 2026-12-07 (panel surface)

**Panel surface.** The New Record panel reused `--material-menu`, a translucent popup colour. Over
the striped list its surface (`#282828`) sat two RGB levels from an odd row (`#2a2a2a`), so the
panel had no visible edge. The panel now has a role colour, `color-panel` (`#323232` dark,
`#f7f7f7` light), exposed as `--material-panel`, and owns its frame: the toolkit `popup.css` that
would draw a panel border, radius and shadow is not in this window's stylesheet chain, so
`#zotero-new-record-panel` is transparent with no native appearance and the content box paints the
opaque surface, the shared hairline and an 8 px radius. D78 records the token, the frame ownership
and the rejected options. `zoteroPaneTest` gains a computed-style guard that the surface is opaque
and framed.

**Lint floor.** oxlint 1.97.0, installed that morning, reports three dead variables in the vendored
citeproc-js bundle that 1.96 missed. The bundle is third-party and replaced wholesale on update, so
the floor was adopted at 783 with the owner's agreement rather than patching it. Fast tier green;
the panel tests pass 8/8. Release `v2026.12.07.000` was cut from `f27af65a7` and its AppImage was
downloaded back and hashed.

## Handoff 2026-12-06 (type checking, R12 closure, strict gate)

**Type checking.** `tsconfig.typecheck.json` sets `checkJs: false`; nine first-party ESM modules
opt in with `// @ts-check`. The vendored Gecko declarations supply DOM and XPCOM types; no
`zotero-types` dependency was added. The `typecheck` fast gate uses TypeScript 7.0.2. Its first run
found two real defects in `ZoteroProtocolHandler.mjs`: a zero-argument error callback that used
`e`, and an invalid-ZotFile-URL log that used an undeclared `url` instead of `uri.spec`. Both were
fixed; the duplicate `noquit` key was removed. D76 records the checker-versus-compiler boundary.

**Ratchet.** `repo-guard` compares `HEAD` or a commit range with the staged tree. A first-party
`.mjs` that loses `// @ts-check`, including through a rename, fails the contract gate. Deleting a
checked file is a visible change and is allowed. Unit tests are 7/7; a direct removal and a rename
were both shown to fail, and the restored tree passed.

**R12.** The invalid-DOI test tabbed from an unchanged DOI, so no `modify` event was emitted; the
first save then replaced the item-box DOM and left the test holding a stale field; the notifier
also fires before the save commits. The test now changes the DOI, registers the waiter before
tabbing, re-queries after the re-render, waits for the transaction, and moves focus out before
teardown. `itemPaneTest` is 74/74. The batch-edit entry was retired after passing isolated,
`itemPaneTest` and a full run. `test/known-failures.txt` is empty. `protocolHandlerTest` is 4/4:
the invalid-ZotFile-URL path warns instead of throwing, and a report-generation failure writes the
error fallback. Both tests fail with the old code restored. Strict full suite **2799/2799**. No
random-order or per-file isolation audit was run; the strict suite is the standing guard.

**Docs.** `status.md` was reduced from 3,226 words to current state; the 2026-12-05 and 2026-12-01
handoffs moved here; [type-checking.md](type-checking.md) holds the operational detail. The
failure-triage document is historical.

**Commits.** `a8d4c8c52` type-check gate; `2c80c3861` docs split; `71b65cc1d` invalid-DOI
isolation; `10731f7ce` strict known-failures; `56de98d3a` invalid-URL test; `4055bf834` handoff
refresh; `2632eb961` type-check ratchet; `db7d7d0f9` report-error test.

## Handoff 2026-12-05 (security, cleanup and lint release)

**Branch:** `citewell` holds the 2026-12-05 work plus the adopted quality-gate profile. R43 merged
at `c42e4e72b`; the English record vocabulary merged at `156d13932`; release
**`v2026.12.05.001`** was cut from `490050b3d`; post-release version is `2026.12.05.SOURCE`.

**Release 2026.12.05.001 is live.** The stable AppImage has 101 files, 116,312,568 bytes
(110.92 MiB; 110.02 MiB squashfs) and SHA-256
`acc0364664cbd53c891983f2eaa1fe8281c34b0cca019f3f786fa5361f621ecc`; the zsync SHA-1 is
`c41d24f20f3c4516c04891a9d1eb527953e44694` and its SHA-256 is
`3e1f496a10e841e1a3621e8ff5a9f5d2858f46116e1d53083955bc7cec211144`. Full nested suite
**2797/2797**. Other locales keep the old vocabulary.

**First-party lint cleanup (2026-12-05).** The four core files are clean: `zoteroPane.js` (21), `schema.js` (16), `item.js` (16) and `zotero.js` (35). The risk sweep then cleared every first-party `no-unreachable`, `no-cond-assign`, `no-unassigned-vars`, `no-constant-condition`, `no-constant-binary-expression` and `no-dupe-class-members` finding: dead folder-import and drop-command code removed, `db.js` assignment loops parenthesized, duplicate `itemTree` proxies removed, and the singleton dead branches cleaned. The floor dropped from 908 to 780; the remaining 82 risk findings are vendor or submodule code (`citeproc`, `translate`, and the `xpcom/utilities` submodule). Scoped suites: pane 126/126, schema+DB 106/106, item+pane 318/318, Zotero+DB 90/90, folder/data utilities 280/280, trees 148/148, singleton sweep 349/349. The `xpcom/utilities` submodule was deliberately left untouched.

**citeproc-rs removal (2026-12-05).** Ported upstream `e679473db`: removed the hidden, disabled `cite.useCiteprocRs` bridge, its 4.99 MB WASM, the pref, the style/integration branches, the skipped bridge test and the build special case. CSL formatting stays on vendored citeproc-js. This is an AppImage payload reduction, not a citation-engine change. See D75.

**Upstream security sync (2026-12-05).** The `main` mirror was reset to `upstream/main` (`c4077a9e3`) after removing four stray mirror-maintenance commits; `origin/main` was force-updated. On `sync/upstream-2026-12-05`, ported from `upstream/10.0` (`10.0.10`, `0bb71e3d9`): style-repository trust, missing/dependent style replacement guards, the MIME style-install prompt, executable-attachment refusal, the `citeproc-js` escaping/name-node update, and the `zotero://` resource-action guard. The note/reader link guards (`9d62a4552`, `a1f3a1eb1`) were skipped because CiteWell has no in-app note editor or reader; the live `zotero://open` path is covered by the executable guard. Focused suites: **113/113**.

**Localization cleanup (2026-12-05).** The stale `zotero.json` mirror and the dead upstream
`update.rdf` extension manifest were confirmed unshipped and moved to Trash. The build copies only
`*.ftl` from each locale and strips `update.rdf`, so neither was in the AppImage. A new
`xtask validate-localization` check normalizes the three layer spellings and compares definition
counts with `tools/localization-baseline.json`: 71 existing duplicate keys are grandfathered, and
new duplicates, growth, or a stale baseline entry fail. Focused check: 71/71 baseline keys, no new
duplicates across all eight locales; a synthetic duplicate exits 1. The command is now in the
contract gate, and the full test gate runs `CI=1` so live-service tests cannot make a handoff gate
red. See [localization-consolidation.md](localization-consolidation.md).

**R12 test isolation (2026-12-05).** The advanced-search any-field test now uses unique fixtures instead of the common words “one” and “two”; the change-parent tests register their modify waiter before opening the dialog. `searchTest` + `zoteroPaneTest` pass **251/251**. The full gate also uses `CI=1 -r 2`, but that is a safety net, not a substitute for isolation.

**R44 row shading (2026-12-05).** The list already carries the `_item-tree.scss` odd/even stripe. Light and dark captures show a legible band that does not compete with selection, so the HIG item is resolved as **keep**; no CSS change.

**Toolbar IA (2026-12-05).** New Record and Add to Record are now text-labelled toolbar buttons.
New Record keeps the record-type menu and adds standalone note, standalone file and standalone link
creation. Add by Identifier remains its own adjacent button. Add to Record is one menu containing
Add Note, Attach File…, Attach Link to File… and Attach Web Link…; it is disabled unless one
record (or one child with a parent) is selected, and it is enabled for note creation in My
Publications while attachment commands stay disabled. The File menu and its plugin targets are
unchanged. `attachLink.js` follows the new menu-item id. `zoteroPaneTest` **126/126** and
`uiCopyTest` **28/28**.

**R43 Phase 1 is complete.** `Zotero.Keys` handles full sequences and legacy single-letter
preferences; the versioned KDE profile is `resource/keyboard/kde-shortcuts.json`; New Item is
`Ctrl+N`, New Collection is `Ctrl+Shift+N`, Settings is `Ctrl+Shift+Comma`, Find Next is `F3`,
and `Ctrl+G`/the Advanced Search default are gone. Preferences exposes 11 full-sequence fields.

**R43 Phase 2 is implemented** (commit `478c5d479`). The menubar is now a real
`<toolbar type="menubar" mode="text">`, so F10 and Alt reach the native menubar and arrows
navigate; previously it was an `<html:div type="menubar">` and arrows did nothing. The pass was
re-verified on **native Wayland** with real injected key events and AT-SPI: F10/Alt/Alt+F, arrow
movement, Escape focus return, Shift+F10 context menus, Ctrl+Shift+Comma Settings, New Collection
dialog focus and Tab cycle, the empty-library path and its Browse link, and the selected-row focus
marker. Native Wayland is the only verification target; there is no X11/XWayland test or support
path. Selected rows
carry a dotted `SelectedItemText` focus marker while their table has focus, checked in light and
dark. The empty-library Tab trap from Advanced Search is fixed by focusing the items-pane message,
and “Browse the web” is keyboard activatable.

**Tests:** `zoteroPaneTest` 126/126 (four toolbar-menu cases added 2026-12-05); `browseTabTest`
41/41; `tabsTest` 1/1; `settingsTabTest` 8/8.
The full gate on the release commit reached **2797/2797**. The earlier `libraryTreeTest`
virtualized-row click failure was fixed by ensuring the row is visible before reading its element
and re-run 3/3. An intermediate full attempt aborted in `kwin_wayland` with a Wayland explicit-sync
protocol error, an environment failure rather than a product failure. The added guards cover the native menubar
structure, the Settings command layout and access key, the selected-row focus marker, the
empty-items-pane trap, dialog focus return, and tab role/name/selected state. Settings is a
command menu with no popup: arrows include it, click and its localized access key open it; Enter
on the focused item is a no-op, so use the access key or `Ctrl+Shift+Comma`.

**English vocabulary (2026-12-03).** English UI copy now calls a library entry a **record**:
New Record, Add to Record, Record Type, Record Details, Related Records. Citation dialogs say
**reference** instead of record. Internal identifiers, schema, API/MCP verbs and access keys are
unchanged. Other locales keep their existing vocabulary; translation is out of scope. The stale
`zotero.json` mirror was left untouched in that pass and removed on 2026-12-05. See
[vocabulary.md](vocabulary.md) and D74. Acceptance: 356/356 across the keyboard, settings, item
pane, citation dialog, library tree, tabs, browse tab and UI-copy suites.

**Opt-in nested test runner (2026-12-03).** `scripts/test-nested ...` starts a private
`kwin_wayland --virtual` session, runs the existing `test/runtests.sh` with the given file list or
options inside it, and cleans up. Test windows do not appear on the host or take host focus. Each
run gets a unique `citewell-test-<UTC timestamp>-<pid>-<random>/` directory; successful runs remove
it, failed/interrupted runs keep it and print the path plus `test.log`, and `KEEP=1` keeps a
successful run for inspection. Stale dead runs older than two days are pruned; live compositors
are never removed.
The wrapper is opt-in and falls back to the host runner if `kwin_wayland --virtual` is unavailable.
Verified subsets inside it: `tabsTest` 1/1, `zoteroPaneTest` 126/126 and
`preferences_advancedTest` 29/29. The full gate on the release commit reached 2797/2797; the one
library-tree click flake is fixed and passed 3/3 alone. A later full nested attempt aborted in KWin
with a Wayland explicit-sync protocol error, an environment failure rather than a product failure.
A short scripted Orca pass also ran inside it, but the full Orca checklist remains deferred.

**Phase 3 top-level access-key audit is complete.** Top-level keys are unique in all eight shipped
locales; inherited Firefox keys that do not literally appear in translated labels are recorded as
deliberate deviations, while new app-owned keys follow the strict label rule. Settings now has its
localized access key. High-frequency menu item keys remain optional and are not a coverage target.

**Runtime context matrix is implemented.** `getKeyboardContext()` distinguishes
`browse-content`, `menu-popup` and `app-chrome`; app shortcuts return early outside app chrome.
Tests focus a Browse tab’s browser and an open Help menu and assert the Settings shortcut does not
fire. Dialogs remain separate windows; Plasma `Meta` shortcuts stay external.

**Localization consolidation:** cleanup only. The stale JSON and dead manifest are gone and the
duplicate-key check guards the live layers, but a one-shot single source would still break the seven
non-English locales that use properties/DTD, because Fluent falls back to en-US. The proposed path
remains Fluent-only new strings and per-module migration when translation coverage allows. See
[localization-consolidation.md](localization-consolidation.md) and D74.

**Handoff:** release `v2026.12.05.001` is published from `490050b3d`; `latest` and the zsync URL
resolve. The branch is reopened as `2026.12.05.SOURCE`. The gate pin includes the localization check
and the full test command's `CI=1`/retry policy. Do not start a full single-source migration until the locale scope changes or
the plan in [localization-consolidation.md](localization-consolidation.md) is accepted.

**Post-R43:** a forced high-contrast screenshot and optional high-frequency menu keys remain. The
full Orca checklist is **deferred**: the owner does not use Orca, and a clean private AT-SPI/D-Bus
session is not currently workable without a VM or dedicated user session. The focus ring has a
code-level assertion that it uses the selected row’s text color. Start from
[r43-keyboard-accessibility.md](r43-keyboard-accessibility.md); the older audit is historical.

## Historical handoff 2026-12-01 (R40/R41 complete; release 2026.12.01.000)

Compaction anchor. Release **`v2026.12.01.000`** was the latest at that handoff (published 2026-12-01); tag
`v2026.12.01.000` points at release commit `366a5a511`; `version` is back to
`2026.12.01.SOURCE`. `.002` is superseded; it was the last image before the test-tree and
AI-library cleanup. Branch `citewell`, pushed to `origin/citewell`. The earlier corrective releases
still matter for Gear Lever compatibility: the AppImage desktop entry carries
`X-AppImage-Version`, the zsync header carries `SHA-1:` alongside `File-Hash: SHA-256`, and
`xtask appimage` refuses a staged app whose `application.ini` version does not match `version`.
R40 and R41 are complete; the next session should start from this
page and [roadmap.md](../roadmap.md), not from the old data-hardening handoff.

**R40, write retries and conflicts.** The bridge is `/agent/v2` (v1 is gone; the CLI, lo-core,
preferences snippet and active docs moved). `item.get` returns a content etag; `item.update`
requires `ifMatch` and returns **409** on a real conflict. An exact retry with the old etag is a
**200** no-op when the current item already equals the requested payload. `item.create` and
`collection.create` accept a durable `requestId` (schema 132, `agentRequests`) bound to a payload
hash; a repeat returns the stored result, a different payload/method/scope is 409, and the table is
pruned after seven days. After a request is sent, a lost reply is **outcome unknown**: CLI exit 4
and MCP `isError`, never an automatic replay. Read-only calls may retry.

**R41, long operations.** Schema 133 adds `agentJobs`. `translate.save`, `item.addNote`,
`item.attachFile` and `item.attachURL` return `{ jobID, status: "queued" }` when given a
`requestId`; otherwise they stay synchronous. `job.status` polls by `jobID` or `requestId`;
`job.cancel` cancels only queued work; `job.wait` waits up to 25 seconds; a restart marks unfinished
jobs `interrupted`; done/error/cancelled jobs are pruned after seven days. The runner promotes
`queued` to `running` conditionally, so a cancel cannot be overwritten.

**Verification.** `agentTest` **20/20**; CLI **10/10**; `dbTest` + `schemaTest` **106/106**,
including the database-upgrade path. The final full gate with `-k` was **2725/2725**, exit 0. The
only quit output is the two known Firefox platform DB handles and GTK shutdown noise.

**Doc congruence (2026-12-01).** `SKILL.md` and the Agent access pane now match the v2 code:
`item.get` returns an etag and `item.update` requires `ifMatch`; the four long writes become jobs
when given a `requestId`; the MCP surface is 20 tools, including `get_job`, `cancel_job` and
`wait_for_job`. The pane description previously said `/agent/v1`, and the skill table omitted the
job tools. `docs/agent.md`, `docs/cli.md` and `docs/why-citewell.md` were corrected to the same
count and contract. Targeted checks after the change: `preferences_advancedTest` 24/24,
`agentTest` 20/20, CLI 10/10, `validate-agent` 21 verbs.

**Packaging hygiene (2026-12-01).** `xtask appimage` now copies the staged application through a
release-specific filter that skips a top-level `tests/` directory and the unused
`libonnxruntime.so`/`libmozinference.so`, and fails if an excluded path reaches the final AppDir.
It also prints the file/byte inventory. The current release is **101 files and 112.6 MiB**, down
from the `.002` image's 331 files and 122 MiB, with no runtime code change. `xtask` tests are 16/16;
a packaged feature matrix passed, and `agent ping` answered on the final image. `libgkcodecs.so` is
kept because it is required at startup; AV codec and hyphenation removal were not proven safe, so
they stay.

**Support floor and clean VM (2026-12-01).** The final AppImage was tested in clean KVM cloud VMs,
not just on Bazzite: Rocky Linux 9 (**glibc 2.34**) and Ubuntu 22.04 (**glibc 2.35**) both start it
and pass `agent ping`, item creation and DOI import. On glibc older than 2.39 the Rust launcher
prints a non-fatal `GLIBC_2.39` weak-version warning (`pidfd_spawnp`/`pidfd_getpid`); the app starts
normally. The documented floor remains 2.34. `README.md` and `docs/packaging.md` record the tested
matrix, the warning, and a soft baseline of 120 MiB compressed / 110 files.

**CodeQL housekeeping (2026-12-01).** A current-branch scan started at **56** open alerts; the
final scan has **0**. Vendored and test-only paths are excluded in
`.github/codeql/codeql-config.yml`: citeproc-js, Ace, Monaco's TypeScript worker, the unsupported
Windows 7z stub, and `test/**`. First-party fixes covered DOI encoding, AppleScript quoting,
citation-locator ReDoS, feed sanitizing, entity decoding, CSL error escaping, repository timers and
random task IDs. Three findings are dismissed with comments: the Windows stub (`won't fix`) and two
documented false positives (`ExternalLinkHandlerChild` scheme classification and the clamped
repository timer). Affected suites: 373/373 citation/item/integration/feed, 97/97 settings/item
pane, 283/283 item/integration after the entity change.

**Settings IA (2026-12-01).** D71 re-scopes the old Advanced pane to **Maintenance**. Keyboard
Shortcuts and DNS moved to General, Feeds moved to Library & Files, and Database Maintenance, Search
Index and Translator Updates remain. The pane ID is unchanged for deep links. `Keys` moved to the
General script and now initializes from the catalog rather than `Advanced.init`. Settings, tab and
DNS suites pass 37/37. The target and HIG audit are updated; the Config Editor/Memory Info
troubleshooting decision is separate.

**R7 complete (2026-12-01).** D72 locates app-owned strings in
`chrome/locale/<locale>/zotero/citewell.ftl`, loaded beside the upstream Fluent files. Pane labels
may use `l10nId` with `rawLabel` as the English fallback; the first string is the Maintenance pane,
present as a draft in all eight locales. Upstream locale files are untouched. `validate-settings`
requires the fallback, `preferences_advancedTest` resolves the rendered label, and `uiCopyTest`
checks the key in every maintained locale.

**HIG copy and R10 (2026-12-01; dialog titles corrected 2026-12-02).** The file locator now uses
its own title; About, Confirm Action, Merge Items, Quick Copy Site Editor and Publications carry
app-owned titles; the Mendeley importer label uses U+2026; and the two data-directory messages say
CiteWell. These resolve through `Zotero.CiteWell.getString()` and `citewell.ftl`, not a global
override. The desktop entry now has `GenericName`, `Keywords` and `StartupNotify`, a CiteWell
`Comment`, and a valid MIME list. D73 records the documentation boundary: upstream Zotero
references stay, app-self references do not. `uiCopyTest` passes 28/28.

**Data-directory safety (2026-12-01).** Ported upstream `d434694a0`: a data directory inside
the installation directory is refused in the picker and at startup, independently of the
cloud-storage warning preference. `choose(true)` force-quits after a safe replacement, and
`-datadir` unsafe paths alert and quit. New messages live in all eight app-owned `citewell.ftl`
files. `dataDirectoryTest` and `uiCopyTest` pass; migration logic is unchanged.

**R42 complete; release 2026.12.02.000 (2026-12-02).** The item context menu and the sidebar locate menu now share one model: a selection snapshot, memoized capabilities, one declarative command table, and a renderer over stable `data-item-command` rows. Applicability decides omission; availability decides visible-disabled state. Add Note and Add Attachment are back, Open File covers a parent's best child, View in Tab/Window is gone, and the sidebar offers Open File, View Online, PubMed, PubMed Central and Library Lookup before the dynamic engines. The plan and inventory are in [r42-menu-unification.md](r42-menu-unification.md).

The same release fixes a real dialog bug found during verification. The HIG title pass had put `data-l10n-id` and `data-l10n-attrs="title"` on the `<window>` root; Fluent localised the root's text and wiped the dialog children. About, Confirm Action, Merge Items, Quick Copy Site Editor and Publications now set their titles through `Zotero.CiteWell.setWindowTitle()`, and the root Fluent attributes are gone.

Verification: full suite **2768/2768** with `CI=1 -r 2`; `zoteroPaneTest` **110/110**; `itemPaneTest` **74/74**; `uiCopyTest` **28/28**; visual check for the book and child-PDF menus; `xtask` 16/16 and all data/doc gates pass. Release `v2026.12.02.000` is published from `ac1653e02`: AppImage **101 files / 114.93 MiB** squashfs, size `121461240`, SHA-256 `2881c0f5b2576d3007840f5e890302b3bfe023f1096d1cd337f5f4e379b83482`; zsync SHA-1 `5d3321dc2939fd55f96c6b0c42542a4fa12fc0e5`, zsync SHA-256 `4a07e6246abe95b1f4731154a7cfffdaedfe8f1e74e1610595d2f95e4683579c`. `latest` and the zsync URL resolve. Version is back to `2026.12.02.SOURCE`; post-release version commit `b464891e7`. Previous release details live in the GitHub release history.


## Handoff 2026-11-29 (test clusters, modal root cause, roadmap cleanup)

Compaction anchor. Release **`v2026.11.29.000`** is latest, tag on `fc5c881df`, three assets;
installed `~/AppImages/citewell.appimage` is the published file, sha256
`0faac33ce2d08aa7af761cfb2c1c32178913e791b99cba344f1d1ddcd996917c`, 128,063,992 bytes.
`~/AppImages/release-2026.11.29.000/` holds the three assets. The `version` file is back to
`2026.11.29.SOURCE`.

The test suite is close to green: the latest full run is **2697/2698**, the only failure is
`should trigger add events before modify events`, which is in `test/known-failures.txt`, and the
`-k` gate exited 0. The shutdown abort did not appear on that run. `dbTest` alone is 67/67.
Roadmap cleanup moved R8, R11, R15, R21 and R32 to Done; Now holds R6 only.

**What was fixed today.**

- **Retraction cluster (16 tests).** `CollectionTree.toggleVirtualCollection()` no longer assumes
  the focused row still exists, and `retractionsTest` selects the library before
  `updateFromServer()`. All 16 pass in the full run.
- **The shutdown modal.** The detached-citation audit calls `Services.prompt.confirmEx` directly;
  the old `Zotero.Prompt.confirm` stub never suppressed it. `integrationTest` now stubs
  `auditDetachedCitations`. A stray modal keeps a nested event loop alive and can outlive the
  suite.
- **Debug and DNS.** `debugTest` installs its fake server after loading the pane and restores it;
  the collection tree loads a partially loaded collection instead of crashing the pane. The DNS
  settings test is green again. `displayStartupError()` reads `general.error` through
  `Zotero.getString`, since the legacy property no longer exists.
- **Import/export and recognition.** `importExportTest` initialises translators;
  `expandToCollection()` and the item-pane multi-collection test refresh a stale tree; PDF
  recognition by ISBN is skipped under D30 (PDF text extraction is stubbed).
- **SDT retired.** `xpcom/sdt.js` and `sdtTest.js` are gone (the document worker they need was
  removed with D30); the loader ceiling is now **118**.
- **`shift-tab`.** The pane focus test creates an empty second tab instead of opening a PDF in the
  host viewer. It passes, and tests no longer launch Okular (whose inherited stdout kept the test
  pipe open).
- **Recovery teardown.** Corruption recovery closes the old connection before replacing it, so a
  lost reference cannot become a shutdown blocker.

**Remaining infrastructure issue.** The process has occasionally aborted at shutdown on three
`test.sqlite#47–49` connections after the tests finish. They are raw `Sqlite.openConnection`
handles, not reachable from any tracked `Zotero.DBConnection`. The harness now wraps the shared
`Sqlite` binding after Zotero initialises, records every raw connection with its caller stack, and
closes any that are still open at quit (2 s per connection). A tracked full run found five raw
leftovers (three opened by `DBConnection._openConnectionAsync`, plus Firefox's tracking and form
history services) and closed them; the process exited without an abort. The tests themselves pass
first, so a shutdown abort remains a warning, not a test failure.

**Next, in order.**

1. Start the data-layer hardening plan in [data-hardening.md](data-hardening.md). The first
   stoppable slice is the connection-ownership seam, two fault-injection scenarios and the
   invariant checker: 4–7 focused days. It proves ownership and transactional fault behaviour,
   not crash recovery; stop and reassess there.
2. Use the raw-connection caller stack from the next full run to close the five leftovers'
   owner. This is not blocking the suite; the harness already closes them.
3. Screenshots and README polish. Run the full suite on an idle desktop: interacting with a
   window during a run can change focus and cascade into batch-edit and tab focus timeouts that
   are environmental, not product defects.

## Handoff 2026-11-28 (code quality and test triage; same day, after the release handoff below)

Compaction anchor. No new release; latest is still `v2026.11.28.000`. The plumbing charter is
complete and the code is unchanged in behaviour except the fixes below. The work is in
[failure-triage.md](failure-triage.md), which is the document to read before running the suite.

**Code fixes that came out of the triage.**

- `Zotero.Intl.getString()` now substitutes legacy `%S` and raw Fluent `{$argN}` placeholders in
  both the Fluent and legacy paths. This fixed `firstCreator` display and attachment filenames.
- `Zotero.File.exists()` returns `false` for a path the platform cannot parse, instead of throwing.
- `VersionHeader` finds the app suffix via `Zotero.clientName`, so the Firefox UA component is
  restored.
- Collection and item context menus were off by one node; the orphan annotation menu item and a
  missing separator are gone, and the code indexes `menu.children`.

**Test state.**

- Targeted batches are green: 234/234 on the cleaned batch, 331/331 item + pane, 208/208
  itemPane/search/collections, 164/164 merge/collection-view after D30 retirements.
- The full suite runs with `test/runtests.sh -k`. `test/known-failures.txt` lists 27 accepted
  full-run failures; any unlisted failure exits 1. Latest raw full run: **2678/2698**, 20 known,
  with the three leaked `test.sqlite` connections still aborting shutdown after the tests finish;
  the gate reports that as a warning.
- Reader and PDF-annotation suites are retired/skipped under D30. `dbTest` still leaves three
  connections open — the next test-infrastructure fix.
- Remaining order-dependent groups: retraction banner/collection (16), itemPane title, settings,
  import/export, library tree, two integration cases, plus the isolated `shift-tab` failure.

**Next, in order.**

1. Fix `dbTest` teardown so the full suite exits without the SQLite abort.
2. Continue the cross-suite state reset (retraction tree, pane/settings state, library tree); remove
   entries from `test/known-failures.txt` as they become green.
3. Screenshots and README polish remain the surface item after the test signal is trusted.

## Handoff 2026-11-28 (release 2026.11.28.000, R19 closed)

Compaction anchor. Release `v2026.11.28.000` is latest, tag on `58ee72890`; three assets. Installed
`~/AppImages/citewell.appimage` is the published file, sha256
`fc9152ff39ce4b98dfb49ea250a7bc0c5feacfa53ed1d9020cddb6b9c166aace`, 128,051,704 bytes;
`~/AppImages/release-2026.11.28.000/` holds the three assets. The `version` file is back to
`2026.11.28.SOURCE`. Plan and inventory: [r19-sync-removal.md](r19-sync-removal.md).

R19 removed the online-sync and file-sync subsystems. No user-visible change; no database migration.

- **Deleted:** `xpcom/sync/`, `sync.js`, `xpcom/storage.js` and `xpcom/storage/`, `osKeyStore.js`,
  twelve test suites, the toolbar/menu/status/reminder/keyboard code, the `sync.*` preference
  defaults, the platform file-watcher selection and the `ONLINE_SYNC` flag — 15,226 lines.
- **Extracted:** `Zotero.RepositoryUpdates` (the translator/style repository path, out of
  `schema.js`) and `Zotero.LibrarySettings` (four methods over the unchanged `syncedSettings`
  table).
- **Kept:** the `synced`/`version` columns and the unused sync cache tables; the full-text content
  processor (the local API uses it; its pref is now `fulltext.processQueuedContent`); 33
  `sync.conflict.*`/`sync.longTagFixer.*` strings that merge and tag repair still read.
- **Trimmed:** the streamer is transport-only; feeds keep their local restore path only.
- **Policy:** D69 records that a pure move of inherited JavaScript is not new code; the two new
  paths are listed in `tools/policy-exceptions.txt`.

**Verification.** `schemaTest` 25/25; preferences/settings-tab/agent/feed/file-renaming 83/83;
schema plus preferences 49/49; library settings/feeds/tags/copy 109/109;
import/notes/Markdown/bibliography/settings-tab/agent/preferences 70/70. `itemTest` plus
`attachmentsTest` 338/353, and `zoteroPaneTest` 74/87; their remaining failures are in inherited
annotation, bidi, chai-helper, context-menu and linked-file cases, outside the removed code. The
Stage 0 baseline and the eight full-text failures it recorded are in Appendix A of the plan.

**Next.**

1. Screenshots for the README (`.webp` under `docs/images/readme/`), then README polish.
2. The follow-on plumbing charter ([plumbing.md](plumbing.md)) is complete: the agent verb manifest
   (`0942ffc56`), A2 file plumbing (waves 1–6, 37 `OS.File` / 13 `OS.Path`, all in the adapter, the
   shim and the cross-device probe), and A3's gates (`validate-dependencies`: 119 loader entries, 40
   UI SQL calls). Screenshots remain the surface item.
3. Accessibility stays priority-deferred; native review stays opportunistic (D68).

## Handoff 2026-11-27 (release 2026.11.27.006, program closed)

Compaction anchor. Code commit `c6d60b8c`; docs commits follow. Release `v2026.11.27.006` was latest before `.000`,
tag on `c6d60b8c`, three assets. Installed `~/AppImages/citewell.appimage` is the published file,
sha256 `0e70fceb3bf972c512b1ce86fee7487f3e1aedbc1030aa41b9bb0d2f9cf931bb`, 121,993,720 bytes;
`~/AppImages/release-2026.11.27.006/` holds the three assets. The `version` file is back to
`2026.11.27.SOURCE`.

`.006` is the closing release: `.005` removed the retired manifest scaffolding, `.004` fixed the two
`.003` regressions, and `.006` retires the aliases and moves the shared messages.

**What the program shipped.**

- **One settings catalog.** All eight panes are `sections` in `panes.json`; moving a section is a
  `paneId` change, proven by a test. Pane documents are empty roots.
- **Account/Sync removed**, with its dialog, script, test and every code path that opened it; dead
  DTD strings were pruned.
- **Text.** Settings labels, Settings-owned messages and 66 shared `general.*` messages are Fluent
  in eight locales; `Zotero.getString()` resolves Fluent first, parameters included, then the legacy
  bundle. One plural message (`general.dontShowAgainFor`) remains legacy because the Fluent path
  does not carry its plural selector.
- **Aliases retired.** The alias data, resolver and test are gone; old pre-move deep links no longer
  resolve, current ids do. Nothing in the app used them.
- **Generated docs.** `settings.md` is generated from the catalog and checked by
  `validate-settings`.
- **Data-directory logic** is `Zotero_Preferences.DataDirectory`.
- **Retired scaffolding gone:** no manifest, validator or renderer path for `simpleSections`; no
  `requiresOnlineSync` filter.
- **Lesson:** no element id may repeat its section id; pane headings carry `data-pane-heading`.

**Tests.** 85/85 across preferences, agent, import, copy, settings-tab and bibliography.

**Documentation split (after `.006`).** The README is now the human front page (823/1,600 words):
story, features, install, limits, links; no branch/version table and no documentation index. Agent
context moved to [AGENTS.md](../AGENTS.md) (contract, 255/350), [agent-context.md](agent-context.md)
(commands, map, state, 291/600) and [index.md](index.md) (public index, 510/800). `docs-check` parses
the registry from the index, enforces the four budgets, and every back-reference was retargeted;
D5 was amended. Commits `b6d15f3b5`, `6b2294c61`.

**Next session — start here.**

1. Read [README.md](../README.md), then [AGENTS.md](../AGENTS.md), then
   [agent-context.md](agent-context.md), then [index.md](index.md).
2. Screenshots (`.webp`, under `docs/images/readme/`) are deferred until after R19.
3. A release follows R19, not before it.
4. A fresh-session dry run should confirm the README top redirect leads to the agent context without
   being told the path.

**Still open, each for a different reason.**

- **Accessibility pass — priority-deferred.** One user, no present need. Pick it up if a need
  appears or there is nothing more valuable to do.
- **Native review — opportunistic (D68).** Depends on a volunteer, so it is not scheduled; drafts
  ship labelled as drafts.

## Handoff 2026-11-27 (settings catalog program)

Compaction anchor. The last release is `v2026.11.27.002`; nothing has been released since, and the
`version` file is `2026.11.27.SOURCE`. The work below is committed on `citewell`.

**Why.** Moving one setting used to touch markup, a pane script, ids, string keys, tests and docs.
The settings catalog makes placement data: a section names its pane, order, title, labels and
binding, and a renderer mounts it. The plan, decisions and open questions are in
[ui-architecture.md](ui-architecture.md).

**Done.**

- **One list.** `resource/settings/panes.json` holds `sections` only; the manifest, validator and
  renderer paths for `simpleSections` are all removed. The validator checks unique ids, known panes, one binding per item, unique
  preferences, labels, radio options and number label pairs, with unit tests.
- **Renderer capabilities:** content sections, groups, components (registered factories), checkbox,
  radio and number settings, display and text items, actions, named conditions, section initializers,
  search aliases, `before`/`after` transition anchors, and order.
- **All eight settings panes are catalog-owned.** Every pane document is an empty root; General's
  Appearance is a component and its other sections are catalog data.
- **Text.** Settings labels and Settings-owned runtime messages are Fluent in all eight locales.
  `Zotero.getString()` resolves Fluent first, including positional parameters, then the legacy
  bundle, so migrating a message needs no call-site change. Shared `general.*` messages stay in the
  old bundle until a deliberate app-wide pass.
- **Aliases are consumed.** Old element ids are registered by the renderer and resolved by
  `navigateToPane`, so a deep link written before a move still lands.
- **Docs are generated.** `xtask settings-docs` writes the pane/section inventory in
  [settings.md](settings.md); `validate-settings` fails on drift.
- **No pane-named behaviour modules.** The data-directory logic is
  `Zotero_Preferences.DataDirectory`.
- **Account/Sync removed.** The pane, its reset subpane, the libraries-to-sync dialog, their script
  and tests are gone, as are the four code paths that opened them; unreferenced DTD strings were
  pruned from all eight locales.
- **Move proof:** a test changes only `paneId` and asserts the section renders in the other pane.

**Tests.** `preferences_advancedTest` 25/25, `importTest` 24/24, `uiCopyTest` 20/20,
`settingsTabTest` 8/8 in the latest runs. `validate-settings` and `docs-check` pass.

**Next.** The runtime accessibility pass (keyboard-only operation, focus visibility, screen-reader
names and duplicate labels) needs the app open and a person. The app-wide text pass covers the 68
shared `general.*` keys, some with plural forms. Native review of the translations added over this
program is still deferred. Dead `sync.*`/`account.*` properties can be pruned in the same text pass.

## Handoff 2026-11-27 (release 2026.11.27.002)

Compaction anchor. Code commit `791ab17f3`; docs commits follow. Release `v2026.11.27.002` is
latest, tag on `791ab17f3`, three assets. Installed `~/AppImages/citewell.appimage` is the published
file, sha256 `6212c8097ddb9b8eff8453ea788df3f992833342a92fcc776eb49c231bfe6d68`, 121,936,376 bytes;
`~/AppImages/release-2026.11.27.002/` holds the three assets.

**Shipped since 2026.11.27.001.**

- **Support links (D66 amendment).** The remaining 32 `zotero.org/support` links in 18 files now
  open the CiteWell repository, and the sync storage string carries no Zotero URL in any of the
  eight locales.
- **Guard.** `uiCopyTest.js` walks every `.js` and `.xhtml` under `chrome/content` and fails on a
  new support link, with three named exceptions: the OpenURL resolver fetch, API-reference
  comments, and the developer console.
- **Docs.** The audit and D66 record that the first pass fixed Settings only and the second pass
  completed the sweep.

**Tests.** `uiCopyTest` 20/20, including the source-wide scan.

**Next.** The HIG audit's second settings pass: keyboard shortcuts out of Advanced, full-text
indexing, translator updates, and a decision on Feeds; [settings.md](settings.md) still carries the
older target layout and must be reconciled in that change. Also open: native review of the eight
translations, R32's optional follow-ups, and the next release's notes need the same claims pass.

## Handoff 2026-11-27 (release 2026.11.27.001)

Compaction anchor. Code commit `5fcd3281b`; docs commits follow. Release `v2026.11.27.001` is
latest, tag on `5fcd3281b`, three assets. Installed `~/AppImages/citewell.appimage` is the published
file, sha256 `7287b7b604a59df50305c421b9c6de5cbf273443ef96c98ed02f8a995f15834d`, 121,936,376 bytes;
`~/AppImages/release-2026.11.27.001/` holds the three assets.

**Shipped since 2026.11.27.000.**

- **Support links (D66).** The five Settings pane Help links that still pointed at
  `zotero.org/support` now open the CiteWell repository. Discussions and Issues are enabled on the
  repository, so Ask a Question and Report a Problem resolve. `uiCopyTest` guards the pane links and
  the two URL constants.
- **Settings split (D67).** The Browser Connector moved from Advanced to Integrations, the local API
  moved to Agent access beside the agent token, and the "Miscellaneous" group is gone. The
  outdated-connector prompt opens Integrations.
- **HIG audit.** [kde-hig-audit.md](kde-hig-audit.md) records the KDE Human Interface Guidelines
  pass: where the app conforms, where it diverges, which divergences are deliberate, and which
  checks still need a runtime pass. It found the support-links bug and the Advanced leftovers.

**Tests.** `uiCopyTest` 19/19, `settingsTabTest` 8/8, `preferences_advancedTest` and `agentTest`
22/22.

**Next.** The HIG audit's second settings pass: keyboard shortcuts out of Advanced, full-text
indexing, translator updates, and a decision on Feeds. The remaining `zotero.org/support` links were
swept and guarded by a source scan in `uiCopyTest`. Also open: native review of the eight
translations, R32's optional follow-ups, and the next release's notes need the same claims pass.

## Handoff 2026-11-27 (release 2026.11.27.000)

Compaction anchor. Code commit `6f5f19f9a`; docs commits follow. Release `v2026.11.27.000` is latest,
tag on `6f5f19f9a`, three assets. Installed `~/AppImages/citewell.appimage` is the published file,
sha256 `97a0b762c8d974cadbf34b92449c984a5140e760181b5e86e72e1544ce99d4ae`, 128,027,128 bytes;
`~/AppImages/release-2026.11.27.000/` holds the three assets.

**Shipped since 2026.11.26.000.**

- **R6 boundary (D63).** Help sends questions to GitHub Discussions and problems to the issue
  tracker, copying the error log locally; Zotero's forums, support site and error-report service are
  gone. The Mendeley error, data-directory warning and post-upgrade banner no longer link to Zotero.
  The connector, Style Manager catalog and dictionary downloads are the three named exceptions.
- **Connector (D65).** Tools > Install Browser Connector is gone. Settings > Advanced > Browser
  Connector explains the one remaining Zotero dependency; the outdated-connector prompt opens it.
- **Locales (D64).** Only en-US, en-GB, de, fr-FR, es-ES, ja-JP, zh-CN and zh-TW ship. The other
  forty directories are in `locale-archive/`; the build, manifest, runtime and picker all carry the
  eight, and an unsupported requested locale falls back to English.
- **Naming and translations.** App-self and word-processor messages say CiteWell; citation fields
  are not called Zotero fields. The eight locales carry the new copy. Translations are drafts and
  still need native review; Strata was used as a second opinion and was rejected when it produced
  mixed-script output.
- **Merge resume.** Checkpoints extend the session instead of replacing it. The kill-mid-merge tests
  cover the item transaction, a note checkpoint and an attachment checkpoint; the old code lost the
  item map on a resumed child pass.
- **Self-updater.** A restart preserves `--no-integration` and passes `-datadir` only when the
  original launch had one. The end-to-end run from an old build is recorded in D60's amendment.

**Tests.** `uiCopyTest` 16/16, `settingsTabTest` 8/8, `importTest` 24/24, `selfUpdateTest` 4/4,
`versionTest` 3/3. The old unrelated failures in `server_connectorTest`/`translateTest` remain.

**Next.** Native review of the eight translations when someone steps up; R32's optional follow-ups;
the next release's notes need the same claims pass before publishing. The connector is still the
only Zotero product users are asked to install. A KDE HIG audit landed in
[kde-hig-audit.md](kde-hig-audit.md); it found that Settings Help still opens Zotero's support site,
which contradicts D63 and the release note.

## Handoff 2026-11-26 (late: release live, self-updater, settings UI)

Compaction anchor. Last code commit `21757e94a` (docs commits follow). Installed
`~/AppImages/citewell.appimage` is the published release `2026.11.26.000`, sha256
`6f290eee69fd02517f12bb4fda975e4726cb8e51b5109b1ce3ba2542b8fe7bb3`, 125,864,440 bytes.
`~/AppImages/release-2026.11.26.000/` holds a copy of the three release assets. During the session
a preview had been copied over the stable path; it was restored from that folder. Later on
2026-11-26 the stable path was found missing and was restored byte-for-byte from that folder; the
cause was not established, so check the path after any update test. Do not copy a preview over
`~/AppImages/citewell.appimage`.

Previews are separate files and dev versions, never published. Newest:
`~/AppImages/citewell-preview-add9cb8b6.appimage` (`2026.11.26.SOURCE.add9cb8b6`, sha256
`6aa9a12de973aeddc744024a035d1617dfb3a41c16a96894e10be8462fde9c96`). Older previews are stale.

**Release.** `v2026.11.26.000` is live (latest, not prerelease), tag on `2c521c9b6`, three assets,
published bytes identical to the installed file. Gear Lever parses the embedded update information,
resolves the repository and reports "No updates available".

**Shipped since the versioning handoff.**

- **D60 self-updater.** `tools/updater` (`citewell-update`, Rust + sha2): `verify` compares every
  published digest and checks ELF 64-bit, AppImage type 2 and x86-64; `install` waits for the app
  pid, re-hashes immediately before the atomic rename, refuses symlinks, sets 0755 and starts the
  new file with `-profile`, `-datadir`, `-no-remote` and the AppImage environment removed. Cite >
  Check for Updates resolves `releases/latest`, downloads beside `$APPIMAGE`, verifies, then quits
  into the sidecar. A dev build (no publish counter) refuses to update; a read-only directory fails
  before the 125 MB download. The restart's arguments are a fixed allowlist: `-profile`,
  `-no-remote`, `-datadir` only when the launch had one, and `--no-integration` when the
  launcher recorded that opt-out (D60 amendment).

  *Validated 2026-11-26.* A build labelled `2026.11.25.999.SOURCE.6f88c6c9c` updated to the
  published release: the dialog named both versions and 120 MB, the download reached 125,864,440
  bytes, the published digests verified, the file was swapped to `6f290eee…`, the restarted process
  ran `2026.11.26.000.SOURCE.2c521c9b6` against the same profile and library, and `/connector/ping`
  answered 200 with no temporary file left. The run also showed the restarted instance ignoring
  `--no-integration`; the launcher now records that opt-out and the restart passes it on. A third
  run, launched with neither `-datadir` nor `--no-integration`, restarted with only `-profile` and
  `-no-remote`, kept the profile's data directory and created no integration files. A Strata pass
  caught that last case: the first version of the allowlist repeated `-datadir` unconditionally.

- **Merge resume.** `importTest.js` kills a real merge during the item, note and attachment passes
  and resumes it. The kill found that every child checkpoint replaced the session file, dropping
  the item map and the note collection link, so a resumed note pass imported nothing; checkpoints
  are cumulative now. 24/24.

- **R6 boundary (D63).** Help sends problems to GitHub Issues and questions to GitHub Discussions;
  the Zotero troubleshooting and forum items, the Mendeley help link, the data-directory KB button
  and the post-upgrade blog banner are gone. The Style Manager catalog and dictionary downloads
  remain owner-approved exceptions. The browser connector moved from Tools to Settings > Advanced
  with the exception stated there (D65). The maintained locale set is eight; the build and the
  picker ship only those (D64). The unreachable error-report and upgrade wizards, the banner's
  pref and styles, and the Help switch's Zotero cases are removed. `uiCopyTest` 16/16.

- **Settings UX.** Settings is a one-click menubar command between Tools and Help (ui rule 7), not
  an Edit item. DNS is a section of Advanced, not a pane (D50 amendment); the manifest `retired`
  list is now read, so a saved `lastSelectedPrefPane` or a deep link to the old DNS id lands on
  Advanced. The sidebar sizes to its longest label (200-280px). Installing a style from the style
  page refreshes an open Style Manager (Zotero refreshed only `zotero:pref` windows). The pane
  select handler settles before reading the value and logs exceptions.
- **Icons.** Integrations and Agent access now use outlined puzzle and robot glyphs at the owner's
  final geometry instead of a shared magic wand. Editing copies in `~/Desktop/citewell-*.svg` use
  black paint; shipped files use `context-fill`.
- **Empty library (D61).** One line, "Welcome to CiteWell!", plus **Browse the web**, which opens
  the Browse tab. The block is centred against the item pane's message by the item toolbar height.
  The Quick Start/connector paragraph and its strings are gone. Help > Support and Documentation
  opens this repository, not Zotero's support site.
- **Problem reports (D62).** Help > Report a Problem… opens CiteWell's issue tracker and copies the
  error log to the clipboard; nothing is posted to Zotero's error service any more.

**Tests.** `versionTest` 3/3, `settingsTabTest` 8/8, `uiCopyTest` 16/16, `dnsPrefsTest` 4/4,
`selfUpdateTest` 4/4, `importTest` 24/24, the updater sidecar 7/7. Four failures still sit in
`server_connectorTest` and `translateTest` (chai API gaps) plus one live-prompt timeout in
`integrationTest`; none is caused by these changes.

**Next.** (1) R6 residue: legacy Zotero-era strings and translations. (2) R32 optional follow-ups.
The next release's notes get the same claims pass as the first release before the draft is
published. Help points at the repository until a documentation section exists.

## Handoff 2026-11-26 (D59 versioning, first release staged)

Compaction anchor. Last code commit `2c521c9b6` (docs commits follow). Installed AppImage
`2026.11.26.000.SOURCE.2c521c9b6`, sha256
`6f290eee69fd02517f12bb4fda975e4726cb8e51b5109b1ce3ba2542b8fe7bb3`, 125,864,440 bytes, installed at
`~/AppImages/citewell.appimage` and launched against a scratch profile with `--no-integration`:
`/connector/ping` returned 200 on **both** `23119` and `23120`.

**Shipped: D59, calendar versioning.** The app version is `YYYY.MM.DD.NNN` (UTC date of first
publication plus a three-digit publish counter); the tag is the ledger; dev builds carry
`YYYY.MM.DD.SOURCE.<sha>`. The value sent to Zotero-shaped consumers is
`Zotero.zoteroCompatVersion = "10.0.9"` — the repository update check, the `X-Zotero-Version`
header and LibreOffice document metadata — while About, Debug, the agent API and schema bookkeeping
keep the CiteWell number. The translation framework is a submodule that runs in its own sandbox
where `Zotero.version` is the framework's `5.0.78`; those call sites are deliberately untouched.
`versionTest.js` 3/3 and the `DocumentData` slice of `integrationTest.js` 7/7; the wider related
suite ran 165/169 with four failures that predate this change (two chai/API gaps in
`server_connectorTest.js` and `translateTest.js`, one live-prompt timeout in `integrationTest.js`).

**Published 2026-11-26.** GitHub release `v2026.11.26.000` (latest, not a prerelease) carries the
three assets; the tag points at `2c521c9b6`, the published AppImage is byte-identical to the
installed file (sha256 above), and `releases/latest/download/CiteWell-x86_64.AppImage.zsync`
resolves. The release body is the corrected draft (picker wording, glibc 2.34, no untested
browser-save claim). `version` is back to `2026.11.26.SOURCE` for dev builds. DNS is now a section of Advanced rather than a pane of its own (D50 amendment), which also removes the icon it shared with the Locate control.

## Handoff 2026-11-25 (R34, R24, its hazard and R8 closed)

Compaction anchor. Last code commit `cf3e2382a` (docs commits follow). Installed AppImage
`10.0.9.SOURCE.cf3e2382a`, sha256
`5eb91f3c5079116b9211e9f716c4fd6e2e1fb6438b5f99ca37578f05ca686742`, 125,860,344 bytes, installed
at `~/AppImages/citewell.appimage` and launched against a scratch profile with `--no-integration`:
`/connector/ping` returned 200 on **both** `23119` and `23120`. The integration manifest points at
the installed path and `~/CiteWell`.

**Shipped today, in order.**

1. **R34, connector retired.** `connectors/` (117 MB including `node_modules`, the gulp/XPI
   pipeline and three submodule working trees) and `tools/rsvg-shim` went to Trash; `xtask
   connectors`, its brand/icon pipeline and the `connectors/src/*` submodule entries are gone.
   [connectors.md](connectors.md) is a retirement record. The Docs explainer's promise that
   Zotero's Connector talks to this app was **false** (that connector asks only `23119`); the app
   now serves the same handlers there when the port is free (`Zotero.Server.connectorPort`), the
   gate states the truth in both states, and `server_connectorIntegrationTest.js` drives the Docs
   handshake through `23119`. Trade-off in D19's amendment: the first app started owns `23119`.
2. **R24, import merge done.** Acceptance run: the canonical 1,771-item library merged into a
   non-empty library as 946 items, 589 attachments, 83 notes, 53 collections, 1 saved search,
   0 skipped, 153 fileless rows reported, source checksum unchanged, 38.1 s. Two data-loss defects
   found and fixed: same-title children were dropped by title-based resume de-duplication (34
   attachments + 1 note), and the 25-item checkpoint cadence could duplicate children after an
   interruption. Details in [import.md](import.md#measured-acceptance-2026-11-25).
3. **Strata workflow repaired.** The invocation details now live in the gitignored
   `reviews/strata/README.md` with `python3 reviews/strata/ask.py` (installed as
   `~/.local/bin/strata-ask`), and the global skill `~/.dsh/skills/delegate-strata-second-opinion`
   was corrected: inline tool-free is the default, 2500+ tokens (600–800 returns empty `content`
   because reasoning eats the budget), and findings must be verified against the code, not just
   located. Pass outcomes: `reviews/strata/passes.md`.

4. **R24 hazard closed.** A merge retry whose source changed after an interruption is now
   **refused**, with the interrupted merge's restore point named in the dialog. The pane offers a
   database restore: the importer's new `--database-only` swaps `zotero.sqlite` and leaves
   `storage/` and the search index in place, keeps the replaced database as a database-only
   restore point, forgets the merge session, and lets the changed library be merged again. The
   full restore path refuses database-only points rather than emptying the attachment tree.
   Verified end to end against a scratch library on 2026-11-25. Decision: [D52](decisions.md#d52--an-interrupted-merge-refuses-when-its-source-changed).

5. **R8, Mozilla update channel removed.** A probe of the shipped build showed the inherited
   updater fetching `zotero.org/.../update.xml` and failing with a 404, which both contacted
   Zotero and could never have installed anything (signed MARs cannot patch squashfs). The build
   now has no `[AppUpdate]` URL, `app.update.auto` is off, the manual/detail links point at
   CiteWell's releases page, and Check for Updates states that there is no in-app channel yet and
   offers the releases page instead of opening the wizard; the startup-error dialog's Check for
   Update button does the same. A check now resolves locally as "Update URL not available" with no
   network request. Decision: [D53](decisions.md#d53--there-is-no-mozilla-update-channel-and-check-for-updates-says-so).

6. **Restore hardening from a second-opinion pass** (`bf0341193`). Two holes in the new
   database-only restore: a backup is database-only by the absence of `storage/`, not only by a
   manifest the sidecar cannot write, so a crash between the swap and the manifest used to leave a
   point the full restore path would accept and restore with an empty attachment tree
   (`queueRestore` now refuses it, `listBackups` marks it, the pane routes it to Restore database);
   and a sidecar killed between moving the database aside and removing its marker left the marker,
   so a later apply would have rolled a completed restore back. The importer gained a `recover`
   command, and the failure path runs it before dropping the request. Tests: importer 12/12,
   import 20/20.

7. **Checkpoint lifecycle closed** (`ef612c3c6`). A completed merge forgot only the checkpoint it
   used, so an older one for the same source could later refuse a merge with nothing partial left;
   it now forgets them all for that source. A checkpoint whose backup is gone (or which never
   recorded one) used to refuse forever with no action that could work; the dialog now says so,
   points at the restore-point list, and offers to discard the record after a second confirmation
   naming the duplication it allows. Tests: import 21/21.

8. **A leftover swap is finished at startup** (`bbcc182ee`). Recovery only ran inside an apply, so
   a helper killed after its request was gone left a marker and a missing or half-moved database
   that nothing would fix. `applyPending` now runs `recover` when the marker exists, before it looks
   at requests. Verified end to end with a scratch data directory whose database had been moved
   aside: the app restored it, removed the marker and answered on 23120.

9. **R6 started: the UI behaviour spec and the copy rule** (`4bf82bc30`). [ui.md](ui.md) makes the
   owner's rules binding and says where each is enforced; [D54](decisions.md#d54--ui-behaviour-gets-one-spec-and-a-test-per-change)
   records the protocol. The first change removed every em dash from the copy the project owns
   (save tooltip, picker intro, status lines, attention title, import collection name, locale
   strings, agent and DNS pane text) and added `uiCopyTest.js`: it scans the en-US locale files,
   every preference pane as shipped, the Docs gate's launch URL, and the one-numbered-line rule for
   its steps. Locale is read from the source tree because the test runtime can resolve to a
   translation (en-GB here); the copy rule covers en-US. Tests: uiCopy 4/4.
   The disabled-state audit added `uiContrastTest.js`: it reads the Browse toolbar's two colour
   pairs from the stylesheet and requires at least 3:1 between enabled and disabled in both themes
   (measured 4.05:1 light, 3.45:1 dark). Every other disabled style belongs to an upstream
   component drawn by the platform theme, so it stays review, not a test that cannot fail.
   The keyboard rule gained a declaration test: `browseTabTest` asserts the `key_focusBrowseURL`
   declaration (key `l`, modifier `accel`) still points at the command that calls
   `Zotero_BrowseTab.focusOrOpen`; the behaviour itself was already tested.
   The item picker's keyboard contract is now specified and tested (D55): filter focused on open,
   Escape cancels with null, Save disabled until something is checked, a filter never hides a
   checked row, and Enter in the filter does not save. Tests: picker 5/5.
   The Settings tab now says **Loading settings** while its frame initializes and **Settings could
   not be loaded** when the probe gives up, instead of showing a blank panel either way; `getState`
   exposes loading, ready and failed (D56). A pane that throws inside a ready frame is now local:
   its own notice, the selection put back on the pane that is actually shown, cleared on the next
   successful navigation (D57). Tests: settings 4/4, and uiCopy pins the Docs handoff shape
   (button says browser, reason names Firefox).

10. **R21 and R11: release metadata and the publishing decision** (`cf3e2382a`). `xtask appimage`
    now embeds `gh-releases-zsync|EricBright|CiteWell|latest|CiteWell-*x86_64.AppImage.zsync`,
    proves the string with `--appimage-updateinformation`, writes the `.zsync` with `zsyncmake`, and
    writes a `.sha256` file, so Gear Lever would find update information where the build carried
    none. [D58](decisions.md#d58--publish-appimages-on-github-releases-with-source-and-without-a-key)
    decides to publish on GitHub releases with exactly those three asset names, the repository at
    the tag as the AGPL source offer, and SHA-256 over TLS rather than a signature. Test builds are
    prereleases, so `latest` never offers them. No release is published yet.

**Tests at this commit:** Browse 41/41, RemoteTranslate 12/12, connector integration 3/3, import
21/21 (same-title regression, the refusal, database-only classification, checkpoint lifecycle),
uiCopy 5/5, uiContrast 1/1, picker 5/5, settings 4/4, update channel 4/4, importer 12/12; docs 795/800; repo-guard green; docs gate green.

**The self-updater itself is R11/R21, not R8.** The shape is decided and written in
[packaging.md](packaging.md#updates): the specification allows an updater built into the AppImage,
AppGlider is the reference (download beside the running image, verify, run the candidate from a
temporary name, let it commit itself over the stable path after it holds the profile lock, never
write the running file). Gear Lever compatibility is recorded there too: keep the path and basename,
install the published bytes exactly, keep `.upd_info` in every build, offer no channel Gear Lever
does not follow. Test releases on `EricBright/CiteWell` are authorized; a test build must say so
and never reuse a real version number.

**What a fresh session should do:** read this section and [#pick-up-here](#pick-up-here), then
start R6. R34, R24, its hazard and R8 are closed; do not redo them; do not re-import a connector
tree; do not delete the canonical Zotero sources.

**Housekeeping.** Scratch from today's runs is under `~/.local/share/dsh-trash/2026-11-25/`
(the acceptance copy of the canonical library, twice); the one-off acceptance harness is
`reviews/acceptance/importAcceptanceTest.js`, deliberately untracked. The canonical USB library
was only read: `zotero.sqlite` still hashes to its pre-run baseline and its mtime is
`2026-11-23 14:05`.

**Pitfalls added today:** `Zotero.File.createDirectoryIfMissingAsync` did not create a nested
directory whose parent had just been created in the test runtime (it returned without the directory
appearing). Use `IOUtils.makeDirectory(path, { createAncestors: true, ignoreExisting: true })` for a
new nested path; `_applyDatabaseRestore` does. A scratch smoke launch of the installed AppImage must pass
`--no-integration`; otherwise the launch auto-installs the attention integration and rewrites the
real `~/.config/citewell/integration.txt` and `citewell-attention.service` to the scratch
`-datadir` (done twice on 2026-11-25, repaired both times with
`--install-integration -datadir "$HOME/CiteWell"`). Use an existing `-profile` directory too. The
test suite is packaged inside `omni.ja`, so a test-file edit needs `xtask build` **and**
`dir_build` before `test/runtests.sh` sees it; editing only the source file runs the previous
suite and the stack lines point at the old file. `IOUtils.writeAtomic` does not
exist in this runtime; use
`Zotero.File.putContentsAsync`, which already writes atomically via `OS.File.writeAtomic`. A
`-profile` path must exist before launch or Gecko shows "Profile Missing". `/tmp` cannot be
`gio trash`ed ("system internal mounts"), so move scratch to `~/.local/share/dsh-trash/<date>/`
instead of deleting. Test-file edits need both `xtask build` and a test-enabled
`app/scripts/dir_build -f` to reach the staged suite. chai 3.5's `isFunction` rejects
Xray-wrapped functions; use `typeof`.

## Where the project stands

| Area | State |
|---|---|
| App | Linux AppImage on Firefox **153.7.0esr**; CiteWell OXT packaged and the app hosts the LibreOffice bridge; Cite preferences has a Flatpak-aware install action (`2026.11.26.000.SOURCE.2c521c9b6`, sha256 `6f290eee…`, 125,864,440 bytes), installed at `~/AppImages/citewell.appimage`; R8 removed the Mozilla update URL, so the app contacts no update server, and R21 embedded the Gear Lever update information; the first release is published (`v2026.11.26.000`); the self-updater is implemented and waits for an end-to-end run |
| Isolation | Own profile `~/.config/citewell/profile`, data `~/CiteWell`, port 23120; Zotero is never opened (D19) |
| Icons | The app uses the book-section mark; the LibreOffice toolbar uses the original `citewell` set (six actions, 16/26 px, dark variants) from `src/icons/citewell/`, selected by `build.py --icon-set` |
| Connector | **Retired 2026-11-25 (D47/R34).** No add-on is built or shipped; `connectors/` and `tools/rsvg-shim` are in Trash and `xtask connectors` no longer exists. Capture is the Browse tab's job: save bridge (2a), picker (2b), PDF capture; Google Docs citations come from Zotero's official connector in Firefox. Because that connector only asks `127.0.0.1:23119`, the app also serves the same handlers there when the port is free (`Zotero.Server.connectorPort`), and the Docs gate tells the truth when it is not |
| Agent access | `/agent/v1`: items, translators, attachments, notes, collections, UI, `export.note`; 17 MCP tools; `citewell` CLI; audit log. PDF annotation verbs are gone (D30) |
| Notes | New and agent notes are `.md` attachments. The 82 legacy notes in the disposable `~/CiteWell` library migrated with 0 failures; 82 are in Trash, 83 `.md` attachments exist and the database backup is kept. Attachment pane shows parent, date and a plain-text excerpt; Markdown attachments are re-indexed at startup and on selection, and `quicksearch-everything` finds their text. The ProseMirror editor is replaced by a read-only legacy view; the `editorInstance` module and its annotation serialization are gone, and the note window/tab remains only as a read-only legacy surface (D37) |
| PDF | **Removed:** no reader, document worker, pdf.js or PDF text index; the Browse tab
captures a PDF response as an imported-URL attachment instead of rendering it (D47 Phase 3). Attachments open through the host; item-pane/notes-context annotation controls, Add Note from Annotations and the citation-dialog annotation mode are gone; the agent has 17 tools. Existing annotations export once to `storage/<key>/annotations.md` from Library preferences. The data layer remains only for that export (D30) |
| Plugins | **Parked, with a curated path (D31/D51):** `PLUGINS_ENABLED=false`; loader initialization returns early, plugin enumeration returns empty and Tools → Plugins is hidden; code is retained (D31). D51 opens a first-party-vetted security-extension path (uBlock Origin candidate — spike pending on content-script injection into browse tabs, background pages, and `webRequest`); arbitrary plugins stay closed |
| Dependencies | npm is retired (D32); the root npm tree and package metadata are gone (D46), and the connector tree's own Node build went with it (D47/R34). **No npm tree remains in the repository** |
| LibreOffice | **M5 core passed 2026-11-22.** Six menu actions and a matching toolbar generated from `actions.json`; the current Addons schema renders the six icons in a clean Writer profile. Dialog insert/edit/cancel, multi-item citations, locators, style switching, 100-field Refresh, Unlink, multi-entry bibliography TextSection with CSL paragraph formatting, Add Note footnotes, table-cell citations, in-text ↔ footnote/endnote conversion all work and persist. Attention handling now has a platform-free 1/3/10 s controller, independent integration dialogs with focus/notification handling, modern system notifications, a test-only focus-denial hook, and a persistent timestamped shim log. The OXT installer now repairs stale deployment cache by moving only CiteWell `lu*.tmp_` directories to `~/.cache/citewell/lo-repair/…` and retrying; it never deletes the profile or another extension. **Open:** the KDE/GNOME/XWayland matrix is deferred. Owner confirmed the post-preferences Writer flow on 2026-11-23 and the user-scoped systemd/D-Bus repair/remove paths on the same day. Not done: add-only install in the real profile on request, citation explorer, undo/save listener. The real profile is untouched by tests (D35). |
| Import | **R24 done 2026-11-25, hazard closed the same day.** Phases 1-4 shipped; the acceptance merge of the canonical 1,771-item library into a non-empty one imported 946 items, 589 attachments, 83 notes, 53 collections and 1 saved search, skipped nothing, reported 153 fileless rows, left the source checksum unchanged and took 38.1 s. Fixed: same-title children dropped by title-keyed resume, the 25-item checkpoint duplicating children, and a changed source after an interruption now refusing with a database restore (D52); `importTest.js` 19/19, importer 10/10 |
| Docs | Public docs index, Rust docs gate, D1–D58 |
| CI | `docs` and `Dependency guard` on every push; `CodeQL` weekly/manual as an audit, not a per-push gate (D44). The inherited upstream `ci.yml` with its npm jobs is removed |

**Next: R6** ([roadmap.md](../roadmap.md)). R34 closed 2026-11-25: the Browse tab, save
bridge, picker, proxies, PDF capture, Docs gate and R36 hardening shipped, R38 closed with no
in-app blocker ([ublock-spike.md](ublock-spike.md)), and the connector tree itself is gone
([connectors.md](connectors.md)). R24 closed the same day, including the interrupted-merge hazard
([import.md](import.md)), and R8 removed the inherited Mozilla update channel (D53), so the app
contacts no update server. Google Docs stays out of the app: the Browse tab gates
`docs.google.com/document/*` with an explainer and hands the URL to Firefox, where Zotero's official
connector talks to CiteWell on port 23119. CiteWell holds no Google session. Browse and settings
tabs are shipped (D47/D48), the DNS pane rides the settings tab (D50), and the app build and tests
are Node-free. The [connector handoff](#handoff-2026-11-23-connector-build) below is superseded.

Build note: the current AppImage is built from `2c521c9b6` and carries the Browse tab (D47)
with its save bridge (2a), multi-item picker (2b), PDF capture, proxies, the Docs gate with the
23119 compatibility listener, and the reworked toolbar (Go beside the bar, Save behind a divider,
measured contrast), the settings tab with Ctrl+, (D48), and the DNS defaults (D50). Earlier
`77c83f182` predates the dialog polish; `ff8e83940` predates the Docs gate; `ce441a1c0` predates
the save bridge.

Artifacts are local and gitignored:

- `dist/CiteWell-x86_64.AppImage` (125,864,440 bytes; sha256
  `6f290eee69fd02517f12bb4fda975e4726cb8e51b5109b1ce3ba2542b8fe7bb3`; also `.zsync` and
  `.sha256`; Browse tab with the
  save bridge, picker, PDF capture, proxies, Docs gate with the 23119 listener, reworked toolbar,
  settings tab, DNS defaults, no connector tree, the merge-refusal and database-restore change,
  its restore hardening, the checkpoint-lifecycle fixes, startup recovery of a leftover swap, the
  R6 copy pass, settings loading and failure states, local pane failures, Gear Lever update
  information, no Mozilla update channel, D59 calendar version `2026.11.26.000.SOURCE.2c521c9b6`)

The obsolete R26 editor work was preserved before reverting at
`~/.local/share/dsh-trash/2026-11-21/r26-markdown-editor-work.patch`
(sha256 `08516f3908ef5062e55d7a4f0184e9bf0e4491ab656a550591fc703eadcfac66`). It is history, not a
plan.

## Handoff 2026-11-23 (R15 plan)

- D41 is accepted: delete the need before replacing the tool. The full inventory and phased R15 plan
  are in [rust.md](rust.md#r15--the-build-toolchain); the roadmap entry is updated.
- Key finding: Browserify produces only three files and is a deletion candidate, not a Rust-bundler
  project. `url` has two call sites; Sinon is test-only. Babel’s real job is JSX and ESM→CJS; Sass
  is the largest compiler surface.
- R15 phases 2–3 are done: Browserify/`url`/Sinon are removed or vendored, Babel is gone, and 45
  files were rewritten to CommonJS and `h()` under D42. Phase 4 is done: grass 0.13.4 compiles all
  21 Sass entries through `xtask sass`; Node Sass and CSS source maps are gone (D43)
  ([rust.md](rust.md#phase-4-sass-replacement-2026-11-23)).
- The build runner is ported: `xtask build` now does JS copy/patch, test-data copy, symlinks and
  Sass; `build_and_run` and the test runner no longer invoke Node, and `resource/` no longer points
  into `node_modules`. The root npm tree, package metadata, FTL tooling and ESLint config are gone
  (D45/D46). React replacement is outside R15.
- Branches: `citewell` contains the attachments/resume work and phases 2–5; the stable AppImage
  reports `10.0.9.SOURCE.f3daaea37`. The previous stable is `a9e354775`; the older test build is
  `74c10b0fb` (sha256 `4856a432…`).
- Working tree: only the pre-existing `.gitignore` quill-icon edit is uncommitted.

## Handoff 2026-11-23 (Connector build)

**Superseded:** the connector tree was retired on 2026-11-25 (see the handoff at the top and
[connectors.md](connectors.md)). This section is history.

> **Superseded 2026-11-24 by D47** ([decisions.md](decisions.md)): the connector folds into an
> in-app Browse tab and retires; the three options below are no longer live. Kept for context.

- **Identity:** CiteWell's connector is built from the upstream
  `zotero/zotero-connectors` source imported in `connectors/`, not the AMO-published Zotero
  Connector. It has the CiteWell name, extension ID `citewell-connector@sophy.ca`, port 23120,
  `ONLINE_LIBRARY: false`, the book-section icon set and the Google Docs branding. Details and the
  complete patch list are in [connectors.md](connectors.md).
- **Build state:** `xtask connectors` still runs upstream's `connectors/build.sh` + gulp pipeline,
  then adds CiteWell icons/branding and zips the XPI. It requires the isolated
  `connectors/node_modules` tree (about 96 MB). The root app build and tests are already Node-free;
  this connector tree is the last npm dependency in the repository.
- **Decision deferred to next session.** Do not delete `connectors/node_modules` before choosing:
  - **Vendor the current Firefox output** and keep only xtask packaging/branding. Fast (hours),
    removes the tree, but connector source changes need an external Node rebuild.
  - **Port the Firefox-only build to Rust.** Preserves rebuild capability. Scope: 186 source files,
    108 plain JS, 7 JSX files (5,038 lines, 226 elements), five browser libs to vendor, and the gulp
    string/manifest transformations. A Rust JSX transform (OXC/SWC) or a source rewrite is needed;
    no Rust replacement exists for the Mocha/Puppeteer connector tests. Estimate 3–5 focused days.
  - **Keep the tree.** No work, but the npm dependency remains.
- `connectors/` is part of this repository, not a pushed submodule; its nested `src/translate`,
  `src/utilities` and `src/zotero-schema` are submodules. The build can be changed here.

## Handoff 2026-11-23 (Attachments)

- Merged into `citewell` at `f662058a1`.
- Merge now copies source attachment files into CiteWell storage as imported-file attachments,
  maps them to their parents, copies annotations onto the mapped attachments, and copies saved-
  search definitions. Attachments belonging to a skipped exact duplicate are not copied; missing
  files and failed copies increment warnings; the completion line and Last import now also state
  how many source attachments could not be copied. Annotations have no in-app viewer; they are
  retained for the one-time export.
- The identity log is now part of import/replace/restore backups, and a restore writes the selected
  point's identity snapshot back into the active library. Old points without a snapshot keep the
  current chain rather than deleting it.
- Tests: `importTest.js` 17/17, including attachment file content, parent mapping, skipped-duplicate
  attachment policy, annotation fields, saved-search definitions, report scanning, checkpoint
  persistence and a resumed merge that remaps an already-copied attachment. The earlier test
  AppImage remains `~/AppImages/citewell-import-test.appimage`, version
  `10.0.9.SOURCE.74c10b0fb`, sha256
  `4856a432bf9fc4726948ba3bcc038b3612e121223a08bd52ecad5a2133838e37`, 125,929,976 bytes; it
  predates the resume remap fix. The stable `~/AppImages/citewell.appimage` now carries the fix:
  `10.0.9.SOURCE.00cdbf437`, sha256 `f8f65e7e…`; the current stable is newer. Repair or reinstall
  the LibreOffice extension from the updated app before testing a new Writer document.
- Resumable merge batching is implemented: the item pass writes a checkpoint, and a rerun with the
  same source hash resumes the child passes without repeating items. Child creation is idempotent
  by title/annotation/search detection, and an attachment already present is remapped so its
  annotations still follow. The checkpoint is removed on success.
- Next: R15. Imported annotations have no in-app viewer; the one-time export remains their only
  consumer.

## Handoff 2026-11-23 (Dedup report)

- The dedup work is merged into `citewell`: Phase 3a (report), 3b (opt-in exact-identifier skip,
  off by default), 3c (library duplicate-review scan) and the merged-alias replaced-relation
  fallback.
- After a merge, every source item is matched against items that existed before that merge, by
  DOI/ISBN/PMID and then a unique title+year. Ambiguous matches are recorded as ambiguous.
- The report is `identity/duplicates-<session>.json`; `library-import-result.json` carries
  `duplicateReport` and `counts.duplicates`, and the merge completion line / Last import show the
  count and path.
- With the off-by-default “Skip items that exactly match an existing DOI/ISBN/PMID” checkbox, an
  exact duplicate is not inserted; it is still placed in the recreated source collections, its
  source key aliases to the kept item, and its child notes are not duplicated. Title/year matches
  remain report-only, and existing metadata is never changed.
- Tests: `importTest.js` 15/15, including DOI duplicate detection, report contents, exact-identifier
  skip, collection placement, alias resolution and the library duplicate-review report.
- Test AppImage: `~/AppImages/citewell-dedup-test.appimage`, version
  `10.0.9.SOURCE.2ba397c92`, sha256
  `cdc1d34c0322f51c2758760e11dee7d8def50133a4be3451c702b689c5976d8c`, 125,917,688 bytes.
- Phase 3c adds **Duplicate review**: a scan of the current library using Zotero's duplicate
  detector, a JSON group report under `identity/`, and a button that opens the built-in Duplicate
  Items view. It never merges anything; the mature Zotero merge UI remains the only merge path.
- Next: use the review view on the test library's four `Group-level cooperation` records, then
  decide whether a guided per-group review is worth building.

## Handoff 2026-11-23 (Writer compatibility)

- The `writer-compat` work is merged into `citewell` (D39: Zotero owns the Writer document format;
  D40: append-only identity aliases; phases 1–2 of the compatibility plan).
- Phase 1: the LibreOffice extension writes `ZOTERO_` citation/bibliography markers, reads legacy
  `CITEWELL_` markers, reads `ZOTERO_PREF` / `CSL_PREF` / `CITEWELL_PREFS` and writes the Zotero
  property (mirroring the legacy one), and scans bookmarks as well as reference marks.
- Phase 2: merge keeps a free source key; every item also gets an entry in
  `<data>/identity/aliases.jsonl`. Citation resolution falls back to that chain after an exact URI
  and a replaced-item lookup. Group aliases use the source group ID.
- Tests: `importTest.js` 13/13 (key preservation, a forced key collision, alias lookup and
  chain/cycle) and `test/lo/test_protocol.py` 9/9. The OXT rebuilds cleanly.
- Test AppImage: `~/AppImages/citewell-writer-test.appimage`, version
  `10.0.9.SOURCE.9754fb1ab`, sha256
  `5fc70eb1e9f9d5728d4172f5e15babc596296ca4b4a68d5836407ca9719fae5c`, 125,917,688 bytes.
  The stable `~/AppImages/citewell.appimage` now contains the merged Writer + dedup work:
  `d15ef6ed3`, sha256 `4a6d31a0…`. Install or repair the LibreOffice extension from the stable build
  before testing a document.
- Real-document check: a Zotero-created ODT touched by CiteWell keeps the `ZOTERO_` citation and
  bibliography markers, the four original citation payloads (except session-local `id`), their
  `users/17770/items/…` URIs and the bibliography. A fifth citation was added and is library-linked.
  The style change seen in the sample was a deliberate user toggle; `zotero-version` was being
  stamped with the CiteWell version and is now preserved from the source document.
- Detached citations are now audited after an explicit Refresh. A Zotero document whose item keys
  are absent from the library renders from embedded `itemData`; CiteWell now counts those, offers to
  relink exact DOI/ISBN/PMID matches (unique title+year as fallback), imports items that are missing
  (keeping the old key when free), records the alias, and refreshes once. Ambiguous matches are left
  alone and reported. The real sample's four detached citations are the test case.
- Tests: `importTest.js` 14/14, including DOI matching, embedded-item import and alias resolution.
  Import, merge, restore and result messages now use singular/plural wording.
- Not yet done: a real Zotero-created ODT round-trip (open → refresh → save → reopen in Zotero);
  alias inclusion in restore points; Phase 3 dedup aliases; Phase 4 unresolved-citation repair.
- Next: dedup Phase 3 (report first, then an opt-in exact-identifier skip) on top of the identity log.

## Handoff 2026-11-23 (R24 Phase 2)

- R24 Phase 2 is merged into `citewell`: regular items (fields, creators, tags, `dc:relation`),
  collection hierarchy under an import root, group roots, and Zotero notes as inert `.html`
  attachments. Attachments, annotations and saved searches are skipped; there is no duplicate
  detection yet (Phase 4). The source is copied and hashed before/after.
- Merge feedback is fixed: a progress popup reports item/note counts, the pane shows a green
  completion line, and destination counts plus the main library refresh without restarting.
- Restore safety is fixed: a point is inspected before use, empty or corrupt points are refused,
  and the confirmation names both the restore point and current-library counts. Points without a
  manifest are labelled “contents not recorded”.
- Test AppImage: `~/AppImages/citewell-r24-test.appimage`, version `10.0.9.SOURCE.8098d25dc`,
  sha256 `dca1ce0eed4fe507622d5e5077f6a7afc7d012d12521e15505497f543e610812`. The stable
  `~/AppImages/citewell.appimage` is now the merged build `d6e648d81` (`0b9b9aa9…`).
- Live test data: `~/CiteWell` holds the merged library (2,882 items, 104 collections, root
  `Imported from Zotero — 2026-11-23 17:55`). It was recovered from the restore point
  `restore-1795457315203` after an empty Nov 21 snapshot was restored by mistake; the empty state
  is kept at `~/CiteWell/.import-backup/restore-1795458288312-u0wg1g`. The canonical sources
  (`/run/media/eric/RedDragon/Zotero_Library`, `~/Zotero`) were only read and copied.
- `importTest.js` passes 12/12 after the feedback and restore changes.
- CI: CodeQL default setup is disabled; the custom workflow runs. `guard.yml` and `docs.yml`
  declare `contents: read`, resolving the Actions permission alerts. Remaining open alerts are
  inherited: 58 JavaScript and 1 C/C++, not the R24 code.
- Environment caveat: new **Wayland** launches currently segfault the renderer, even the installed
  AppImage; X11 works. Tests run through `/tmp/citewell-x11-test`, which execs `zotero-bin` with
  `GDK_BACKEND=x11` and `MOZ_ENABLE_WAYLAND=0`.
- Next: push `citewell` and confirm CI; then R15. The KDE/GNOME/XWayland matrix remains deferred.

## Handoff 2026-11-22

The AppImage is at `~/AppImages/citewell.appimage` (sha256
`6455ce08bf9f87b3db6543222c1768b0a3060fedad06d65d1c54d17774c76405`, 127,474,168 bytes). The
current branch is `citewell`; push only to `origin`.

**Post-preferences freeze — owner-confirmed 2026-11-23.** The citation flow in Writer, including
accepting document preferences, behaved as expected; no freeze was observed. The
KDE/GNOME/XWayland matrix is deferred by the owner. If the freeze recurs, keep Writer open and
read the persistent shim log at
`~/.var/app/org.libreoffice.LibreOffice/cache/citewell-lo/shim.log`. Do not reset the LibreOffice
profile; the installer repairs stale deployment cache by moving only CiteWell temp directories to a
backup.

**Settings information architecture:** Phases 0–3 are implemented. The manifest supports ten panes;
Integrations, Notes & Annotations and Import & Export are in place; the old Export pane is retired.
Cite follows General. File handling, file renaming, attachment titles, Language & Region, base/data
directories and OpenURL/Locate have moved. The descriptor renderer supports checkbox, radio, numeric
and fixed-action button controls. Search aliases, documentation coverage, duplicate checks and
cleanup are in place. Remaining conversion of complex custom sections is optional. See
[settings.md](settings.md).

**Next actions:**

1. **R24 Phase 2 — import merge** ([import.md](import.md)). Phase 1 (detector, adopt-copy, replace,
   restore points) is done; Phase 2 adds regular-item, collection and note merging.
2. **R15 — Rust build toolchain** after R24.
3. **R32 optional follow-ups** — citation explorer and undo/save listener.
4. **R31 — translator safeguards: parked by the owner (2026-11-22).** Revisit only if the threat
   model changes.
5. Deferred: KDE/GNOME/XWayland matrix; end-to-end settings review (Phases 0–3 are complete).

## Pick up here

1. **R6 — UI behaviour spec and implementation:** one written intent and one test per behaviour
   change; the owner's UI rules are in [#owners-ui-rules](#owners-ui-rules-carry-these-into-r6).
2. **R11/R21 — the self-updater needs its end-to-end run.** `v2026.11.26.000` is live and the
   installed file is the published one. Build with a deliberately earlier version, point `APPIMAGE`
   at a copy, run Check for Updates, and confirm download, swap and restart; then decide the
   restart-argument allowlist (profile and datadir are preserved, other flags are not). The helper
   itself is tested against the published bytes. Test builds on the remote are authorized.
3. **Kill-mid-merge test** for the resume path (still missing; the refusal has a test, the resume
   across an unchanged source only an acceptance run).
4. **R32 optional follow-ups** — citation explorer and undo/save listener.
5. **R31 — translator safeguards: parked by the owner (2026-11-22).** Revisit only if the threat
   model changes.
6. **Deferred manual checks** — KDE/GNOME/XWayland matrix; end-to-end settings review.
7. **Strata cadence (owner, 2026-11-25):** one lean plan/code pass at each milestone and security
   seam, never on grind/docs/test-only edits; the wait ritual is in the gitignored
   `reviews/strata-during-waits.md`.

## Owner's UI rules (carry these into R6)

- No em-dashes in user-facing copy.
- Numbered steps sit on their own lines, one description per step.
- Enabled and disabled controls must be plainly distinguishable; measure the contrast rather than
  trusting the eye. The Browse toolbar uses `#ffffff`/`#1a1a1a` for enabled and
  `#8a8a8a`/`#7a7a7a` for disabled (roughly 3.4x apart, above the 3:1 non-text floor).
- Browser habits win: Go belongs immediately after the address bar, Save lives behind a divider at
  the far right, and Ctrl/Cmd+L focuses and selects the URL (opening the Browse tab from Library).
- Wording stays honest: the default browser may not be Firefox, so a handoff says "your browser"
  unless the situation is specific.
- Docs points at Zotero's connectors page, not the main download page.

## Commands

Fetch the Gecko runtime once per version (gitignored):

```bash
app/scripts/fetch_xulrunner -p l -a x86_64
```

Build. Node is no longer needed; **do not run npm** (D32). Clean rebuild after assets or runtime
changes, trashing `build/` with `gio trash`, never `rm` (D26):

```bash
gio trash -f build
cargo run --manifest-path tools/Cargo.toml -p xtask -- build
app/scripts/dir_build -p l
cargo run --manifest-path tools/Cargo.toml -p xtask -- appimage
```

The note-editor is no longer part of the build: the submodule and bundle are gone, and
`elements/noteEditor.js` is a read-only legacy viewer. Do not restore the npm build to make a
build pass.

Run without touching the real library:

```bash
./dist/CiteWell-x86_64.AppImage -datadir "$HOME/CiteWellData"
```

Docs, Rust tests, agent tests:

```bash
cargo run --manifest-path tools/docs-check/Cargo.toml
cargo run --manifest-path tools/Cargo.toml -p repo-guard -- --staged
python3 -m unittest discover -s test/lo
cargo test --manifest-path tools/Cargo.toml -p citewell-cli -p citewell-launcher -p citewell-import
cargo build --manifest-path tools/Cargo.toml -p citewell-import   # source-build import helper
test/runtests.sh importTest.js agentTest.js searchTest.js advancedSearchTest.js
```

Agent bridge quick check (app must be running; token appears in the data dir):

```bash
tools/target/debug/citewell agent ping --data-dir "$HOME/CiteWellData"
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | tools/target/debug/citewell mcp --data-dir "$HOME/CiteWellData"
```

## Pitfalls learned the hard way

| Pitfall | Handling |
|---|---|
| Stale build outputs | `xtask build` overwrites expected files; trash `build/` when a source file is removed |
| Putting working files under `build/` | Zotero zips `build/` into `omni.ja`; one bundle reached 532 MB. Scratch lives in `tmp/` |
| Rebuilding while the AppImage runs | The output is mounted and cannot be replaced; quit it first |
| `pkill -f "<pattern>"` | Matches the invoking shell and kills it; use `-x` or explicit PIDs |
| `-datadir "~/…"` | Quoted `~` is not expanded; use `"$HOME/…"` |
| Major document edits | Snapshot first: commit the current state (a disposable checkpoint) *before* big docs/roadmap edits — a collapsed table is then one `git restore` away, not a hand rebuild (learned 2026-11-25) |
| `-datadir` with no value | Gecko ignored it and opened `~/Zotero`; the Rust `AppRun` now exits 2 |
| XHTML changes not copied by a test build | `cargo run ... -p xtask -- build` then `app/scripts/dir_build -p l` before trusting the staged app |
| `agent-token` missing just after launch | The port can listen a moment before the token is written; retry after a second |
| Clean build cannot run tests | `test/resource/{chai,mocha,co-mocha}.js` used to be symlinks into the npm tree D46 deleted; they are now vendored real files (chai 3.5.0, mocha 3.4.2, co-mocha 1.2.0, MIT). Do not restore the symlinks |
| Upgrading Firefox | Not a config bump: adapt the upstream `fxN` port series; procedure in [sync.md](sync.md) |
| Constrained environments | `MOZ_FORCE_DISABLE_E10S=1`; `--appimage-extract-and-run` if FUSE is absent |
| Import helper missing in a source build | Build it with `cargo build -p citewell-import`; the AppImage carries its own copy |
| Tests using the real library | `test/runtests.sh` passes `-datadir "$TEMPDIR/Zotero"` and a temporary `XDG_CONFIG_HOME`; `resetDB()`/`resetData()` refuse `~/CiteWell` |
| `gh` in this repo | Defaults to the fork; `gh` once resolved to `zotero/zotero` |
| Upstream remote | Fetch-only (`pushurl = DISABLED`); never push or open upstream issues/PRs |
| npm | Retired. Do not install, update, audit or add packages; `repo-guard` rejects package/lock changes and restored npm fallbacks (D32) |
| New JavaScript/Python/shell file | `repo-guard` rejects added code unless its exact path is in `tools/policy-exceptions.txt` under a decision record (D4/D12/D38) |
| Stale LibreOffice deployment | Not an Extension Manager entry. The installer moves only CiteWell `lu*.tmp_` cache dirs to `~/.cache/citewell/lo-repair/` and retries; never reset the profile |
| Wayland pointer grants | Synthetic clicks can require a system permission popup that appears late, and the pointer may then move erratically. Treat a click that appears not to register as environment noise: confirm with logs, DB or tests before touching the app; never re-click in a loop or re-diagnose the non-issue. Prefer keyboard or the test harness; batch visual checks |

## Facts worth not re-litigating

- Linux uses Firefox **153.7.0esr** (D15); Mac/Windows pins stay at 140.17 because they are not
  built (D13).
- `ONLINE_SYNC: false` in [resource/config.mjs](../resource/config.mjs); `ONLINE_LIBRARY: false`
  in the connector. The Account/Sync settings pane was removed on 2026-11-27; its code paths no
  longer open preferences. Code still exists (R19).
- SQLite stays: `zotero.sqlite` plus `fulltext.sqlite`, 59 tables, 853 query call sites. A
  file-based store is *not doing*; export is the portability answer. PDF text leaves the index
  under D30; Markdown notes and annotation sidecars stay in it.
- Local API and agent bridge listen on `127.0.0.1:23120` (D16/D17). The CLI never opens SQLite.
  Reads on `/api/` are local-unauthenticated; `/agent/v1` needs the 0600 token and
  `X-CiteWell-Agent: 1`, audits every call, and has no destructive verbs.
- KDE/KWin draws the frame and its buttons (D18); external links and files go through `xdg-open`.
- CiteWell has its own profile, data directory and port (D19). Zotero's paths are never opened;
  import is explicit only.
- **Zotero is canonical.** The current `~/CiteWell` database and storage are disposable test data
  until CiteWell stabilizes (D27); they are not the authoritative library.
- **Nothing is deleted.** Manual removals go to Trash with `gio trash` (or the session trash under
  `~/.local/share/dsh-trash/` when `/tmp` is refused); `rm` is not used (D26).
- **The disposable library is migrated:** 82 legacy notes became `.md` attachments, no failures, and
  the old rows are in Trash. The database backup is `~/CiteWell/zotero.sqlite.pre-markdown-notes.bak`
  (10,321,920 bytes). The ProseMirror editor bundle is gone; trashed/restored legacy notes open in a
  read-only text view. `editorInstance` remains only for annotation-to-note helpers, which go with
  D30. Do not rerun the migration on this library.
- **Browse state is isolated:** tabs run in `userContextId` 20260, cleared at startup and shutdown;
  the ESR tripwire is a CI issue for maintainers, never an in-app notice.
- **PDF behavior is external-only:** no reader or pdf.js ships; PDFs open in the host; PDF text is
  not indexed; annotation creation/listing, annotation-to-note actions and the citation-dialog
  annotation mode are gone. Existing annotations export to sidecars. Do not add PDF features back.
- **Plugins are parked:** `PLUGINS_ENABLED` is false and the loader returns early. Keep the code, but do
  not re-enable it without a decision and a tested flag.
- Translators keep their update channel; safeguards must not freeze updates or break the Firefox /
  Google Docs paths (D33).
- `citewell mcp` exposes 17 tools; verified with initialize, tools/list and tools/call.
- `SKILL.md` is the downloadable agent skill (Help → Agents and SKILL.md, or Agent access).
- **The connector tree is retired (D47):** `connectors/`, `tools/rsvg-shim` and `xtask connectors`
  are gone; do not re-import a connector. Google Docs citations use Zotero's official connector,
  which reaches the app on `127.0.0.1:23119` when that port is free (`Zotero.Server.connectorPort`);
  `23120` stays the app's own address (D19 amendment).
- The styles page opens in CiteWell's internal viewer; a clicked `.csl` installs through the style
  MIME handler. The external browser still downloads, so Add from file remains the fallback.
- Google Docs stays outside the app (D47): the Browse tab gates `docs.google.com/document/*` and
  hands the URL to Firefox, where Zotero's connector inserts citations against this app's
  `/connector/document/*` endpoints. The sync-dependent parts of Docs remain gated by D14.

*For the full documentation index, see [index.md](index.md).*
