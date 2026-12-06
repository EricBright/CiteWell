# Status and resumption

Last updated 2026-12-06 · branch `citewell` (release 2026.12.05.001; source reopened) ·
companion to [roadmap.md](../roadmap.md) and [decisions.md](decisions.md), which hold the plan and
the *why*. This page holds only what a fresh session needs to start without re-deriving it.

## Direction

CiteWell is a citation catalogue (D28), not a research workspace. There is no PDF viewer, PDF
annotation UI, PDF full-text search, in-app note editor, or plugin execution in the target product.
PDFs open in the host; notes are Markdown file attachments edited in the host; plugins are parked.

Upstream compatibility is not a goal. `zotero/zotero` is reference material only and is never a
push target. The product branch may diverge without limit.

## Current state 2026-12-06

**Release:** `v2026.12.05.001` is live from `490050b3d`; the AppImage is 101 files /
116,312,568 bytes, SHA-256 `acc0364664cbd53c891983f2eaa1fe8281c34b0cca019f3f786fa5361f621ecc`.
`version` is `2026.12.05.SOURCE`.

**Branch and gates:** `citewell` is pushed. The adopted profile covers lint (floor **780**, 369
files), typecheck, contract, build and the full nested suite. The full gate reached **2797/2797**
on 2026-12-05 and again on 2026-12-06 (`20261206T145605Z-full`).

**Done this cycle:** R43 keyboard/accessibility (native Wayland; full Orca deferred), R44 row
shading (keep), toolbar IA, English record/reference vocabulary, upstream 10.0.10 security sync,
citeproc-rs removal, localization duplicate-key guard, first-party risk lint sweep, and the
invalid-DOI test isolation fix.

**Open:** R12 test trust, R6 behaviour spec, R45 Config Editor/Memory Info, the Orca checklist, a
forced high-contrast capture, optional high-frequency menu keys, an optional real-SIGKILL rerun,
and a batch-edit flake re-audit.

## Type-check pilot 2026-12-06

**Type checking is now a fast gate.** `tsconfig.typecheck.json` runs `tsc --noEmit` over
first-party ESM only. `checkJs` is off, so a module opts in with `// @ts-check`; nine modules are
annotated and clean. The vendored `types/gecko/` declarations supply DOM and XPCOM types, so no
`zotero-types` dependency was added. `gates.toml` now carries the `typecheck` gate (TypeScript
7.0.2 tested) and protects `tsconfig.typecheck.json`. This is a checker, not a compiler in the
build; D42 stands and D76 records the distinction.

The first run found two real defects in `ZoteroProtocolHandler.mjs`, both on error paths that
oxlint could not see. The `getAsyncInputStream` error callback declared no `e`, so
`Zotero.logError(e)` would throw instead of reporting the original error; the invalid-ZotFile-URL
branch logged an undeclared `url` instead of `uri.spec`. Both are fixed, and the duplicate
`noquit` key in `modules/commandLineOptions.mjs` was removed.

Limits: classic `.js` files, the `translate`/`utilities` submodules and Zotero API calls are not
checked. Do not annotate a legacy file that still has dependency noise. Fast gate: lint
**780/780**, typecheck **0**, contract and build pass. The full gate passed at **2797/2797**. See
[type-checking.md](type-checking.md).

**Known failures.** One entry remains, documented in
[failure-triage.md](failure-triage.md): the batch-edit focus flake. It passes isolated and in
`itemPaneTest` 74/74, but timed out once in a full run and is still accepted by `-k`.

The invalid-DOI focus test was fixed on 2026-12-06. It now changes the DOI so blur actually saves,
registers the notifier waiter before tabbing, re-queries the field after the item-box re-render,
waits for the save transaction, and moves focus out before teardown. It passes isolated and
`itemPaneTest` **74/74**, so its known-failure entry is gone.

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

1. R12 is the next roadmap outcome. R45 is the remaining HIG decision.
2. Screenshots and README polish.
3. Phase 3's duplicate-note fix is in (`importTest` 23/23); a real SIGKILL rerun after the token
   fix is optional evidence, not required for the fix. No permanent SIGKILL harness.
4. Re-audit the batch-edit entry only if it fails outside a full-suite run.

See [failure-triage.md](failure-triage.md) for the triage history and [roadmap.md](../roadmap.md)
for the remaining outcomes.

Older handoffs are kept in [status-history.md](status-history.md); they are dated snapshots, not current claims.

*For the full documentation index, see [index.md](index.md).*
