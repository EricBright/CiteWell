# Status and resumption

Last updated 2026-12-14 · branch `citewell` · companion to [roadmap.md](../roadmap.md) and
[decisions.md](decisions.md), which hold the plan and the *why*. This page holds only what a fresh
session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Current state 2026-12-14

**Release:** `v2026.12.14.000` is live from `96a5dccad`; `version` is `2026.12.14.SOURCE`. The
AppImage has 101 files, 115,558,904 bytes and SHA-256
`8a0d54f42a2f8143386d79b0c33de51ea0c6ce96b36eacead139aba70faeef41`; zsync SHA-1
`45463d8328674aa6b89c4b4ccdc4194b6aaa9d81`. Embedded version:
`2026.12.14.000.SOURCE.96a5dccad`. The Linux runtime is Firefox **153.9.0esr** (D15).

**Gates:** full nested suite green on the release tree (`20261214T153637Z-full`): lint floor
**783** across 369 files, typecheck, contract, build, **2810/2810** tests. `test/known-failures.txt`
is empty.

**Upstream (2026-12-14).** `upstream/10.0` had not moved since 2026-12-05; the 21 new commits were
on `upstream/main` (11.0 development). Ported four fixes: data-directory startup prompts, IOUtils
access errors, child-item key search in Title/Creator/Year, and accent-insensitive tabs-menu
filtering (plus a guard for non-item tab icons). The Linux ESR pin moved to 153.9.0esr. See the
handoff for what was skipped.

**Tripwire (2026-12-14).** The ESR tripwire failed on its only scheduled run because it read
downloaded tarballs; it now reads the pin from `app/config.sh` and strips Mozilla's `esr` suffix.
Manual dispatch succeeded (run `49331302629`: pin and latest both 153.9.0); the issue path awaits
a newer ESR (R46).

**R12 is done.** The invalid-DOI test is isolated, the batch-edit entry is retired, and both
protocol-handler error paths have failing-before tests; the strict suite is the standing guard.

**Type checking:** opt-in first-party ESM only; nine modules are checked. `repo-guard` enforces
the ratchet. See [type-checking.md](type-checking.md).

**New Record panel (2026-12-06).** New Record is one toolbar button opening a panel with identifier
lookup, standalone note/file/link actions, and common/more type grids. `COMMON_TYPE_NAMES` and
`getNewRecordTypeGroups()` live in `zoteroPane.js`; reordering or promoting a type is one data edit,
and a new type appears in More automatically. The panel owns an opaque surface (`color-panel`,
`#323232` dark) and a hairline frame, because the platform panel stylesheet is not loaded (D78).
`zoteroPaneTest` covers ordering, dedupe, hidden and custom types, focus/Escape, identifier add,
adaptive layout and surface opacity.

**Open:** R6 behaviour spec, R45 Config Editor/Memory Info, R46's first real intake, the Orca checklist, a forced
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
