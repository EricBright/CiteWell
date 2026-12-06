# Status and resumption

Last updated 2026-12-06 · branch `citewell` (release 2026.12.05.001; source reopened) ·
companion to [roadmap.md](../roadmap.md) and [decisions.md](decisions.md), which hold the plan and
the *why*. This page holds only what a fresh session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Current handoff 2026-12-06 (JavaScript type-check pilot)

**Type checking is now a fast gate.** `tsconfig.typecheck.json` runs `tsc --noEmit` over
first-party ESM only. `checkJs` is off, so a module opts in with `// @ts-check`; nine modules are
annotated and clean. The vendored `types/gecko/` declarations supply DOM and XPCOM types, so no
`zotero-types` dependency was added. `gates.toml` now carries the `typecheck` gate (TypeScript
7.0.2 tested) and protects `tsconfig.typecheck.json`. This is a checker, not a compiler in the
build; D42 stands and D76 records the distinction.

The first run found two real defects in `ZoteroProtocolHandler.mjs`, both on error paths that
oxlint could not see. The `getAsyncInputStream` error callback declared no `e`, so
`Zotero.logError(e)` would throw instead of reporting the original error; the invalid-ZotFile-URL
branch logged an undeclared `url` instead of `uri.spec`. Both are fixed, and the duplicate
`noquit` key in `modules/commandLineOptions.mjs` was removed.

Limits: classic `.js` files, the `translate`/`utilities` submodules and Zotero API calls are not
checked. Do not annotate a legacy file that still has dependency noise. Fast gate on this tree:
lint **780/780**, typecheck **0**, contract and build pass. The full gate is the handoff step
before pushing. See [type-checking.md](type-checking.md).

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

**Known failures.** Two entries remain, both documented in
[failure-triage.md](failure-triage.md): the inherited invalid-DOI focus test (a test defect: it
writes `editable-text.value` directly and waits for a `modify` event that never arrives) and the
batch-edit focus flake (passes isolated and `itemPaneTest` 74/74; timed out once in a full run).
Do not treat either as a product failure without new evidence.

**Fresh-session gotchas.**
- The agent API is v2 and `item.update` without `ifMatch` is now a 400. Any old script or note
  saying `/agent/v1` is stale.
- `requestId` is optional for compatibility; only requests that carry it are idempotent or become
  jobs. A repeated key must carry the same payload.
- Schema 132/133 are applied by the normal schema updater; new databases get them from
  `resource/schema/userdata.sql`.
- Test edits can leave `build/test/tests` stale. If a changed test seems not to run, copy
  `test/tests/` to `build/test/tests/` and rerun `ZOTERO_TEST=1 app/scripts/dir_build -p l -f`.
  This bit us during the DOI audit.

**Next, in order.**

1. R12 is the next roadmap outcome. R43–R45 are the remaining HIG follow-ups.
2. Screenshots and README polish.
3. Phase 3's duplicate-note fix is in (`importTest` 23/23); a real SIGKILL rerun after the token
   fix is optional evidence, not required for the fix. No permanent SIGKILL harness.
4. Re-audit the batch-edit entry only if it fails outside a full-suite run.

See [failure-triage.md](failure-triage.md) for the triage history and [roadmap.md](../roadmap.md)
for the remaining outcomes.

Older handoffs are kept in [status-history.md](status-history.md); they are dated snapshots, not current claims.

*For the full documentation index, see [index.md](index.md).*
