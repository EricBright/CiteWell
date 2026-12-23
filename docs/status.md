# Status and resumption

Last updated 2026-12-23 · branch `citewell` · companion to [roadmap.md](../roadmap.md) and
[decisions.md](decisions.md), which hold the plan and the *why*. This page holds only what a fresh
session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Current state 2026-12-23

**Release:** [`v2026.12.23.000`](https://github.com/EricBright/CiteWell/releases/tag/v2026.12.23.000) is live from `f32e9e23e`; `version` is `2026.12.23.SOURCE`. The
AppImage has 102 files, 119,028,216 bytes and SHA-256
`ea6f9b08936d50e75b02bf40d91e748a45366d2fa1cee29747cecf89d8fb805c`; zsync SHA-1
`8e711099c8bbf7426a0a37cf283c82b5e11da665`. Embedded version:
`2026.12.23.000.SOURCE.f32e9e23e`. The Linux runtime is Firefox **153.9.0esr** (D15).

**Gates:** the 2026-12-23 upstream-adoption tree passed full gate `20261223T205216Z-full`
(**2828/2828** tests), with lint floor **783** across 369 files, typecheck, contract and build;
focused `fileTest` was **53/53**. The initial full run exposed a pre-existing focus-timing race in
`itemPaneTest`, fixed in `77e1357ad` without changing product behavior. The typed Original Date
tree (`752c99b6f`) passed full gate `20261223T224549Z-full` (**2837/2837** tests), and the
compatibility-claim update (`2f6b81a5e`) passed full gate `20261223T230820Z-full` (**2837/2837**
tests); focused data suites were **407/407**, item pane **76/76**, and translator/connector/
fixture suites **136/136**. The release tree (`f32e9e23e`) passed full gate
`20261223T232119Z-full` (**2837/2837** tests). Earlier full gates:
release tree `20261217T182330Z-full` (**2815/2815**) and agent-undo tree `20261217T195109Z-full`
(**2825/2825**). The README-only edit passed fast gate `20261217T202355Z-fast`.
`test/known-failures.txt` is empty.

**Upstream (2026-12-23).** `upstream/10.0` remains at 10.0.11 (`9861934b5`); `upstream/11.0` is
the stable branch at `05bb14227`, and `upstream/main` is 12.0 development at `9007b363d`. The
`main` mirror is synced to `9007b363d`. Reviewed the twelve main-line commits since `f765caea8`:
ported the Firefox 153 local-URL read fix (`ae95feae0`) and advanced the bundled translators to
10.0's `90d3b66f` pin; the remaining commits are covered, not taken or skipped. CiteWell stays on
10.0 (D1). Per-commit dispositions are in [upstream-ports.md](upstream-ports.md).

**Typed Original Date (2026-12-23).** R48/D81 is implemented in `752c99b6f`. The global schema is
v48; the schema upgrade converts stored date-field text to multipart dates in the existing
transaction/backup with `Zotero.Date.init()` before `strToMultipart()`, and
`ItemFields.isDate()` resolves base-mapped fields such as `priorityDate`. Upstream `04796dff2`
date search and saved-search text operators are in place; the local API exposes schema v48/header
and formatted item JSON; item-pane date rows, tooltips and the Original Date relative-date
exception use the same classifier. The compatibility surface is in-process Zotero APIs, local-API
schema metadata and database storage; connector, translator, LibreOffice and agent wire formats
are unchanged, and D59's compatibility claim is `11.0.0` (`2f6b81a5e`) for the 11.0 date/schema
encoding. No new JS module or adapter was added.

**Agent undo (2026-12-17).** Agent writes for items, collections, notes and file/URL attachments
now enter the undo stack as one **Undo Agent changes** step (D80). New rows move to trash on undo;
undo is row-level, and `translate.save` is not yet undoable. Token, requestId, job and no-delete
contracts are unchanged. Focused suites **88/88**.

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

**Open:** R6 behaviour spec, R45 Config Editor/Memory Info, R46's first real intake, the Orca
checklist, a forced high-contrast capture, optional high-frequency menu keys, and an optional
real-SIGKILL rerun.

**Known failures:** none.

**Fresh-session gotchas.**
- The agent API is v2 and `item.update` without `ifMatch` is a 400. Any old note saying `/agent/v1`
  is stale.
- Upstream's `main` is now 12.0 development and `11.0` is the stable branch; CiteWell's base is
  still `upstream/10.0` (D1). Do not switch base branches just because a fix appears on main.
- Before re-triaging upstream commits, read `docs/upstream-ports.md`; it records ported, covered,
  skipped and still-open candidates.
- `requestId` is optional; only requests that carry it are idempotent or become jobs.
- Schema 132/133 are applied by the normal schema updater; new databases get them from
  `resource/schema/userdata.sql`.
- Test edits can leave `build/test/tests` stale. Copy `test/tests/` to `build/test/tests/` and run
  `ZOTERO_TEST=1 app/scripts/dir_build -p l -f` before rerunning.

**Next, in order.**

The release is complete and no release work is queued; start here on a fresh session.

1. R6 behaviour spec and a test per behaviour change.
2. R45 Config Editor/Memory Info decision.
3. Screenshots and README polish; the optional real-SIGKILL rerun.

Older handoffs are in [status-history.md](status-history.md); they are dated snapshots, not current
claims.

*For the full documentation index, see [index.md](index.md).*
