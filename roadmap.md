# CiteWell roadmap

Direction, not a ticket list. Items are outcomes with an exit criterion; granular tasks belong
in GitHub Issues. CiteWell is a citation catalogue (D28), not a Zotero feature-parity project;
upstream merges are not roadmap items.

## Now

| ID | Outcome | Why now | Exit criterion |
|---|---|---|---|
| R6 | UI behaviour spec and implementation | Behaviour changes need written intent and a test per change, not a patch pile | Each change has a decision record and a passing test |

## Done

Completed outcomes, kept for context.

| ID | Outcome | Evidence |
|---|---|---|
| R8 | Update channel decision: no Mozilla channel; the AppImage updates itself ([packaging.md](docs/packaging.md#updates)) | **Done 2026-11-25.** `[AppUpdate]` removed, `app.update.auto=false`, manual/details point at our releases, Check for Updates tells the truth and offers the releases page instead of the Mozilla wizard (D53). The in-app self-updater followed as R11/R21 and is now verified end to end |
| R11 | Distribution decision: publish Linux builds or stay source-only | **Done 2026-11-26.** Published on GitHub releases since 2026-11-26; the [releases page](https://github.com/EricBright/CiteWell/releases) is the version ledger. The repository at each tag is the AGPL source offer, and verification is SHA-256 over TLS rather than a signature (D58). The self-updater was validated end to end from an old build (D60 amendment) |
| R15 | Rust build toolchain: delete unnecessary Node steps first, then replace Babel/Sass as needed (D41) | **Done 2026-11-23.** The build is Node-free: Babel deleted, Browserify/`url`/Sinon resolved, Sass compiled by grass, the runner ported to `xtask build` (D42–D46), and D47 retired the connector tree's last npm tree. Bundles built this way pass the same tests. React/React DOM replacement is explicitly outside R15 |
| R17 | Connector rebrand | Retired with the connector tree (R34); Zotero's official connector keeps its own branding |
| R19 | Remove the online-sync and file-sync subsystems, leaving `LibrarySettings` and `RepositoryUpdates` ([plan](docs/r19-sync-removal.md)) | **Done 2026-11-28.** Release `v2026.11.28.000`: 15,226 lines and twelve suites removed, engine and storage deleted, UI and streamer trimmed, `syncedSettings` renamed, `sync.*` strings pruned; `schemaTest` 25/25 and the touched suites green; no user-visible change |
| R21 | Update metadata: SHA-256 checksums and `.zsync` files beside the AppImage | **Done 2026-11-26.** Every release publishes the AppImage, `.zsync` and `.sha256`; `xtask appimage` embeds and proves `.upd_info`, and Gear Lever parses it, resolves the repository and reports no updates when the installed file is current. The in-app updater downloads, verifies and installs the published bytes (D58, D60) |
| R22 | Agent interface | **Done.** `tools/cli` provides the CLI and MCP server over `/agent/v2`: 21 verbs and 20 MCP tools, content etags with required `ifMatch`, durable `requestId` creates, outcome-unknown errors, and durable long-operation jobs with `job.status`/`job.cancel`/`job.wait` |
| R24 | Import/merge a Zotero library without touching it (D24, [docs/import.md](docs/import.md)) | Acceptance 2026-11-25: the canonical 1,771-item library merged into a non-empty one as 946 items, 589 attachments, 83 notes, 53 collections and 1 saved search, 0 skipped, 153 fileless rows reported, source checksum unchanged, 38.1 s; two data-loss defects found and fixed (same-title children, checkpoint cadence); `importTest.js` 18/18; the interrupted-merge hazard was closed the same day (refuse a changed source, database restore, D52), `importTest.js` 19/19 |
| R30 | Dependency freeze guard | `tools/repo-guard` rejects package/lock changes; `.npmrc` is fail-closed (D32) |
| R32 | LibreOffice feature parity: six menu actions, field-based citations, bibliography ([plan](docs/libreoffice-parity.md)) | **Done 2026-11-22.** M5 passed: add/edit citation, refresh, unlink, bibliography, Add Note and table fields survive save and reopen; AppImage rebuilt; add-only install available on request. Known gaps, tracked in the plan: the citation explorer and the undo/save listener are not ported, and the interactive Unlink confirmation still needs a manual check |
| R34 | In-app Browse tab; the Firefox connector and the AMO dance retired (D47) | Browse saves via translator detection (2a), multi-item picker (2b), PDF capture; Docs runs through Zotero's official connector, tested against the app's `23119` listener (`server_connectorIntegrationTest.js`); the Docs gate explains both states; `connectors/` and `tools/rsvg-shim` in Trash, `xtask connectors` gone, no AMO listing |
| R35 | Settings as a main-window tab (D48) | `openPreferences()` routes to the settings tab and opens no `zotero:pref` window (asserted in settingsTabTest); Ctrl+, opens it; the DNS pane deep-links inside the frame; visual verification 2026-11-25; 19/19 tests |
| R36 | Browse exposure bounded: state disposed, permissions default-deny, ESR tripwire (D49) | Evidence: reserved context 20260 cleared at startup/shutdown (cookie + clearData tests); soft HTTPS with fallback; permission prefs at block; weekly CI issue-only ESR check; 39/39 browse tests |
| R37 | DNS settings item: Cloudflare malware-blocking pair by default (D50) | Settings → DNS pane; `Zotero.DNS` applies `MODE_TRRONLY` to `https://1.1.1.2/dns-query` at startup with no first-run prompt; the system option round-trips; dnsPrefsTest 4/4 |
| R38 | Content blocking decision: no in-app blocker (D51) | Evidence: [docs/ublock-spike.md](docs/ublock-spike.md); signed uBO and minimal MV2 both fail ERROR_CORRUPT_FILE; classifier has no list data; owner approved; loader stays closed |
| R39 | Data-layer hardening: connection ownership, fault-injected atomicity, non-FK invariant checks ([plan](docs/data-hardening.md)) | **Done 2026-11-30.** One storage seam in `db.js`; `DBFault` covers item save/delete, collection delete, tag rename, merge and attachment import; `CatalogueIntegrity` catches planted corruption. `dbTest` 81/81, `agentTest` 20/20, `dbTest`+`schemaTest` 106/106 |
| R40 | Agent write retries: request idempotency and conflict semantics | **Done 2026-11-30.** `/agent/v2`; `item.get` content etag, required `ifMatch`, 409 on real conflict and 200 no-op on an exact retry; schema 132 `agentRequests` with `requestId` bound to a payload hash. Retried creates return the original object; concurrent updates fail explicitly. `agentTest` covers missing/stale/exact/concurrent cases |
| R41 | Long agent operations as durable jobs | **Done 2026-11-30.** Schema 133 `agentJobs`; `translate.save`, `item.addNote`, `item.attachFile` and `item.attachURL` return a job for a `requestId`; `job.status`/`job.cancel`/`job.wait`; a restart marks unfinished jobs `interrupted`. Final full gate 2725/2725 |
| R7 | Localisation strategy for user-visible strings | **Done 2026-12-01.** D72 puts app-owned strings in per-locale `citewell.ftl`, loaded beside the upstream Fluent files. Pane labels may use `l10nId` with `rawLabel` as the English fallback; the first string is the Maintenance pane in all eight locales. Upstream locale files are untouched. `validate-settings`, `uiCopyTest` and `preferences_advancedTest` enforce the path |
| R10 | User-facing documentation rename | **Done 2026-12-01.** D73 draws the line at app-self versus upstream references. The user-facing docs were audited; no remaining passage calls CiteWell "Zotero" or treats Zotero's settings/support/releases as ours. The desktop `Comment` is now "Citation catalogue for Linux", and `uiCopyTest` pins the desktop metadata |
| R42 | Menu stability: shared commands stay visible, unavailable actions are disabled ([plan](docs/r42-menu-unification.md)) | **Done 2026-12-02.** One snapshot/capability/command model for the item context menu and sidebar locate menu; truth-table, DOM, runtime and visual checks passed; full suite 2768/2768 with `CI=1 -r 2` | Switching library, note, settings and browse tabs leaves shared commands visible; unavailable actions are disabled; the R42 command matrix and runtime menu tests pass |
| R43 | Keyboard and accessibility pass: shortcuts, access keys, focus, Orca ([plan](docs/r43-keyboard-accessibility.md)) | **Done 2026-12-03; merged.** Phase 1 (KDE profile, full-sequence registry/editor, final key map), Phase 2 (native F10/Alt menubar, focus marker, empty-library trap, dialog focus, Settings access key), the top-level access-key audit and the browser/menu context matrix are implemented. A forced high-contrast screenshot and optional high-frequency menu keys remain; the full Orca checklist is deferred |
| R44 | Row-shading visual experiment | **Done 2026-12-05.** The list already carries the `_item-tree.scss` `odd`/`even` row stripe. Light and dark captures show it is legible and does not compete with selection; keep it and record the HIG item as resolved |
| R12 | Test coverage for the changed behaviour | **Done 2026-12-06.** Strict full suite **2799/2799**; `known-failures.txt` is empty; the invalid-DOI test is isolated; the batch-edit entry is retired; `protocolHandlerTest` is 4/4 with failing-before tests for both error paths. No random-order audit; the strict suite is the standing guard |
| R47 | Agent writes are undoable in one step where the write is transactional ([D80](docs/decisions.md)) | **Done 2026-12-17.** Item/collection creation, item updates, collection membership, Markdown notes and file/URL attachments (including job forms) produce one **Agent changes** undo step; new rows move to trash; `translate.save` is excluded and row-level file limits are documented; focused 88/88, full gate 2825/2825 |
| R48 | Backport the 11.0 typed Original Date field contract onto the 10.0 engine ([D81](docs/decisions.md)) | **Done 2026-12-23.** Global schema v48; one-time multipart migration with `Zotero.Date.init()` ordering, existing backup/transaction and no DDL; `ItemFields.isDate()` resolves base-mapped `priorityDate`; upstream date search and saved-search text operators; local API exposes v48/header; item-pane date rows/tooltips and the Original Date relative-date exception use the same classifier; connector/translator/LibreOffice wire formats unchanged; D59 compatibility claim `11.0.0`. Full gate `20261223T230820Z-full` **2837/2837**; focused data 407/407, itemPane 76/76, translator/connector/fixtures 136/136 |

## Next

Nothing queued. R6 is the active outcome; R45 is the next HIG decision.

## Later

| ID | Outcome | Why later | Exit criterion |
|---|---|---|---|
| R16 | Rust services: sidecars or WASM for a first real workload | Needs S3 groundwork in [docs/rust.md](docs/rust.md) | One service runs in production behind a versioned protocol |
| R20 | Obsidian/Markdown export: one-way first, design in [docs/export.md](docs/export.md) | Portability without giving up SQLite; becomes mostly a copy of the `.md` attachments | 10k-item export under a minute, vault opens with working links, second run changes nothing |
| R31 | Translator safeguards without freezing updates (D33) | **Parked 2026-11-22 by owner**: Zotero's translator integration risk is accepted for now; revisit only if the threat model changes | Updates install/roll back; Firefox and Google Docs insertion tested; permissions/sandbox documented |
| R33 | Numeric-style citation renumbering: measure and batch field updates | Correctness first; numbered styles are inherently O(k) per insertion and no numeric batching exists yet; benchmark before optimising | 200-citation insertion in the middle stays under 1 s and 500 under 3 s; only changed fields are rewritten |
| R45 | Config Editor and Memory Info troubleshooting decision | They remain in Maintenance after D71; HIG's simple-by-default rule says developer tooling should not be ordinary settings | Decide visible, source-build-only, or separate troubleshooting surface; record the decision |
| R46 | Security-patch intake carried through once, under the rule in D79 | The decision exists and the tripwire now runs; its issue path has not yet been exercised by a real ESR release | One tripwire issue is closed by the release that ships the patched ESR, and the procedure in [docs/sync.md](docs/sync.md) reflects the rule |

**R46 progress (2026-12-14).** The tripwire's only scheduled run (2026-11-30) failed before
comparing: it looked for downloaded xulrunner tarballs, which a CI checkout does not have. The
workflow now reads `GECKO_VERSION_LINUX` from `app/config.sh` and strips Mozilla's `esr` suffix.
A manual dispatch succeeded (run `49331302629`: `pinned=153.9.0 latest=153.9.0 newer=no`), so no
issue was expected. The issue-opening branch still awaits a real newer ESR, and a fork schedule
may need re-enabling.

## Not doing

| Item | Reason |
|---|---|
| Embedding a PDF viewer, PDF annotation tools, or PDF full-text search | D30: the host owns PDFs; the renderer is the largest inherited attack surface |
| An in-app note editor, Markdown renderer, or HTML note storage | D29: notes are `.md` files edited by the host; no second document model |
| Loading arbitrary third-party plugins in shipped builds | D31/D51: the loader stays closed by default; only a first-party-vetted security extension (uBlock Origin candidate) may be preloaded or offered, and only after its spike passes |
| Submitting a Firefox add-on to AMO, or shipping a connector XPI as the primary path | D47: the connector folds into an in-app browsing tab; no listing, signing or review cycle |
| Adding npm packages, vendoring the note editor, or updating the lockfile | D32: npm is retired; no new dependency tree |
| Adding Rust crates or a second toolchain without owner approval | D32: std-only by default; ask first |
| Tracking upstream merges or Zotero feature parity | D28: CiteWell is a new application; `zotero/zotero` is reference only |
| Porting removed reader/editor/plugin code to Rust | The features are gone; upstream has the source if ever needed again |
| Renaming `chrome://zotero/…`, the `Zotero.*` namespace, `APP_ID`, or the sync protocol | Breaks plugins, data directories, and sync for no user-visible gain; see [docs/naming.md](docs/naming.md) |
| Shipping a build under the Zotero name or logo | Trademark; the rename is not optional, see [NOTICE](NOTICE) |
| Sending CiteWell bugs to Zotero's forums | Misdirects upstream maintainers; CiteWell issues belong here |
| Replacing SQLite with a file-based store | A data-layer rewrite with real data-loss risk; [docs/export.md](docs/export.md) gets the portability without it |
| Upstreaming CiteWell branding to `zotero/zotero` | Not wanted upstream, and it would make every merge a negotiation |

*For the full documentation index, see [docs/index.md](docs/index.md).*
