# Why CiteWell

CiteWell is a citation catalogue for people who already have somewhere to read and write. It keeps
Zotero's engine, data model, translators and citation styles, and drops the parts that make Zotero a
research workspace: the PDF reader, the annotation tools, the note editor and the plugin runtime.
What remains is the part that is hard to replace — the catalogue and the citation pipeline — with a
smaller surface to maintain, audit and trust.

This page records the product decisions behind that trade so a future reader can decide whether
CiteWell fits. It describes commitments, not a changelog; [status.md](status.md) says what is
shipped today.

**In one sentence:** CiteWell keeps Zotero's catalogue and citation engine, replaces the research
workspace with the tools you already use, and treats automation and repairability as design goals.

## Who it is for

- You read PDFs in a dedicated reader and write in Markdown, LaTeX, Word, LibreOffice or Google Docs.
- You want one catalogue, portable data, and citations that work in the tools you already use.
- You automate literature work with scripts or an agent and want a documented local API.
- You are on Linux and prefer one AppImage to a system-wide installation.

## Who it is not for

- You want PDF annotation, in-app note editing, or Zotero plugins.
- You need multi-device sync, collaboration, or a mobile app.
- You are on Windows or macOS.
- You want the largest possible extension ecosystem and community support.

## What stays from Zotero

- The engine and SQLite schema, so an existing library can be imported.
- Translators, with their update channel intact (D33).
- CSL styles and locales.
- Zotero's official browser connector, including Google Docs citation insertion, through the
  unchanged `/connector/*` protocol; CiteWell ships no add-on of its own (D47). Google Docs runs in
  Firefox rather than in the app, CiteWell holds no Google session, and connector features that need
  a Zotero account or online library are not available.

## The selling points

### 1. The catalogue is the product

No PDF viewer, no annotation layer, no full-text PDF index, no note editor, no plugin runtime. PDFs
open in your reader; notes are files. The app does one job, and every removed surface is one less
thing to break, secure and maintain (D28, D30, D31).

### 2. Notes are Markdown files

Notes are `.md` attachments in the item's storage folder. They are readable, diffable, greppable
and portable — no export step, no database lock-in. Legacy notes migrate once; the
editor is a read-only view because editing belongs to your text editor ([notes.md](notes.md)).

### 3. Agent access is a first-class surface

`/agent/v2` exposes items, collections, translators, attachments, notes, search, export and UI
selection over a local, token-authenticated API. A `citewell` CLI and 20 MCP tools make it usable
from an agent; every call is audited and there are no destructive verbs. This is automation as a
supported feature, not screen-scraping ([agent.md](agent.md), [cli.md](cli.md)).

### 4. LibreOffice integration without Java

The CiteWell extension is a Python UNO shim that uses the runtime LibreOffice already ships. The
extension needs no JDK, no LibreOffice SDK, no Jackson and no JNA; the OXT is built with Python's
`zipfile` and ships inside the AppImage. The shim is a replaceable leaf behind a small, versioned
protocol, so a LibreOffice change is patched in one layer instead of inside a JVM component. The
parity release adds a private, authenticated local connection, a versioned handshake and a size
limit on messages ([libreoffice-parity.md](libreoffice-parity.md), D34–D36).

### 5. Safety rules that survive mistakes

The LibreOffice installer is add-only: it never removes, repairs or rewrites another extension or
the profile. Deletions go to Trash, never `rm`. External profiles are treated as append-only. Tests
use an isolated profile and data directory, and the test suite refuses to touch the real library.
These are rules in the repository, not intentions (D26, D35).

### 6. A deliberately small supply chain

The app build has no Node dependency. The root npm tree (about 398 MB), package metadata, Babel,
Browserify, Node Sass, the Node build runner and the FTL/ESLint tooling are gone. `xtask build`
copies and patches the application JavaScript, creates the source links, and compiles Sass with the
Rust `grass` compiler. React, Monaco, Ace and the CSL validator are vendored in `resource/`, so a
build does not read `node_modules`. The abandoned citeproc-rs WASM bridge was removed in D75.

There is no Java runtime, no PDF.js, no third-party Python package in the LibreOffice extension and
no install step. There is also no npm tree anywhere: the last one left with the connector (D47). A
smaller dependency and parser surface means fewer CVEs to track and a build one person can still
reproduce (D32, D41–D47, [rust.md](rust.md)).

### 7. Linux-native, one file

A single AppImage with its own profile, data directory and port, so CiteWell never reads or writes
a Zotero installation and can sit next to it without sharing a profile, port or extension id. No
system packages, no system-wide service, no online account (D19).

### 8. Your data stays inspectable

SQLite plus files on disk, a documented export path, and local reads that need no account. Online
sync, accounts and cloud storage are not offered; the library stays local
([export.md](export.md)).

### 9. Built to be repaired

Two small contracts — the wire protocol and the UNO surface — carry the whole integration. A
versioned handshake names the app, shim and LibreOffice versions; a self-test reports the last
error; one log line per frame makes a user report replayable. A security fix touches one file, and
a LibreOffice quirk is isolated to the document layer. Citation semantics travel as data, so new
citation features do not touch the shim at all ([libreoffice-parity.md](libreoffice-parity.md)).

### 10. Waiting is never invisible

While teaching at a college, I watched the citation workflow fail in the worst possible way: the
prompt opened behind the browser or LibreOffice, while the visible window said “Please wait…”. A
student who did not know the prompt was behind the active window had no reason to press Alt-Tab and
no way to discover that the application was waiting for them. The lesson was not to add another
spinner. It was that an invisible prompt is a broken prompt.

