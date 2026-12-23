# Upstream port ledger

CiteWell's product branch tracks `upstream/10.0` without merging it (D1, D28). This page records
how reviewed upstream commits were handled, so a later session does not re-triage the same commit.
Branch rules and the conflict policy live in [sync.md](sync.md).

The ledger starts at the fork base `864b2d47e` (2026-11-19). On 2026-12-23, `upstream/10.0` was at
`9861934b5` (`10.0.11.SOURCE`), `upstream/11.0` at `05bb14227` (`11.0.SOURCE`), and the reference
mirror `main` at `upstream/main` `9007b363d` (`12.0.SOURCE`). Dispositions mean:

- **Ported** — the behaviour is in CiteWell, with the local commit named.
- **Covered** — CiteWell already has the behaviour through another change.
- **Not taken** — the change is still applicable but was outside the reviewed batch.
- **Skipped** — the path is absent, unsupported or has no net effect in CiteWell.

## 12.0 development line (reviewed 2026-12-23)

Reviewed the commits on `upstream/main` after the 2026-12-17 mirror `f765caea8`. Upstream promoted
`main` to 12.0 development and created the stable `11.0` branch on 2026-12-21; CiteWell remains on
10.0 (D1).

| Upstream | Subject | Disposition |
|---|---|---|
| `02d5b6065` | Include a web session token in the Manage Storage link | **Skipped** — sync and storage are removed |
| `5c170d4e2` | Update locales from Transifex | **Skipped** — locale data; it also advances the global schema on the 11/12 line |
| `19912a954` | Update translators | **Covered** in `6ff0e143d` — its result pin `90d3b66f` is now bundled |
| `9e1d5e2d0` | Update reader submodule | **Skipped** — reader is removed (D30) |
| `ae95feae0` | fx153: Read local URLs in getContentsFromURL() without a sync XHR | **Ported** in `47e266eb5` |
| `738790170` | Update reader submodule | **Skipped** — reader is removed (D30) |
| `37672415f` | Citation dialog: Hide input placeholder while page suggestion is highlighted | **Skipped** — page suggestions require the reader and are absent |
| `c11b165f1` | Update locales from Transifex | **Skipped** — locale data only |
| `6584c087e` | Update global schema (locales) | **Skipped** — 11/12 schema v48 (typed Original Date added in v45); CiteWell's pin matches 10.0 |
| `6a0f31565` | Update translators | **Not taken** — moves to `3c096d46`, one commit beyond 10.0's stable pin; keep for a later translator update |
| `05bb14227` | Update release script to 11.0 branch | **Skipped** — upstream release machinery |
| `9007b363d` | Update version to 12.0 | **Skipped** — CiteWell versions by date (D59) |

The global-schema submodule on 11.0/main is `d090a8b` (schema v48); the structural change from
CiteWell's `70c3aa9` (v44) is only the `meta.fields.originalDate` date type, with the rest locale
data. That type is not standalone: `upstream/11.0` and `upstream/main` also carry `73f4273e2`
(schema migration, `ItemFields.isDate()` and item-box changes) and `04796dff2` (date operators for
all date-type fields), both dated 2026-08-19. They predate the fork base and are not part of the
twelve commits above. Any later 11/12-compatible backport needs the schema pin plus those two
commits and the one-time conversion of stored text values to multipart dates. That backport is now
accepted as [D81](decisions.md) and tracked as R48; it is not part of the 12-commit triage.

## 10.0.11 (reviewed 2026-12-17)

| Upstream | Subject | Disposition |
|---|---|---|
| `b5986b714` | Keep stored-file attachment paths within the storage directory | **Ported** in `45c1155bc` |
| `9d2212f52` | Filter attachment filenames when exporting PDFs | **Skipped** — PDFWorker export is a no-op; no file-write path remains |
| `1b27312a7` | Normalize the result of the OS.Path.join() fallback | **Ported** in `45c1155bc` |
| `39f9974ea` | Validate page numbers passed to external PDF apps | **Skipped** — FileHandlers.open hands files to the system handler and ignores page locations |
| `955768dc3` | Pass AppleScript values as arguments when opening PDFs on macOS | **Skipped** — macOS-only path; external handlers are not used |
| `8e78f9050` | Don't install plugins from document loads | **Ported** in `45c1155bc` |
| `5f149f3d8` | Match BrowserRequest entries by hostname | **Ported** in `45c1155bc` |
| `c612cb2c6` | Ignore attachment paths in connector imports | **Ported** in `45c1155bc` |
| `0d292cb50` | Load only HTTP(S) URLs when saving feed items | **Ported** in `45c1155bc` |
| `9a6fa8cc5` | Note editor: Escape annotation fields and item titles in annotation HTML | **Skipped** — in-app note editor is removed (D28, D29) |
| `d9d34c6a2` | Fix freeze when previewing EPUBs with table-styled blocks | **Skipped** — reader is removed (D30) |
| `aeff5a00c` | Show data directory access dialog for IOUtils access errors | **Covered** in `b96a5289e` |
| `7218448ae` | Fixes CI failure after e0d27382bd | **Ported** in `45c1155bc` |
| `c5bdd7af1` | Update Word for Mac submodule | **Skipped** — macOS-only submodule |
| `abf9dfd11` | Update translators | **Ported** in `6ff0e143d` — bundled pin now matches 10.0's `90d3b66f` |
| `9861934b5` | Update version | **Skipped** — upstream version; CiteWell versions by date (D59) |

