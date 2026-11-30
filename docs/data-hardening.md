# Data-layer hardening

**Status:** Phase 1 implemented 2026-11-30; Phase 2's first slice and the tag/merge/attachment
scenarios are implemented. The shutdown seam now closes every registered handle across a reinit,
so the three `test.sqlite` leaks are gone. Import's per-item checkpoint contract is documented
but not fault-tested. This page is the plan, not a record of shipped behaviour.

## Why

The failures found on 2026-11-28/29 were not ordinary SQL mistakes. They were lifecycle and
state-boundary failures: corruption recovery replaced a connection without closing the old one,
tests left raw SQLite handles open, and a stale collection-tree row crashed a virtual-collection
toggle. The database itself is well defended — foreign keys are on, WAL is on, writes are
serialised by `executeTransaction()`, and `save()` refuses to run silently outside a transaction —
but ownership, atomicity and invariants are still proven by convention and by tests that happen to
exercise the happy path.

The goal is to make three things test-proven rather than assumed:

1. every SQLite connection has an owner and is closed;
2. an interrupted mutation is either fully applied or fully absent;
3. invariants SQLite cannot express are checked, not presumed.

## What already exists

- One library database (`zotero.sqlite`), with the full-text index attached as `ftindex`, and the
  connection manager [`db.js`](../chrome/content/zotero/xpcom/db.js).
- Foreign keys, WAL, parameterised queries, prepared-statement caching.
- `executeTransaction()` serialises writers; `saveTx()`/`eraseTx()` and `requireTransaction()`
  make the transaction requirement explicit.
- The test harness already tracks `DBConnection` instances and raw connections opened through the
  shared `Sqlite` binding, prints creation stacks, and closes leftovers at quit.

This plan does not replace any of that. It gives the existing machinery one owner, one assertion
layer and failing tests.

## Agent and MCP surface

The agent layer is a caller of the same gatekeeper, not a second write path. `citewell mcp` is a
stdio adapter in `tools/cli`; it has no SQLite client, and every tool becomes one `POST /agent/v1`
inside the running app. The endpoint's handlers call `item.saveTx()`,
`Zotero.DB.executeTransaction()` and the normal object layer, so the connection seam and the
transaction rules cover agents by construction. Phase 1 changes nothing for the agent.

"Covered by the same code" is not "proven by the same test", though. Three gaps are closed here:

- **Declared contract.** Every verb that writes the library declares `writesLibrary`, `atomic` and
  `idempotent` in `resource/agent/verbs.json`; `validate-agent` rejects a library writer that
  omits them. `atomic` means the database effects are one transaction and the verb intends no
  filesystem side effect. `idempotent` means calling twice with the same params leaves the same
  state. A non-atomic verb also carries a `partial` sentence naming the states a caller can find.
- **Proof at the boundary.** Phase 2 runs at least one fault scenario through `POST /agent/v1`,
  not only through the object layer, so the dispatcher cannot turn a partial write into a `200`
  or swallow an error.
- **No second gatekeeper.** `validate-dependencies` fails if the CLI links a SQLite crate. The
  MCP adapter stays transport-only even as it grows.

The transport does **not** get a blanket transaction wrapper. `executeTransaction()` waits for the
current transaction rather than nesting ([`db.js`](../chrome/content/zotero/xpcom/db.js)), and
`saveTx()` always starts one ([`dataObject.js`](../chrome/content/zotero/xpcom/data/dataObject.js));
wrapping `dispatch()` would make every handler wait 30 seconds and fail. Making the wrapper work
would require every handler to call `save()` under one owner — a larger refactor than the contract
is worth. Per-verb declaration plus a fault test is the cheap, honest shape, and this paragraph
exists so a future contributor does not "fix" it into a deadlock.

Agent-specific hazards that are **not** storage bugs stay out of this plan and get their own
roadmap item: a retried `item.create` or `translate.save` can duplicate work, and two agents
editing one item have no conflict detection (commits are serialised, read-modify-write is not).
The plan records them; R40 owns them.

## Plan

### Phase 1 — Connection ownership

**Home:** [`db.js`](../chrome/content/zotero/xpcom/db.js).

Add a private `_openStorageConnection(options)` / `_closeStorageConnection(connection)` pair and
route every raw open of the **main storage connection** through it: the initial open, integrity
checks, WAL conversion, reindexing, recovery replacements and the backup check. The full-text
index is attached to that connection, so it is covered without a second owner. Every other
`Zotero.DBConnection` — library and Mendeley import sources — is registered as `external` and is
not counted as a library leak or closed by main teardown.

