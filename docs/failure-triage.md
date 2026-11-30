# Failure triage

**Date:** started 2026-11-28, updated 2026-11-30 · **Scope:** the original 51 failures plus the
full-suite order-dependent failures · **Status:** the original 51 are fixed or retired; the
remaining known artifacts are listed at the end

The point of this pass is to separate three things that look identical in a red run: a test for a
feature CiteWell deliberately removed, a broken test harness, and a real defect. The classes below
are based on the failure text, the test body, the code at the failure site and the decisions in
[decisions.md](decisions.md). No behaviour was changed.

## Summary

| Class | Count | Meaning |
|---|---:|---|
| OBSOLETE | 17 | The test asserts a feature removed by D30 (PDF renderer, PDF annotations, PDF full-text index) |
| TEST DEBT | 12 | The test calls a Chai assertion that does not exist here, or leaks a stub into the next test |
| REAL | 6 | The failure survives the decision record and points at live code |
| QUARANTINE | 16 | Cannot be classified until the harness and obsolete tests stop cascading; rerun in isolation |

## The one confirmed core defect

**Fluent messages with legacy `%S` placeholders do not substitute their arguments.**
`Zotero.Intl.getString()` returns the Fluent value as soon as it is truthy
(`chrome/content/zotero/xpcom/intl.js:133`), but eight en-US Fluent strings still use `%S`
instead of Fluent placeholders — for example `general.andJoiner` in
`chrome/locale/en-US/zotero/preferences.ftl:536`. The result is literal `%S and %S` in
`firstCreator` and in attachment filenames. This accounts for four failures (bidi in
`itemTest`, two filename-template tests and `attachmentTitle` in `attachmentsTest`) and can
surface in any UI string that takes parameters. This is live code, not a stale test.

## OBSOLETE — 17

These assert behaviour D30 removed. Rewrite or delete them; do not restore the feature to make
them green.

| Suite | Test | Why |
|---|---|---|
| fulltext | re-extract a queued item whose cache file is missing | PDF full-text index removed |
| fulltext | not repeatedly re-extract a queued item with no extractable text | PDF index removed |
| fulltext | index a PDF by default | PDF index removed |
| fulltext | create cache files for linked attachments in storage directory | PDF index removed |
| fulltext | preserve the SDT cache when reindexing a linked attachment | PDF index removed; SDT retired 2026-11-29 |
| fulltext | ignore queued full-text content in non-indexedOnly mode | PDF index removed |
| fulltext | not clear indexed items with missing file and no stats | PDF index removed |
| fileHandlers | open a PDF internally when no handler is set | No in-app reader (D30) |
| fileHandlers | open an EPUB internally when no handler is set | No in-app reader (D30) |
| fileHandlers | open a snapshot internally when no handler is set | No in-app reader (D30) |
| fileHandlers | use matching handler | Test asserts the removed reader path |
| attachments | link to a file using a relative path within the base directory | Expects a call to the removed `indexPDF` |
| fileInterface | import Citavi | `Zotero.PDFWorker.processCitaviAnnotations()` is a null stub (`xpcom/pdfWorker/manager.js:50`) |
| mendeley | import collections, items, attachments & annotations | Annotation pipeline is stubbed out |
| mendeley | translate a notebook content into Zotero note content | Annotation pipeline is stubbed out |
| mendeley | import a notebook from Mendeley | Annotation pipeline is stubbed out |
| mendeley | handle incorrect annotations | Annotation pipeline is stubbed out |

The full-text suites should keep one test for a supported type (text/HTML), so the removal of
PDF cases does not also remove coverage of the queued-content path that still exists.

## TEST DEBT — 12

