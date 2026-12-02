# Status and resumption

Last updated 2026-12-02 · branch `citewell` · companion to
[roadmap.md](../roadmap.md) and [decisions.md](decisions.md), which hold the plan and the *why*.
This page holds only what a fresh session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Handoff 2026-12-01 (R40/R41 complete; release 2026.12.01.000)

Compaction anchor. Release **`v2026.12.01.000`** is the latest (published 2026-12-01); tag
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

**HIG copy and R10 (2026-12-01).** The file locator now uses its own title; About, Confirm Action,
Merge Items, Quick Copy Site Editor and Publications carry app-owned Fluent titles; the Mendeley
importer label uses U+2026; and the two data-directory messages say CiteWell. These resolve through
`Zotero.CiteWell.getString()` and `citewell.ftl`, not a global override. The desktop entry now has
`GenericName`, `Keywords` and `StartupNotify`, a CiteWell `Comment`, and a valid MIME list. D73
records the documentation boundary: upstream Zotero references stay, app-self references do not.
`uiCopyTest` passes 27/27.

**Data-directory safety (2026-12-01).** Ported upstream `d434694a0`: a data directory inside
the installation directory is refused in the picker and at startup, independently of the
cloud-storage warning preference. `choose(true)` force-quits after a safe replacement, and
`-datadir` unsafe paths alert and quit. New messages live in all eight app-owned `citewell.ftl`
files. `dataDirectoryTest` + `uiCopyTest` pass 44/44; migration logic is unchanged.

**R42 menu planning (2026-12-01).** The bounded global-command slice and the item-menu corrections
are on `test/r42-menu-stability`; they are not a unified policy yet. Tomorrow starts with the
inventory in [r42-menu-unification.md](r42-menu-unification.md): one capability model for item
context commands, a visible/disabled/removed test matrix, then a visual check. Do not add another
one-off menu patch before that inventory.

**R42 implementation (2026-12-02).** The one-off menu patches are gone from the item context
menu. `ZoteroPane._itemMenu` now snapshots the selection, derives facts, memoizes named
capabilities, and resolves one declarative command table with the two-question policy:
**applicability** (structural; false means omit) and **availability** (transient; false means
visible and disabled). `ZoteroPane._itemMenuRenderer` projects that model onto static
`data-item-command` rows, orders them by the registry, generates separators, and leaves
`.zotero-custom-menu-item` plugin entries alone. An async build token prevents a stale selection
from opening.

The first behavior slice is in: Add Note and Add Attachment return; Add to Collection, Retrieve
Metadata, Unrecognize, Reindex, Open File and Show File stay visible disabled when their
precondition fails; Open File now covers a parent's best child; View in Tab/Window is gone from
the item context menu; Remove from Collection is visible disabled for an unremovable child; empty
selections resolve to no commands. The sidebar locate menu is now a small `LocateCommands` table
too: View Online, PubMed, PubMed Central and Library Lookup, followed by the dynamic locate
engines and Manage Lookup Engines. The old mutable `ViewOptions` objects and in-app View in
Tab/Window commands are gone. `zoteroPaneTest` is 110/110, `itemPaneTest` is 74/74 and
`uiCopyTest` is 28/28; the truth-table includes regular items, child PDFs, parents with file
children, linked URLs, empty selections, feeds, multi-select, read-only views and trash. The full suite is not clean. The
runner only adds `-ZoteroAutomatedTest` when `CI=1`; without it the first Publications test also
runs, and with `CI=1` that first test skips but the other three still fail. They open
`publicationsDialog.xhtml`, which reports `Zotero_Publications_Dialog is not defined` and leaves
the wizard uninitialized; the failure then cascades into timeouts. This is outside the menu
change and needs its own triage before it is treated as a product regression. The staging-app
visual check passed for a book and a child PDF attachment; the remaining R42 evidence is a clean
full-suite run.

**Publications dialog fix (2026-12-02).** The My Publications tests were right: the dialog really
was blank. The HIG title work had put `data-l10n-id="dialog-publications-title"` and
`data-l10n-attrs="title"` on the `<window>` root. Fluent then localised the root's text and wiped
its children. The same pattern was present on About, Confirm Action, Merge Items and Quick Copy
Site Editor. App-owned titles now use `Zotero.CiteWell.setWindowTitle(window, key)` from the
existing `Zotero.CiteWell` helper; the root `data-l10n-id` is gone. Publications tests 3/3 pass
(plus the intentionally skipped first one), `uiCopyTest` 28/28. The full suite is **2768/2768**
with `CI=1` and `-r 2`: two UI-focus flakes (browse picker and tag selector) passed on retry, and
the earlier agent-pane flake also passed on the clean rerun.

**Release 2026.12.02.000 (2026-12-02).** Published from `ac1653e02`; tag and repository source
match. This is the R42 menu-unification release plus the app-owned dialog-title fix. The AppImage
is **101 files / 114.93 MiB** squashfs, size `121461240` bytes, SHA-256
`2881c0f5b2576d3007840f5e890302b3bfe023f1096d1cd337f5f4e379b83482`; zsync SHA-1
`5d3321dc2939fd55f96c6b0c42542a4fa12fc0e5`, zsync SHA-256
`4a07e6246abe95b1f4731154a7cfffdaedfe8f1e74e1610595d2f95e4683579c`. `latest` is
`v2026.12.02.000` and `latest/download/CiteWell-x86_64.AppImage.zsync` resolves. Full suite:
**2768/2768** with `CI=1 -r 2`; visual check passed for the book and child-PDF menus. Version is
back to `2026.12.02.SOURCE`; the post-release version commit is `b464891e7`.

**Release 2026.12.01.001 (2026-12-01).** Published from `5c8d4106e`; tag and repository source
match. The AppImage is 101 files / 111.67 MiB squashfs, SHA-256
`d42808872ad7bd354cc45dd83afabb29c2a06d7ab9d14589ae10df33a1f42244`, zsync SHA-1
`af96cb2efe4ce885d9ff1dbc47a3d9f1f672594b`; `latest` and the zsync URL resolve. The release carries
the R42 first slice, attachment preview removal, host-only Open File, disabled inapplicable menu
actions, and parent View Online removal. Targeted gate 208/208; `xtask` 16/16; full 2725 suite not
rerun. Version is back to `2026.12.01.SOURCE`.

**Known failures.** Two entries remain, both documented in
[failure-triage.md](failure-triage.md): the inherited invalid-DOI focus test (a test defect: it
writes `editable-text.value` directly and waits for a `modify` event that never arrives) and the
batch-edit focus flake (passes isolated and `itemPaneTest` 73/73; timed out once in a full run).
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