The registry records the role, database name, path and creation stack. Recovery closes and
unregisters the old connection before registering each replacement, so ownership moves rather
than accumulating. Tracking exists only when `Zotero.test` or `Zotero.isSourceBuild`; shipped
builds pay nothing.

The "no direct open" rule is a **static** check, not a runtime guard on the shared `Sqlite`
binding: Firefox's own tracking and form-history services open connections through that binding,
and import sources are legitimate. `validate-plumbing` (or the same test file) fails if
`Sqlite.openConnection` appears anywhere under `chrome/` except `db.js`. That catches our code
without false-positiving the platform.

**Exit:** the registry is empty after `dbTest` and the corruption-recovery suites; a mutation test
that deletes one `finally` close makes it fail; the harness's raw tracker is trimmed to platform
handles and the static check catches a planted direct open; three consecutive full `-k` runs
without a shutdown abort.

**Estimate:** 1–3 focused days.

### Phase 2 — Atomicity and invariants

**Home:** one test-only fault harness and one read-only `catalogueIntegrity` module.

Before injecting failures, **prove the operation is transactional**. SQLite guarantees atomicity
per transaction, not per application operation. For each scenario, establish that it runs in one
transaction; if it does not, either make it one or write down the allowed partial states. A fault
test on a multi-commit operation proves nothing.

The same harness drives at least one scenario through `POST /agent/v1` — `item.create`,
`item.update` or `collection.addItems` — and asserts the same no-partial-state property, so the
dispatcher is tested as a caller rather than trusted by inspection. `translate.save` is declared
non-atomic: it commits per identifier today, and either becomes one transaction or returns the
keys created before a failure plus the failures. `attachFile`, `addNote` and `attachURL` are
declared non-atomic for the file/row split, with their allowed partial states written down.

Then inject failure on the Nth statement and immediately after commit for: item save, collection
delete, batch tag edit, small import, small merge, attachment save. Snapshot the database before
and after. Pre-commit failures must be no-ops; post-commit failures must be fully applied. The
checker asserts no collection cycles, cross-library links, annotation parent mismatches or
attachment row/file mismatches.

The checker is the assertion layer for these tests. It is not a general doctor, not product-facing,
and it does not grow unrelated checks.

### Transaction boundaries — audited 2026-11-30

A fault test may only claim rollback where the operation is one transaction. These are the
boundaries in the code today:

| Operation | Entry point | Boundary | Allowed partial state |
|---|---|---|---|
| Item save | `item.saveTx()` | one transaction ([`dataObject.js`](../chrome/content/zotero/xpcom/data/dataObject.js)) | none |
| Item delete | `item.eraseTx()` | one transaction | none |
| Collection delete | `collection.eraseTx()` | one transaction; descendants erase inside it | none |
| Batch tag rename | `Zotero.Tags.rename()` | one transaction ([`tags.js`](../chrome/content/zotero/xpcom/data/tags.js)) | none |
| Small merge | `mergeItems()` | one transaction ([`mergeItems.mjs`](../chrome/content/zotero/mergeItems.mjs)) | none |
| Attachment save | `Attachments.importFromFile()` | one database transaction; the file copy is inside it ([`attachments.js`](../chrome/content/zotero/xpcom/attachments.js)) | an orphan file if the process dies mid-copy or cleanup fails |
| Small import | `libraryImport` item loop | **one transaction per item** plus a checkpoint ([`libraryImport.js`](../chrome/content/zotero/xpcom/libraryImport.js)) | imported items remain; the next run resumes from the checkpoint |
| Agent `translate.save` | one identifier at a time | **one transaction per item** | earlier items remain; the response returns the created items and a failures list |

The last two are not candidates for a no-partial-state assertion. Their fault tests assert the
documented recovery contract instead: import resumes from its checkpoint, and `translate.save`
returns the keys created before the failure. Everything above them is one transaction, so a fault
before commit must leave no row and a fault after commit must leave the full operation.

The harness is [`test/content/support.js`](../test/content/support.js): it throws on
the Nth statement or immediately after commit without adding a product switch. The first four
tests are in [`dbTest.js`](../test/tests/dbTest.js) — item save and collection delete,
each with its rollback and post-commit half.

**Exit:** the named fault tests fail if any transaction is incomplete, and each scenario is proven
to be transactional before its crash story is believed.

**Estimate:** 4–8 focused days.

### Phase 3 — Kill, do not quit

**Home:** test harness.

Only after Phase 2 proves the transaction boundary: `SIGKILL` the app mid-import, reopen the same
data directory, and require the import to be fully present or fully absent with a clean checker.
A graceful `quit()` test proves nothing about a power cut.

If an operation cannot be made single-transaction, this phase instead defines and tests its
recovery contract; the test must accept only the documented partial states.

