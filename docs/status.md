# Status and resumption

Last updated 2026-12-06 · branch `citewell` · companion to [roadmap.md](../roadmap.md) and
[decisions.md](decisions.md), which hold the plan and the *why*. This page holds only what a fresh
session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Current state 2026-12-06

**Owner review pending.** A staged build from `73d1aab6b` is running at
`app/staging/Zotero_linux-x86_64` for the New Record panel review. No release has been cut since
`v2026.12.05.001`; the release follows owner approval, a final full gate and a version bump.

**Release:** `v2026.12.05.001` is live from `490050b3d`; `version` is `2026.12.05.SOURCE`.

**Gates:** strict full suite **2807/2807** (`20261206T182716Z-full`), lint floor **780** across 369
files, typecheck, contract and build. `test/known-failures.txt` is empty.

**R12 is done.** The invalid-DOI test is isolated, the batch-edit entry is retired, and both
protocol-handler error paths have failing-before tests. No random-order audit was run; the strict
suite is the standing guard.

**Type checking:** opt-in first-party ESM only; nine modules are checked. `repo-guard` enforces
the ratchet. See [type-checking.md](type-checking.md).

**New Record panel (2026-12-06).** New Record is one toolbar button opening a panel with identifier
lookup, standalone note/file/link actions, and common/more type grids. `COMMON_TYPE_NAMES` and
`getNewRecordTypeGroups()` live in `zoteroPane.js`; reordering or promoting a type is one data edit,
and a new type appears in More automatically. `zoteroPaneTest` covers ordering, dedupe, hidden and
custom types, focus/Escape, identifier add, and adaptive layout. UI copy and localization pass.

**Open:** R6 behaviour spec, R45 Config Editor/Memory Info, the Orca checklist, a forced
high-contrast capture, optional high-frequency menu keys, and an optional real-SIGKILL rerun.

**Known failures:** none.

**Fresh-session gotchas.**
- The agent API is v2 and `item.update` without `ifMatch` is a 400. Any old note saying `/agent/v1`
  is stale.
- `requestId` is optional; only requests that carry it are idempotent or become jobs.
- Schema 132/133 are applied by the normal schema updater; new databases get them from
  `resource/schema/userdata.sql`.
- Test edits can leave `build/test/tests` stale. Copy `test/tests/` to `build/test/tests/` and run
  `ZOTERO_TEST=1 app/scripts/dir_build -p l -f` before rerunning.

**Next, in order.**

1. R6 behaviour spec and a test per behaviour change.
2. R45 Config Editor/Memory Info decision.
3. Screenshots and README polish; the optional real-SIGKILL rerun.

Older handoffs are in [status-history.md](status-history.md); they are dated snapshots, not current
claims.

*For the full documentation index, see [index.md](index.md).*
