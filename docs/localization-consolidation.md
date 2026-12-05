# Localization: toward one source of truth

**Status:** proposed 2026-12-03; stale-file cleanup and the duplicate-key check landed 2026-12-05.
Migration is still not started. The English record rename is complete; this page records why a
one-shot consolidation is not safe yet and what can be done incrementally.

## Current state

| Layer | Size | Used by |
|---|---:|---|
| Fluent `*.ftl` | 1,377+ en-US keys; 441 `data-l10n-id` uses | Modern UI, `getString()` fallback |
| `zotero.properties` | 1,134 keys; 763 `Zotero.getString()` call sites | Synchronous strings, errors, menus |
| `*.dtd` | 284 entity references | Static XUL labels |

The stale `zotero.json` mirror and the dead upstream `update.rdf` extension manifest were removed
on 2026-12-05. Neither was in the AppImage: the build copies only `*.ftl` from each locale and
strips `update.rdf` explicitly.

`Zotero.getString()` already tries Fluent first and falls back to the properties bundle. That makes
per-key migration possible, but not a wholesale replacement.

## The blocking fact

Seven non-English locales still carry the old vocabulary and are explicitly out of scope. Fluent
does not fall back to the properties translation when a message is missing; it falls back to
en-US. Migrating a live string to Fluent before translating it in all seven locales would therefore
make those locales show English.

A true single source is possible only if one of these becomes true:

1. Every migrated message has complete Fluent coverage in every shipped locale.
2. Non-English locales are dropped, or translation is explicitly resumed.
3. A compatibility bridge is designed that can prefer a locale's properties translation over the
   en-US Fluent fallback.

Until then, a single source would either be false (some layers remain) or break non-English UI.

## Options

### A — Fluent canonical, migrate incrementally

Move a module's properties keys and DTD labels to Fluent, one module at a time. Keep the
properties fallback for untranslated locales. Safe only when a migrated key is translation-gated,
or when the compatibility bridge exists. Large long-term win, but not a one-shot change.

### B — Generate properties and DTD from Fluent

Keep the runtime APIs and generate the legacy layers at build time. This needs a metadata catalog
for labels, access keys and plural forms; Fluent has no place for XUL `accesskey` attributes, and
properties plural syntax differs from Fluent select/plural. Without that catalog it can silently
drop access keys. Higher fragility than option C until the catalog and generation tests exist.

### C — Keep the live layers; stop adding duplicates

Do not generate or migrate now. Delete the stale JSON, add a lint/test that rejects new duplicate
keys across live layers, and require new strings to be Fluent-only. Mark existing duplicates as
legacy inventory. Safest interim option, but not a single source.

### D — Drop non-English locales

Makes a Fluent migration much simpler, but violates the stated scope and removes working
translations. Rejected.

## Recommendation

**Option C now, with a path to A later.** A one-shot A or B is not safe while seven locales remain
on the legacy layers. The useful work this week is cleanup, not architecture churn:

1. The stale `zotero.json` mirror and the dead `update.rdf` manifest were confirmed unshipped and
   removed on 2026-12-05.
2. `xtask validate-localization` now rejects new duplicate keys across `.ftl`, `.properties` and
   `.dtd`. It normalizes the three spellings (`zotero.general.cancel`, `general.cancel`,
   `general-cancel`) and compares each key's definition counts with
   [`tools/localization-baseline.json`](../tools/localization-baseline.json). The baseline holds the
   71 keys that already overlapped; adding a definition or leaving a stale entry fails.
3. Make new UI copy Fluent-only; do not add new keys to properties or DTD.
4. When a module is next touched, migrate that module only if its Fluent messages are translated in
   every shipped locale, or after the compatibility bridge is designed.
5. Keep `getString()` semantics and the legacy fallback until the last migrated key is gone.

## Duplicate-key check

```bash
cargo run --quiet --manifest-path tools/Cargo.toml -p xtask -- validate-localization
```

The check reads every shipped locale under `chrome/locale/<locale>/zotero/`. It reports the locale,
file and line for a new duplicate, and it fails when a grandfathered duplicate grows or when a
baseline entry no longer has two definitions. Shrinking the list is deliberate work: remove the
entry in the same change that removes the duplicate. The command is not in `gates.toml` yet because
that file is pinned; run it before touching a locale file and in the release checklist.

## Accessibility and access keys

Access keys are explicit XUL attributes (21 today), not part of Fluent labels. Any generated-DTD
approach must carry an access-key metadata catalog and run the existing uniqueness and keyboard
tests. A Fluent-only label migration must keep the `accesskey` attributes attached to the same
controls. Screen-reader names follow the visible label, so the record vocabulary is spoken as
“record”; no separate accessibility string source is needed.

## Agentic and MCP effects

Internal `item` identifiers, JSON API/MCP verbs, schema and selectors do not change with UI copy.
Properties keys are also a public-ish lookup surface (`Zotero.getString("…")`) and must not be
renamed during consolidation; only the values move. MCP tool descriptions and agent prompts that
mention records should use the user-facing vocabulary, while their arguments and verbs stay
`item*`.

## Independent review

Strata reviewed the options against the locale facts. Its conclusion: a one-shot A or B is unsafe;
Option A is safe only incrementally and translation-gated; Option B needs an access-key metadata
catalog; deleting the stale JSON is safe cleanup but not consolidation; Option D is rejected; C is
the safest interim.

*For the full documentation index, see [index.md](index.md).*