**Estimate:** 2–6 focused days for a permanent harness.

**Decision 2026-11-30.** Three Strata passes concluded that the missing evidence is real but does
not justify a permanent child-process suite. The existing `importTest` kills are in-process throws:
they prove resume logic, not SQLite WAL or checkpoint-file durability across an actual process
death. The proportionate step is one throwaway experiment: use an isolated profile and data dir,
copy a source database and hash it, start `LibraryImport.merge` in a child, wait for the first note
checkpoint, `SIGKILL` the child, reopen the same data dir, resume, then require no duplicate items
or notes, an unchanged source hash and a clean `catalogueIntegrity`. Guard the failure modes that
would make it meaningless: kill before the checkpoint, kill the parent instead of the child, wrong
data dir, stale hash, or a resume that silently ignores the checkpoint. Build a permanent harness
only if this experiment finds a reproducible durability failure; the throwaway script and probe
tests are not committed.

**Experiment result 2026-11-30.** The one-off ran: a child import was killed after the first note
checkpoint, the same data directory was reopened, and the merge resumed. The source hash was
unchanged and `catalogueIntegrity` was clean, but the destination had **101 note attachments for
100 source notes**; one title appeared twice (`phase3 note 6` in one run, `phase3 note 11` in
another). The window is between `Attachments.importFromFile()` committing the note and
`onCheckpoint()` writing the JSON: a kill in that gap leaves a committed note unrecorded, and the
resume imports it again. The existing simulated kills throw on the progress line **after** the
checkpoint, so they never exercise this gap.

**Fixed the same day.** Imported notes now use `citewell-note-<source itemID>` as their stored
file base name. The attachment row and the token commit together, so a resume can query the exact
`storage:` path and skip a note whose checkpoint write was lost. The regression
"should not duplicate a note committed just before a failed checkpoint" removes one committed note
from the checkpoint, resumes, and requires three unique notes; `importTest` is 23/23. Strata's
code pass confirmed the window is closed and named the remaining edge cases: notes imported by an
older build have no token (legacy title fallback only), and a token row whose file is missing is
still skipped. Those are follow-ups, not reasons to keep the permanent SIGKILL harness.

## First stoppable slice

Connection ownership, two fault scenarios and the checker, with the transaction boundary asserted
for each scenario. **5–8 focused days.** It proves ownership and transactional fault behaviour,
**not crash recovery**. Stop there, report, and decide whether the rest is worth continuing.

## Estimates

The 2026-11-27 calibration note's 3–4× discount is a floor, not the norm. The 2026-11-30 addendum
records 10–20× against these estimates for the same repo, because the plan, harness and validators
already existed. The table stays as an upper bound; treat the first commit-to-commit interval as
the real calibration.

| Scope | Working days | Calendar at ~6 focused h/day |
|---|---:|---:|
| Phase 1 | 1–3 | 2–5 days |
| Phase 2 | 4–8 | 1–1.5 weeks |
| Phase 3 | 2–6 | 1–1.5 weeks |
| Full plan | 7–17 | ~2–3 weeks |
| First slice | 5–8 | ~1–1.5 weeks |

## Architecture

The plan adds two product concepts, one build-time contract and no new write paths:

| Concern | One home | Effect |
|---|---|---|
| Connection lifecycle | private seam in `db.js` | fewer ways to open or lose a connection |
| Non-FK invariants | one read-only `catalogueIntegrity` module | one checker, not per-table validation |
| Agent write contract | `verbs.json` + `validate-agent` | one declaration per verb, checked at build time |
| Fault injection and crash testing | test harness only | no product concepts |

It explicitly does **not** add a per-table repository layer, a type-annotation campaign, a general
doctor UI, query-plan gates, notifier audits or production telemetry. The raw-connection tracking
in `test/content/runtests.js` is trimmed to platform handles (Firefox tracking and form history)
once the seam exists; Zotero-owned handles have one mechanism, the seam.

## Anti-self-deception

- **Mutation test for ownership:** remove a close and watch the assertion fail.
- **The static guard is tested:** a planted `Sqlite.openConnection` outside `db.js` must fail the
  check.
- **The agent boundary is not trusted by inspection:** a fault injected through `/agent/v1` must
  leave no row, and a verb that claims `atomic` must have a failing-before fault test.
- **Planted corruption for the checker:** a cycle, a cross-library link and a missing attachment
  file must each produce a named finding.
- **`SIGKILL`, not `quit()`:** the crash test must kill the process.
- **No green claim without a red counterpart:** every new check must be demonstrated failing on a
  deliberately broken fixture before it is trusted.

*For the full documentation index, see [index.md](index.md).*