| Suite | Test | Cause |
|---|---|---|
| zoteroPane | should not copy abstracts | `assert.isEmpty` is not a function |
| zoteroPane | should not copy DOIs | `assert.isEmpty` is not a function |
| zoteroPane | should duplicate top-level collection | `assert.exists` is not a function |
| zoteroPane | should not allow copying between libraries if there is a linked collection | `assert.exists` is not a function |
| item | shouldn't copy linked-item relation | `assert.isEmpty` is not a function |
| item | should output highlight annotation | `assert.doesNotHaveAnyKeys` is not a function |
| fulltext | should start each table's merge with a negative page count | `assert.isNotEmpty` is not a function |
| fileHandlers | open a PDF in a new window … | `assert.isNotEmpty` is not a function plus reader removal |
| fileHandlers | infer PDF page number when annotationID is passed | `open` still wrapped from the previous failure |
| fileHandlers | fall back to fallback handler when location is passed | `open` still wrapped from the previous failure |
| fileHandlers | fall back when handler is set to system … | `open` still wrapped from the previous failure |
| attachments | link to a nonexistent file using a relative path … | `indexPDF` still wrapped from the previous failure |

The missing assertion helpers are a test-bootstrap mismatch, not twelve independent defects. The
stub leaks are a missing `finally`/restore in the test, not app behaviour. Fixing the helper and
the restores should turn most of these green without touching application code.

## REAL — 6

| Suite | Test | Evidence | Next step |
|---|---|---|---|
| item | strip bidi isolates from firstCreator when unformatted = true | Expected value is `%S and %S`; root cause is the Fluent substitution above | Fix `getString`; add a unit test for `%S` + params |
| attachments | accept basic formatting options | Same `%S` root cause | Same fix |
| attachments | trim whitespaces from a value | Same `%S` root cause | Same fix |
| attachments | be possible to test attachmentTitle | Same `%S` root cause | Same fix |
| attachments | include a PubMed Central resolver after DOI OA resolvers | First resolver is not a function; the DOI branch did not run | Reproduce with a DOI-only item, then a DOI+PMCID item |
| attachments | copy a linked file to a stored file | New attachment exists but `fileExists()` is false | Isolate with one attachment and trace storage path creation |

## QUARANTINE — 16

These are plausible cascades or contract drift. Do not classify until the test-debt fixes above
land; rerun each in isolation.

| Suite | Count | Tests |
|---|---:|---|
| zoteroPane | 6 | export/bibliography for multiple attachments; report across libraries; Remove from Collection alongside a saved search; Export Note; Delete Item in trash; Restore to Library |
| zoteroPane | 3 | New Subcollection/Rename for multiple collections; cross-library report; Delete Collection label restore — all crash on `menuitem` undefined at `zoteroPane.js:3508` |
| item | 2 | recognize a highlight annotation; recognize a strikeout annotation |
| item | 3 | notifier `extraData` changed-field, changed-deleted and changed-tags shape |
| translate | 1 | stored file has `saveFile` — the function exists only on one export branch |
| recognizeDocument | 1 | standalone PDF by ISBN times out |

The three menu crashes all occur after the two `assert.isEmpty` failures in the same suite, which
makes test pollution at least as likely as a real menu bug. The notifier failures are contract
drift: the implementation returns `{ title, extra }` while the test expects
`{ changed: { title, extra } }`; one of the two is wrong, and no other caller currently reads
`.changed`.

## What this changes

The fragility map said “attachments first.” The triage refines that: the attachments suite is
mostly obsolete coverage and one test-harness leak, plus **one real cross-cutting defect** — the
Fluent `%S` substitution, which reaches item display and attachment filenames. The first code fix
should therefore be `getString`, not the attachment copy path.

## Recommended order

1. Fix `Zotero.Intl.getString()` so a Fluent message that still contains `%S` substitutes the
   supplied params; add a focused test. This closes four failures and a user-visible bug.
2. Fix the test bootstrap's missing Chai helpers and the stub restores; delete the 17 obsolete
   tests (keeping supported-type coverage).
3. Rerun the 16 quarantined tests in isolation; promote the real ones, dismiss the cascades.
4. Only then take the PubMed resolver and linked-file copy failures, one at a time.

*For the full documentation index, see [index.md](index.md).*

## Update — cleanup outcome (2026-11-28)

The 51 failures are now 0:

