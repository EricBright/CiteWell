# Data-layer hardening

**Status:** proposed 2026-11-29; not started. This page is the plan for the next data-layer work,
not a record of shipped behaviour.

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

- One library database (`zotero.sqlite`), one full-text database, and the connection manager
  [`db.js`](../chrome/content/zotero/xpcom/db.js).
- Foreign keys, WAL, parameterised queries, prepared-statement caching.
- `executeTransaction()` serialises writers; `saveTx()`/`eraseTx()` and `requireTransaction()`
  make the transaction requirement explicit.
- The test harness already tracks `DBConnection` instances and raw connections opened through the
  shared `Sqlite` binding, prints creation stacks, and closes leftovers at quit.

This plan does not replace any of that. It gives the existing machinery one owner, one assertion
layer and failing tests.

## Plan

### Phase 1 — Connection ownership

**Home:** [`db.js`](../chrome/content/zotero/xpcom/db.js).

Add a private `_openStorageConnection(options)` / `_closeStorageConnection(connection)` pair and
route every raw open through it: the initial open, integrity checks, WAL conversion, reindexing,
recovery replacements and the backup check. Tracking exists only when `Zotero.test` or
`Zotero.isSourceBuild`; shipped builds pay nothing. A source-build guard fails a direct
`Sqlite.openConnection` call outside the seam.

**Exit:** the test teardown assertion is empty after `dbTest` and the corruption-recovery suites,
and a mutation test that deletes one `finally` close makes the assertion fail. Three consecutive
full `-k` runs without a shutdown abort.

**Estimate:** 1–3 focused days.

### Phase 2 — Atomicity and invariants

**Home:** one test-only fault harness and one read-only `catalogueIntegrity` module.

Before injecting failures, **prove the operation is transactional**. SQLite guarantees atomicity
per transaction, not per application operation. For each scenario, establish that it runs in one
transaction; if it does not, either make it one or write down the allowed partial states. A fault
test on a multi-commit operation proves nothing.

Then inject failure on the Nth statement and immediately after commit for: item save, collection
delete, batch tag edit, small import, small merge, attachment save. Snapshot the database before
and after. Pre-commit failures must be no-ops; post-commit failures must be fully applied. The
checker asserts no collection cycles, cross-library links, annotation parent mismatches or
attachment row/file mismatches.

The checker is the assertion layer for these tests. It is not a general doctor, not product-facing,
and it does not grow unrelated checks.

**Exit:** the named fault tests fail if any transaction is incomplete, and each scenario is proven
to be transactional before its crash story is believed.

**Estimate:** 3–7 focused days.

### Phase 3 — Kill, do not quit

**Home:** test harness.

Only after Phase 2 proves the transaction boundary: `SIGKILL` the app mid-import, reopen the same
data directory, and require the import to be fully present or fully absent with a clean checker.
A graceful `quit()` test proves nothing about a power cut.

If an operation cannot be made single-transaction, this phase instead defines and tests its
recovery contract; the test must accept only the documented partial states.

**Estimate:** 2–6 focused days.

## First stoppable slice

Connection ownership, two fault scenarios and the checker, with the transaction boundary asserted
for each scenario. **4–7 focused days.** It proves ownership and transactional fault behaviour,
**not crash recovery**. Stop there, report, and decide whether the rest is worth continuing.

## Estimates

The 2026-11-27 calibration note applies the 3–4× discount only to repetitive, test-backed work.
Phase 1 and the checker get that discount; fault injection and crash testing are exploratory and
do not.

| Scope | Working days | Calendar at ~6 focused h/day |
|---|---:|---:|
| Phase 1 | 1–3 | 2–5 days |
| Phase 2 | 3–7 | 1–1.5 weeks |
| Phase 3 | 2–6 | 1–1.5 weeks |
| Full plan | 6–16 | ~1.5–3 weeks |
| First slice | 4–7 | ~1–1.5 weeks |

## Architecture

The plan adds two product concepts and no new write paths:

| Concern | One home | Effect |
|---|---|---|
| Connection lifecycle | private seam in `db.js` | fewer ways to open or lose a connection |
| Non-FK invariants | one read-only `catalogueIntegrity` module | one checker, not per-table validation |
| Fault injection and crash testing | test harness only | no product concepts |

It explicitly does **not** add a per-table repository layer, a type-annotation campaign, a general
doctor UI, query-plan gates, notifier audits or production telemetry. The ad-hoc raw-connection
tracking in `test/content/runtests.js` is removed once the seam exists, so the harness keeps one
mechanism, not two.

## Anti-self-deception

- **Mutation test for ownership:** remove a close and watch the assertion fail.
- **Planted corruption for the checker:** a cycle, a cross-library link and a missing attachment
  file must each produce a named finding.
- **`SIGKILL`, not `quit()`:** the crash test must kill the process.
- **No green claim without a red counterpart:** every new check must be demonstrated failing on a
  deliberately broken fixture before it is trusted.

*For the full documentation index, see [index.md](index.md).*
