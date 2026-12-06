# Type checking JavaScript

**Status:** pilot adopted 2026-12-06. First-party ES modules opt in with `// @ts-check`; classic
scripts are not checked yet. This is a checker, not a build step: the app still ships JavaScript,
and D42's rejection of a compiler in the UI build stands.

## Run it

```bash
tsc -p tsconfig.typecheck.json --pretty false
```

The command is the `typecheck` fast gate. TypeScript 7.0.2 is the tested host tool. The gate fails
on any diagnostic; there is no diagnostic-count floor.

## Scope

`tsconfig.typecheck.json` sets `checkJs: false`, so a file is checked only when it starts with

```js
// @ts-check
```

after its license header. `include` covers `chrome/content/zotero/**/*.mjs`; the `translate` and
`utilities` submodules are excluded. The vendored Mozilla definitions in `types/gecko/` supply
DOM and XPCOM types. No Zotero API type package is used: `zotero-types` is written for plugin
authors, not for core modules, and it still leaves CiteWell-only members such as `Zotero.ftl`
undeclared.

Nine modules are annotated and clean:

- `actors/ExternalLinkHandlerChild.mjs`, `actors/ProfilerViewerChild.mjs`,
  `actors/ProfilerViewerParent.mjs`, `actors/ZoteroPrintChild.mjs`
- `elements/utils/collapsiblePane.mjs`
- `import/folderImport.mjs`
- `modules/errors.mjs`, `modules/templates.mjs`
- `xpcom/citewellLOIntegration.mjs`

## Adding a module

1. Add `// @ts-check` after the license header.
2. Run the command above.
3. Add the file only when it is clean. If it reports missing Zotero members or diagnostics from an
   imported legacy module, leave it unannotated; annotating it would turn unrelated debt into a
   gate failure.

A new `.mjs` file should be written with `@ts-check` and JSDoc where inference is not enough. A new
`.js` file is not covered because classic scripts share one window global, and a project-wide check
reports duplicate top-level declarations.

## The ratchet

`repo-guard` compares the staged index, or a commit range, with its base. If a first-party `.mjs`
that had `// @ts-check` loses it, the contract gate fails. Renames are compared as old path to new
path, so moving a checked file and dropping its pragma is also caught. Deleting the file is a
visible change, not a silent loss, and is allowed.

## What it caught

The first run found two undeclared identifiers in `ZoteroProtocolHandler.mjs`, both on error paths
that oxlint cannot see:

- the `getAsyncInputStream` error callback declared no `e`, so `Zotero.logError(e)` would throw a
  `ReferenceError` instead of reporting the original error;
- the invalid-ZotFile-URL branch interpolated an undeclared `url`; it now logs `uri.spec`.

It also found a duplicate `noquit` key in `modules/commandLineOptions.mjs`.

## Limits

- There is no whole-repo check. A wholesale `checkJs` run reports roughly 950 diagnostics in
  `zoteroPane.js` and 1,130 in `xpcom/data/item.js`, overwhelmingly missing Zotero globals.
- Classic scripts and submodules are unchecked. A future diff-scoped ratchet could baseline them,
  but that is a separate tool, not this gate.
- `tsc` follows imports, so a checked module can surface diagnostics from a legacy dependency.
  That is why a file is added only when the whole run is clean.

*For the full documentation index, see [index.md](index.md).*