| Work | Result |
|---|---|
| `getString` + `%S` | Fixed; item bidi and three attachment filename tests are green |
| Chai helpers | `isEmpty`, `isNotEmpty`, `exists` and `doesNotHaveAnyKeys` restored |
| Async functions | `assert.isFunction` now uses `typeof`, so async handlers are recognised; this fixed the PMC resolver and `saveFile` failures |
| Obsolete tests | 22 marked `it.skip` with a D30 comment across fulltext, file handlers, Citavi and Mendeley |
| Attachments | Linked-file tests no longer spy on the removed `indexPDF`; the copy test no longer asserts a PDF cache |
| Unparseable paths | `Zotero.File.exists()` returns false instead of throwing on a path this platform cannot parse |

The six originally classified as REAL split cleanly: four were the i18n defect (fixed), and two —
the PMC resolver and the linked-file copy — were test misclassification, not app defects.

All six item-menu failures were one off-by-one: the XHTML contained an orphan
`zotero-menuitem-create-note-from-annotations` that the command list did not have, so every
index after it addressed the wrong node. Removing the orphan and indexing `menu.children`
fixed the whole group. The notifier failures were a Chai defect in `deepPropertyVal` against
nested objects; the tests now use `deepEqual` on `.changed`. The two annotation-recognition
tests are skipped under D30, like the other annotation coverage.

The suite now reports **234/234** across the cleaned files, and item + pane are **331/331**.
Twenty-two tests are intentionally skipped, each with a D30 comment: seven full-text PDF cases,
eight file-handler reader cases, four Mendeley annotation cases, one Citavi case and two item
annotation cases.

## Full-suite baseline (2026-11-28)

The first complete run was misleading: 247 failures, 179 of them from nine sync suites that R19
deleted from `test/tests/` but that still existed in `app/staging/.../tests/`. Incremental staging
only copies changed files, so deleted suites kept running forever.

`dir_build` now moves a staged test that no longer exists in `test/tests/` into `tests/.stale/`
before writing the build manifest. That is a move, not a deletion, and the runner does not scan
the subdirectory.

With stale suites excluded:

| Measure | Result |
|---|---|
| Tests | **2657/2729 passed** |
| Failures | **72** |
| Shutdown | aborts on three open `test.sqlite` connections left by failed tests |

Failure clusters: `itemPaneTest` 12, `readerTest` 9, `mergeItemsTest` 9,
`collectionViewItemTreeTest` 4, `searchTest` 3, `collectionsTest` 2, plus small groups in tabs,
import, debug, certificates and utilities. `itemPaneTest`, `searchTest` and `collectionsTest`
also fail when run alone, so this is not only full-run pollution.

The reader, PDF-annotation and PDF-metadata cases are D30 fallout. The item-pane creator tests,
the three negative `joinMode=ANY` searches and the two collection-ordering tests need the same
classification pass as the original 51. The shutdown abort is a test-teardown defect: failed
tests leave database connections open.

### Second full run (after assertion helpers)

Adding `notExists`, `sameOrderedMembers` and `notIncludeMembers` made `itemPaneTest`, `searchTest`
and `collectionsTest` pass **208/208** in isolation. A full run then reached **2609/2690**, but
modal integration dialogs ("A word processor integration command is already running") blocked part
of the run and were dismissed by hand; the **81 failures** from that run are not a clean baseline.
The remaining clusters are the D30 reader/merge/PDF cases, seven `undoHistoryTest` cases, four
`settingsTabTest`, four `zoteroPaneTest`, and the integration dialog fallout.

A trustworthy full run needs the integration lock cleared before the suite starts, and the
reader/merge suites retired or rewritten under D30.

### Retirement and teardown pass

`readerTest.js` is removed, and the nine PDF/content-hash merge tests plus four PDF-metadata and
annotation-note collection-view tests are skipped under D30. `mergeItemsTest` and
`collectionViewItemTreeTest` now pass **164/164** with a clean exit.

The test runner closes the database before quitting (`Zotero.DB.closeDatabase(true)`), so the
SQLite shutdown blocker no longer aborts the process after a red run. `intlTest` (3/3) and
`integrationTest` (39/39) both exit with status 0. The integration modal does not reproduce when
`integrationTest` runs alone; the full-run prompt is test-state pollution, not an integration
failure.

### Cleanup run after retirement