## 10.0.10 and earlier on the 10.0 line

| Upstream | Subject | Disposition |
|---|---|---|
| `18facd1da` | Trim whitespace from WebDAV username | **Skipped** — WebDAV/sync is removed (R19) |
| `4d874d2d6` | fx153: Fix "New Item Note" always disabled | **Skipped** — immediately reverted by `1877c7f0f`; no net effect |
| `bc780b618` | Fix duplicate item row when a new item is already at row 0 | **Ported** in `0c7aebca9` |
| `1877c7f0f` | Revert "fx153: Fix "New Item Note" always disabled" | **Skipped** — paired with `4d874d2d6`; no net effect |
| `6ec545a3a` | Select a new item even if a refresh already added it to the items list | **Ported** in `0c7aebca9` |
| `a59125620` | Conflict window: legible dark-mode annotations, scalable headings | **Skipped** — sync conflict window and annotation display are removed (R19, D30) |
| `75cc69b00` | Disable silent updates with no windows open on macOS | **Skipped** — no macOS build; Mozilla update channel removed (D53) |
| `bf126a089` | Fix file drops into blank space in Unfiled Items | **Not taken** — still applies; non-security UI fix |
| `63029319b` | Mendeley import: Don't import notebooks when relinking citations | **Not taken** — still applies; import correctness fix |
| `016e28f85` | Mendeley import: Do a full import from Word if nothing was imported before | **Not taken** — still applies; import correctness fix |
| `8ad823ad7` | Fall back to the filename for reader tabs of items without metadata | **Skipped** — reader tabs are removed (D30) |
| `e8ef8a146` | Fix Advanced Search opened from a quick search in Feeds | **Not taken** — still applies; Feeds remain |
| `ae4263d5d` | Offer Remove from Collection when child items are selected with their parents | **Covered** by the R42 menu model |
| `4fe502ea5` | Honor the template update reminder preference | **Covered** in `e23ed5507` |
| `a2e29f379` | Fix missing gap between tag swatches and title in items list | **Not taken** — still applies; non-security UI fix |
| `fe1bcf293` | Stop sending CORS headers to www.zotero.org from the connector server | **Not taken** — still applies; bookmarklet CORS cleanup |
| `7f71faa01` | Trust only zotero.org/styles/ URLs for styles named in documents | **Ported** in `3902648f7` |
| `48e6b4729` | Don't replace installed styles when installing a missing style | **Ported** in `49df927ce` |
| `6ecf7198c` | Don't let a dependent style's parent replace installed styles | **Ported** in `75c5e779d` |
| `00dd34347` | Prompt before installing styles from other sites via the MIME handler | **Ported** in `3425b6fa1` |
| `a4443f48e` | Don't launch executable attachments | **Ported** in `28cde7543` |
| `9d62a4552` | Don't open chrome: and resource: links from notes and documents | **Skipped** — note editor/reader removed |
| `a1f3a1eb1` | Don't launch executable files from file: links in notes and documents | **Skipped** — note editor/reader removed; live `zotero://open` is covered by the executable guard |
| `6de3830aa` | Escape citation item data in the note editor | **Skipped** — note editor removed |
| `42a6fffd7` | Don't run scripts from dropped notes in the note editor | **Skipped** — note editor removed |
| `48cb22a01` | Add a CSP to the note editor page | **Skipped** — note editor removed |
| `e087754d1` | Import embedded images only from http(s) and data: URLs | **Skipped** — note editor removed |
| `5f208d744` | Remove markers from item values synced by older versions | **Skipped** — sync removed (R19) |
| `9d584e235` | Update version | **Skipped** — upstream version; CiteWell versions by date (D59) |
| `5623730fd` | Update translators | **Covered** by `6ff0e143d` — its `b8ffbf0f` pin is an ancestor of the bundled `90d3b66f` |
| `0c4b57ea7` | Update citeproc-js | **Ported** in `e3dcb6130` |
| `0bb71e3d9` | ZoteroProtocolHandler: Refuse actions loaded as resources | **Ported** in `91e35e8f2` |

*For the full documentation index, see [index.md](index.md).*