CiteWell treats attention as part of the integration contract. A dialog that needs a person is
parented and brought forward; if the compositor refuses activation, the app escalates visibly
through taskbar urgency, or a native notification with a click-to-focus action, and changes its title and message to say what happened and what to do next. Background
progress never leaves a hidden modal window, and no operation ends in an indefinite “Please wait…”.
We cannot force every Wayland compositor to raise a window; we can guarantee that the user is never
left guessing where it is. The implementation is recorded in [attention.md](attention.md).

### 11. Migration is a conversation, not a silent copy

Importing, merging, and cleaning up a library are the moments where a catalogue can quietly lose
trust. CiteWell treats them as explicit, reviewable operations:

- The source library is copied and hashed, never opened for writing; a database backup is kept and
  the counts of what will be added, skipped or replaced are shown before the action.
- A merge reports candidate duplicates instead of silently choosing one. Skipping exact
  DOI/ISBN/PMID matches is opt-in and off by default; title/year candidates are never skipped
  automatically. The review itself happens in the normal Duplicate Items view, where a person
  chooses the master item and fields.
- Writer documents can contain citations whose items are missing from the library. CiteWell can
  still render them from the embedded citation data, but after a Refresh it says how many are in
  that state and offers to relink them by identifier or import them. Ambiguous matches are left
  alone and reported. Nothing is changed without consent.
- When a missing citation is imported, the old key is kept when free and an append-only alias is
  recorded, so the document keeps resolving and the library gains the item instead of a dead link.

This is a deliberate trade: a renderer can keep drawing a citation from embedded data without
surfacing that the item is absent. CiteWell treats that state as something the person should see
and decide about. It is also why the migration and deduplication paths are report-first and
destructive actions are opt-in.

The mechanics are documented in [import.md](import.md) and
[libreoffice.md](libreoffice.md).

### 12. Settings are data, not markup

A setting used to live in five places: a pane document, a pane script, an element id, a DTD or
properties string, and the tests and documents that named the pane. Moving one section touched most
of them. The settings catalog reduces placement to one entry in
`resource/settings/panes.json` — pane, order, title, labels, binding and an optional component — and
a renderer mounts it. The validator refuses an entry without a home, a label or exactly one binding,
and the settings page is generated from the same file and checked for drift.

Measured against the last release before the work: the eight pane documents shrank from 871 to 91
lines, `preferences.dtd` from 163 to 37 entities, and `zotero.properties` lost 102 entries in the
reference locale. Eight panes, 39 sections and 31 items are now catalog data. The three string
systems became one for Settings and shared messages, with `Zotero.getString()` resolving Fluent
first so call sites did not change. Account/Sync was deleted together with its dialog, script, test
and every code path that opened it — a demonstration of what removal costs now.

The ordinary change gets cheaper:

- **Move or reorder a section:** one field. A test mutates `paneId` and asserts the section appears
  in the other pane.
- **Add a simple control:** one JSON item and one Fluent message. No markup and no pane script.
- **Change a label:** one message in one catalog, not an entity plus markup.
- **Delete a pane or section:** remove the data; validation and tests say what else referenced it.
- **Keep a deep link working:** the section id is the contract and does not change when the section
  moves. The aliases that bridged the migration were retired once the move was done.
- **Review the change:** the diff is placement data, not five coupled files.

The costs are real and worth stating. Components keep their internals in code, so data-only tooling
can reason about placement but not about what a component draws. Initialization runs after mounting,
so component code must query the assembled tree rather than rely on markup order. The renderer is
central infrastructure (2,574 lines) rather than markup spread across panes. One plural message still
lives in the old bundle because the compatibility lookup does not carry a plural selector.

Verification is executable: `cargo run -p xtask -- validate-settings` checks the schema and the
generated page, and 85 tests across the settings-related suites cover placement, panes, text and the
Agent, import and bibliography surfaces that use them.

## What you give up

- Sync, collaboration and mobile: not supported.
- PDF annotation and in-app note editing: intentionally removed.
- Plugins: parked, not removed; they do not run.
- Windows and macOS: not built.
- Zotero's community, support and release cadence: this is an independent fork.

## What we do not claim

- **Not faster.** Citation latency is dominated by citeproc and LibreOffice's RTF import, not by the
  implementation language.
- **Not more featureful.** Zotero has more features; CiteWell chooses fewer on purpose.
- **Not a drop-in replacement.** It is a different product for a narrower job, and the import path
  is explicit rather than automatic.

## Zotero or CiteWell?

| If you… | Choose |
|---|---|
| annotate PDFs inside your reference manager | Zotero |
| need sync across devices | Zotero |
| depend on plugins | Zotero |
| write in Word, LibreOffice, Google Docs or LaTeX | either; CiteWell adds file notes and agent access |
| want notes as Markdown files | CiteWell |
| automate with scripts or an LLM | CiteWell |
| want LibreOffice citing with no Java | CiteWell |
| run Linux and want one AppImage | CiteWell |

## Independence and license

CiteWell is an independent fork of Zotero's engine, not produced, endorsed or supported by the
Zotero project or the Corporation for Digital Scholarship. It is AGPL-3.0-or-later; attribution and
trademark notes are in `NOTICE`. Zotero bugs belong upstream; CiteWell bugs belong here.

*For the full documentation index, see [index.md](index.md).*