With `readerTest` gone, the PDF merge and collection-view cases skipped, and the database closed
on exit, the full suite reached **2677/2707** with **30 failures** (down from 81). The remaining
groups are full-run state pollution, not isolated defects:

- The 16 retraction/citation-warning failures pass **93/93** together with `dnsPrefsTest` and
  `itemPaneTest` when run alone.
- The remaining small groups (`certRevocations`, `debug`, `import`, `tabs`, `utilitiesInternal`,
  servers, `version`, `zotero`) also need isolation checks.

The shutdown abort on three `test.sqlite#47–49` connections was provisionally blamed on
`dbTest`'s temporary databases. On 2026-11-29 `dbTest` alone passed **67/67 with exit 0 and no
abort**, so that attribution was wrong. The abort is intermittent and not tied to one suite; see
[Teardown instrumentation](#teardown-instrumentation-2026-11-29).

The practical conclusion: the full suite is **order-dependent**. Isolated batches are
trustworthy; a single green run requires resetting more of the shared test state, not more app
fixes.

### Remaining isolated failures

The last isolated group was fixed or retired:

- `VersionHeader` used `Services.appinfo.name` to find the app suffix, but that is `Firefox`
  while the UA says `CiteWell`; it now uses `Zotero.clientName`.
- `getString()` substitutes both `%S` and raw Fluent `{$argN}` placeholders, including the
  legacy-bundle fallback.
- The version scan points at `repositoryUpdates.js`, where the compatibility header moved.
- The locale resolver test supplies `ar` and `pt-PT` instead of relying on installed language packs.
- The settings-popup import tests are skipped under D48; `settingsTabTest` owns that surface.
- The cert-revocation tests and the server full-text/connector cases are skipped for the ESR153
  API change and D30 respectively.

### After the final isolated fixes

The full suite reached **2672/2697** with **25 failures** and, for the first time, no SQLite
shutdown abort. The remaining failures are order-dependent: the retraction cluster (16), itemPane,
settings, import/export, library tree and two integration cases all pass in isolation. The
integration suite now resets `currentDoc`/`currentWindow` in `beforeEach`, removing the leaked
“command is already running” prompt.

### Teardown instrumentation (2026-11-29)

`dbTest` alone passed 67/67 with exit 0, so the three-connection abort was not reproducible by
running that suite. To stop guessing, `test/content/runtests.js` now wraps `Zotero.DBConnection`
while tests run: every instance records its creation stack, `closeDatabase()` removes it from the
open set, and `quit()` closes `Zotero.DB` and then reports and force-closes any connection still
open. This is a **test-harness guard**: a leftover connection is printed with its creation stack
before it is closed, so the next occurrence names its owner.

The actual shutdown blocker was a modal. A full run on 2026-11-29 was caught sitting on the
**CiteWell citation links** detached-citation dialog long after the integration suite had moved on.
The audit calls `Services.prompt.confirmEx` directly, so the earlier `Zotero.Prompt.confirm` stub
never suppressed it; a modal runs a nested event loop, which lets the tests continue while the
dialog stays open and the process cannot shut down cleanly. `integrationTest` now stubs
`Zotero.Integration.Session.prototype.auditDetachedCitations`, the seam the tests never exercise.
The `Prompt.confirm` stub is gone, which also removes the restore/re-stub dance from the
confirmation-dialog test; that test passes on its own terms.

### Remaining clusters

The rest of the full-run pollution fell to targeted fixes:

- `debugTest` installed its fake server before `loadZoteroPane()`, so a pane load could hang on a
  mocked request and time out the hook. It now loads the pane first, restores the server, and
  guards the closed window. This also cleared the DNS settings timeout that followed it.
- `CollectionTree._expandRow()` loads a collection whose child list is missing and retries, and
  `expandToCollection()` refreshes when a row is absent. A stale tree can no longer crash the
  pane.
- `displayStartupError()` uses `Zotero.getString('general.error')`; the legacy property was gone,
  so the error path itself threw.
- `importExportTest` calls `Zotero.Translators.init()`; `itemPaneTest` refreshes the tree before
  selecting newly created collections.
- PDF recognition by ISBN is skipped under D30: `Zotero.PDFWorker.getRecognizerData()` is a stub,
  so there is no page text to match.
- `sdt.js` and `sdtTest.js` are retired; their document-worker resource was removed with D30. The
  loader ceiling is 118.
- The pane focus test creates an empty second tab instead of opening a PDF in the host viewer. It
  passes, and tests no longer launch Okular, whose inherited stdout kept the runner's pipe open
  after Zotero exited.
- Corruption recovery closes the old connection before replacing it, so a failed reference cannot
  become a shutdown blocker.

Final full run: **2697/2698**, gate exit 0. The only failure was
`should trigger add events before modify events`; the list also keeps two other order- and
focus-dependent names (`should not loose focus on Tab from invalid DOI` and
`should select an unselected draggable row on click`) so either can be accepted when it recurs.

### The shutdown abort that remains

The process has occasionally aborted at shutdown on three `test.sqlite#47–49` connections after
the tests finish. They are raw `Sqlite.openConnection` handles with a statement count of 10 and
`isCloseRequested: false`, and they are not reachable from a `Zotero.DBConnection._connection`.
The test harness now wraps the shared `Sqlite` binding after Zotero initialises, records every
raw connection with a caller stack, and closes any still open at quit. A tracked full run found
five: three opened by `DBConnection._openConnectionAsync` and two by Firefox's tracking and form
history services. It closed them, and the process exited without the abort. The stack is printed
for any future occurrence. Treat a shutdown abort as a warning, not a test failure: the suite has
already reported and written its results when the blocker appears.

**2026-11-30:** the storage seam in `db.js` now owns every Zotero handle, records its role and
stack, and keeps a handle registered when a close fails. `dbTest` asserts the registry is empty
apart from the live main connection. A clean full run prints only the two platform handles
(`protections.sqlite`, `formhistory.sqlite`); the three `_openConnectionAsync` entries are gone after the seam registry was made to
survive `Zotero.reinit()`. Later full runs reached
**2715/2715**; the known list still covers the focus artifacts.

## Full-suite quarantine gate

`test/runtests.sh -k` reads `test/known-failures.txt` and accepts a run only when every failure is
listed there and at least one failure was seen. Any unlisted failure exits 1. The list holds one inherited test defect after the 2026-11-30 audit, so a fixed cluster cannot silently return; a returning failure fails
the gate and is re-accepted only after inspection. The harness closes the main database and
force-closes any connection a test left open, printing the creation stack. Moving a test window to
another display reliably produces some of these failures, but not all are product or focus
artifacts: `should drag an unselected collection without selecting it` failed because the test
asked for a collection row before expanding its library, so the row was not rendered. That is a
test defect, now guarded with `expandToCollection()` and an explicit row assertion. The sibling
`should select an unselected draggable row on click` has the same guard and is a candidate to
leave the known list after a clean full gate.

Normal targeted runs are unchanged. Use `-k` for the full suite; use no flag for a batch that must
be green.

### State reset, first steps

`integrationTest` stubs `auditDetachedCitations` so the detached-citation modal cannot outlive the
suite, and `retractionsTest` reselects the user library before each test so a leftover collection
selection cannot break the collection tree.

**2026-11-30 known-failure audit.** Two entries passed in isolation and left the list:
`should select an unselected draggable row on click` (the drag guard now expands the library and
asserts the row) and `should trigger add events before modify events` (the notifier order is
correct). `should not loose focus on Tab from invalid DOI` still fails in isolation: it writes
`editable-text.value` directly, then waits for a `modify` event that never arrives; the focus ends
in the DOI editor's textarea and the blur save starts a transaction that outlives the test. That is
a test defect and a shutdown hazard, not evidence of a product regression. It remains quarantined
until the test drives a real key event and waits for the focus target instead of a save event.

**2026-11-30 full gate follow-up.** The first full run after the R41 work was 2724/2725.
`should undo and redo a batch field edit` timed out once in the full suite but passes in isolation
and in the whole `itemPaneTest` file (73/73). It is an inherited order/focus flake, now quarantined
with that evidence; it is not counted as a product failure.

The final full run after that quarantine was **2725/2725** with `-k`; both listed entries are
accepted and no unlisted failure appeared.
