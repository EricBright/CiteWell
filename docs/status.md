# Status and resumption

Last updated 2026-11-30 · branch `citewell` · companion to
[roadmap.md](../roadmap.md) and [decisions.md](decisions.md), which hold the plan and the *why*.
This page holds only what a fresh session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Handoff 2026-11-30 (data-layer Phase 1: connection ownership)

Compaction anchor. Release **`v2026.11.29.000`** is still the latest; `version` is
`2026.11.29.SOURCE`. Commits today: `19e18e93f` (plan), `0c7aebca9` (upstream row fix),
`b784c1c04` (ownership seam), plus the handoff commit. Pushed to `origin/citewell`.

**The plan changed before the code.** The MCP bridge is now a first-class caller in
[data-hardening.md](data-hardening.md): `verbs.json` will declare `writesLibrary`, `atomic`,
`idempotent` and an optional `partial` sentence; `validate-agent` will require them; Phase 2
fault-tests one verb through `/agent/v2`; the CLI may not link SQLite. The plan records why a
blanket `dispatch()` transaction would deadlock — `executeTransaction()` waits rather than nests,
and `saveTx()` always starts one. R40 owns request idempotency and conflict semantics.
[agent.md](agent.md) now says the CLI times out at 30 seconds, not 60, and warns that a timeout is
not a rollback.

**Upstream.** `bc780b61` + `6ec545a3` ported with the upstream test: a new item already at row 0
no longer duplicates its row and stays selected. The test was red with the old truthiness check
(`expected 2 to equal 1`) and green after.

**Phase 1 exit met, with one diagnostic residue.** [`db.js`](../chrome/content/zotero/xpcom/db.js)
has one seam: `_openStorageConnection(options, role)` and `_closeStorageConnection(connection)`.
Roles are `main` (library plus attached `ftindex`), `external` (library/Mendeley import sources)
and `auxiliary` (integrity, WAL and reindex copies). The registry records role, name, path and
creation stack; recovery closes and unregisters before replacing; a close that fails stays
registered rather than being forgotten. `validate-plumbing` requires exactly one raw open in
`db.js` and none elsewhere. `dbTest` asserts no handle is open apart from the live main connection.

Proven red/green: deleting one `finally` close made `dbTest` 67/68 and named `auxiliary test`;
restoring it returned 67/67. A planted `Sqlite.openConnection` outside `db.js` failed the guard.
The harness's `TrackedDBConnection` is gone; its raw fallback labels platform handles by
identifier (`protections.sqlite`, `formhistory.sqlite`), closes them, and skips handles SQLite has
already closed.

**Test state.** Full `-k` runs across Phase 1 and Phase 2 completed without a shutdown abort; the
latest is **2715/2715**. Two earlier runs reached 2699/2699. Moving a test window to another
display is what produces the focus failures, so run the full suite on one display. The seam
registry is now persistent across `Zotero.reinit()` and `Zotero.shutdown()` closes every handle it
still owns, so the three `test.sqlite#47–49` leaks are gone. The only quit output is Firefox's
two platform handles (`protections.sqlite`, `formhistory.sqlite`), which the harness closes.

**Phase 2's first slice is implemented.** The transaction audit in
[data-hardening.md](data-hardening.md) records one transaction for item save, item/collection
delete, tag rename, merge and attachment save, and per-item transactions for import and
`translate.save`. The fault harness is `DBFault` in [`support.js`](../test/content/support.js):
it throws on the Nth statement or the Nth write inside a transaction, and again after commit.
`dbTest` has item-save, collection-delete, tag-rename, merge and attachment-import tests on both
sides plus four planted-corruption tests for `CatalogueIntegrity`, **81/81**. `agentTest` drives `item.create` through the endpoint
with a write fault and asserts a 500 with no row, and returns created items plus failures for a
partial `translate.save`, **13/13**. `verbs.json` declares
`writesLibrary`/`atomic`/`idempotent` (and `partial` for non-atomic writers); `validate-agent`
enforces it and has unit tests; MCP tools expose `idempotentHint`.

**R40 and R41 first slice are in.** The agent bridge is `/agent/v2`: `item.get` returns a content
etag, `item.update` requires `ifMatch` (409 on a real conflict, 200 no-op on an exact retry), and
the CLI/MCP report **outcome unknown** after a lost reply instead of a false failure.
`item.create`/`collection.create` take a durable `requestId` (schema 132, `agentRequests`).
Long writes (`translate.save`, `item.addNote`, `item.attachFile`, `item.attachURL`) return a job
when given `requestId` (schema 133, `agentJobs`), polled through `job.status`; `job.cancel`
handles queued work, `job.wait` waits briefly, and a restart marks unfinished jobs `interrupted`. `agentTest` is **20/20**; CLI tests 10/10;
dbTest+schemaTest **106/106**. The known-failure audit removed the draggable-row and notifier-order
entries; only the inherited invalid-DOI focus test remains, recorded as a test defect in
[failure-triage.md](failure-triage.md).

**Next, in order.**

1. **Leave the full gate for last.** The last full run was 2714/2716 before the two drag tests
   were guarded; the failure was a test defect (a row fetched before its library was expanded),
   and `libraryTreeTest` is 9/9 targeted. Run once on one display at the end, then remove the
   known entry `should select an unselected draggable row on click` if it is green.
2. Audit the remaining known failures as inherited tests, not blanket focus artifacts:
   `should not loose focus on Tab from invalid DOI` and `should trigger add events before modify
   events`.
3. Phase 3's duplicate-note fix is in (`importTest` 23/23); a real SIGKILL rerun after the token
   fix is optional evidence, not required for the fix. No permanent SIGKILL harness.
4. Screenshots and README polish.

See [failure-triage.md](failure-triage.md) for the triage history and [roadmap.md](../roadmap.md)
for the remaining outcomes.

Older handoffs are kept in [status-history.md](status-history.md); they are dated snapshots, not current claims.

*For the full documentation index, see [index.md](index.md).*
