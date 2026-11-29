# Status and resumption

Last updated 2026-11-29 · branch `citewell` · companion to
[roadmap.md](../roadmap.md) and [decisions.md](decisions.md), which hold the plan and the *why*.
This page holds only what a fresh session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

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

See [failure-triage.md](failure-triage.md) for the triage history and [roadmap.md](../roadmap.md)
for the remaining outcomes.

Older handoffs are kept in [status-history.md](status-history.md); they are dated snapshots, not current claims.

*For the full documentation index, see [index.md](index.md).*
