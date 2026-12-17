# Agent bridge: letting an agent work inside the app

R23. The goal is not "an agent can read the database" — that already works through the local API.
The goal is an agent that can do what a person does in the window: create an item, fill its
fields, attach a PDF, add a note, put it in a collection, then select and open it so the person
can see the result.

## Layers

| Layer | Status | What it can do |
|---|---|---|
| Data API | **Exists** | Zotero's local API on `127.0.0.1:23120/api/`: items, collections, tags, searches, notes as items; writes need an in-app key |
| CLI | **Exists** | `citewell status/search/item/api/authorize`; raw HTTP with errors and exit codes ([cli.md](cli.md)) |
| App bridge | **Phases 1–2 built** | `/agent/v2` on the same loopback server, calling `Zotero.*` directly: item creation, notes, collections, selection, tabs, translators, file and URL attachments |
| MCP adapter | **Phase 3 built** | `citewell mcp`: stdio MCP server exposing the bridge as tools, so DeepSeek, MiMo, Claude or a future agent needs no CiteWell-specific code |

The local API is a data CRUD surface. It cannot run a translator, import a file from disk, or
move the selection. Those live in the app, so the bridge calls the same JavaScript APIs the UI
calls — never SQLite.

## Bundled skill

[SKILL.md](../SKILL.md) is the short, self-contained version for an agent that has never seen
CiteWell: prerequisites, MCP setup, the 20 tools, a working loop, and the rules that keep it out of
Zotero's data.

In the app, it is two clicks away: **Help → Agents and SKILL.md** opens **Preferences → Agent
access**, whose **Agent skill** section shows the download URL, a Copy button and an Open button.
Download from
`https://raw.githubusercontent.com/EricBright/CiteWell/citewell/SKILL.md` and place it in the
agent's skill directory as `citewell/SKILL.md`.

## Architecture

```
agent ──stdio MCP──► citewell mcp ──HTTP──► /agent/v2 ──► Zotero.* (main process)
agent ──CLI JSON────► citewell ─────HTTP──► /agent/v2
```

- The endpoint is registered as `Zotero.Server.Endpoints["/agent/v2"]`, next to the local API, and
  shares the loopback-only `HttpServer`.
- Requests are `POST` with `{"method": "item.create", "params": {...}}`; responses are
  `{"ok": true, "result": ...}` or `{"ok": false, "error": {"code", "message"}}`.
- The bridge is versioned (`/agent/v2`), returns ids/keys and timestamps, and never returns more
  than the caller asked for.
- Long operations (translator saves, imports) run inside the app. Without a `requestId` they return
  only when the work finishes; the CLI's socket read times out after **30 seconds**, which is not a
  rollback: the operation may still finish. `item.create`, `translate.save`, `attachFile` and
  `collection.create` add new state on every call, so do not retry a write after a timeout without
  checking what already exists.
- `item.get` returns an `etag`; `item.update` requires `ifMatch` and returns **409** when the item
  changed. An exact retry with the old etag is a no-op **200** when the current item already equals
  the requested payload, so a retry of the same update is safe; a different stale payload is not.
- Once a request has been sent, a lost reply is **`outcome unknown`** (CLI exit 4, MCP `isError`),
  not a failure. The CLI never replays a mutation after that point; inspect the library before
  deciding to repeat it. Read-only calls may be retried.
- `item.create` and `collection.create` accept an optional `requestId`. Repeating the same ID with
  the same payload returns the stored result instead of creating a second object; reusing it with a
  different payload, method or scope is **409**. Requests are kept for **7 days**.
- Long writes — `translate.save`, `item.addNote`, `item.attachFile` and `item.attachURL` — return
  `{ jobID, status: "queued" }` when given a `requestId`, and run in the background. Poll
  `job.status` by `jobID` or `requestId`; status is `queued`, `running`, `done`, `error`,
  `cancelled` or `interrupted`. `job.cancel` cancels a queued job only; a running job cannot be
  stopped safely. `job.wait` blocks up to 25 seconds and returns the current status, with
  `timedOut: true` if the job is still running. A job left running when the app restarts is marked
  `interrupted`; inspect before starting a new one. Jobs are kept for **7 days**.

## Authentication and safety

- A 64-hex-character token lives in `<data-dir>/agent-token`, mode `0600`, generated on first
  start. It is shown, copied and regenerated in **Preferences → Agent access**.
  Requests need `Authorization: Bearer <token>` **and** `X-CiteWell-Agent: 1`. The custom header
  forces a CORS preflight, so a web page cannot reach the endpoint even through DNS rebinding;
  the server also checks `Host` is a loopback address.
- The CLI finds the token with `--data-dir` or `$CITEWELL_DATA_DIR`; `citewell mcp` takes the same.
- Reads and writes are both authenticated here, unlike the local API's open reads.
- The bridge has no destructive library verbs: there is no delete verb, and emptying the trash is
  not exposed. Anything irreversible stays a human action.
- Every call appends one line to `<data-dir>/agent-actions.log` (timestamp, method, object keys,
  outcome — not note text or field contents). The log is the audit trail when an agent goes wrong,
  and **Preferences → Agent access** can reveal it.

## Undo

Writes that CiteWell wraps in its own transaction enter the undo stack as one step labelled
**Undo Agent changes**: `item.create`, `item.update`, `collection.create`, `collection.addItems`,
`item.addNote`, `item.attachFile` and `item.attachURL`, including the job forms. Undo moves a new
item or collection to the trash and restores edits; redo restores it. The human still has no agent
delete verb; undo is the recovery path.

- Undo is row-level. Files copied or moved into storage are not removed or moved back.
- `translate.save` is not undoable yet; its translator writes span several transactions.
- Request and job records do not roll back. Repeating a `requestId` after a user undo returns the
  cached result, so inspect the item or collection before assuming it is still active.

## Settings and setup

**Preferences → Agent access** is the whole setup surface:

| Control | What it does |
|---|---|
| Allow local agents | Toggles `extensions.zotero.agent.enabled`; off returns 403 to every call |
| Token | Shows the current token, with Copy and Regenerate; the file is mode 0600 |
| Setup snippet | Copyable commands for the CLI and a raw `curl` request, with this data directory filled in |
| Audit | Shows the audit-log path and opens it in the file manager |

The pane also states what this build can and cannot do, so the instructions stay true as phases
land. The token is created on first start even before the pane is opened, so an agent can connect
without a trip through the UI.

## Verb surface

Each library-writing verb declares `writesLibrary`, `atomic` and `idempotent` in the manifest; a
non-atomic verb also names its allowed `partial` states. `validate-agent` rejects a library writer
that omits the contract. A retry is safe only when `idempotent` is true; MCP clients receive the
same signal as `idempotentHint`. `translate.save` is the one write that can partly succeed: when a
later identifier fails, `items` holds the created items and `failures` names the identifiers that
did not save.

<!-- BEGIN AGENT VERBS -->
<!-- Generated from resource/agent/verbs.json by `cargo run -p xtask -- agent-docs`. Do not edit. -->
| Method | MCP tool | What it does | Zotero API |
|---|---|---|---|
| `ping` | `citewell_status` | Version, data dir, capabilities | — |
| `search` | `search_library` | Full-text / field search, paged | Zotero.Search |
| `item.get` | `get_item` | Fields, creators, tags, notes, attachments | Zotero.Items.get |
| `item.create` | `create_item` | New item from itemType + fields + creators, optionally into collections | new Zotero.Item, save |
| `item.update` | `update_item` | Change fields, creators or tags; ifMatch required | Zotero.Item setters, save |
| `item.addNote` | `add_note` | Child Markdown file attachment; no HTML, no in-app editor | Zotero.Notes.createMarkdownAttachment |
| `item.attachFile` | `attach_file` | Import a file from an absolute path | Zotero.Attachments.importFromFile |
| `item.attachURL` | `attach_url` | Linked URL / snapshot | Zotero.Attachments.linkFromURL |
| `translate.save` | `save_identifier` | DOI, ISBN, PMID or URL → item(s) and optional attachments | Zotero.Translate.Search / .Web |
| `export.note` | `export_note` | Markdown attachment contents | File read |
| `collection.list` | `list_collections` | Collection tree | Zotero.Collections |
| `collection.create` | `create_collection` | Create a collection, optionally nested | Zotero.Collections |
| `collection.addItems` | `add_to_collection` | Add items to a collection | Zotero.Collections |
| `citation.preview` | `—` | Formatted citation text for selected regular items (APA by default) | Zotero.Styles, Zotero.Cite |
| `ui.status` | `get_selection` | Active tab, collection and selection | Zotero.getActiveZoteroPane(), Zotero_Tabs |
| `ui.select` | `select_items` | Select items in the main window | ZoteroPane.selectItems |
| `ui.open` | `open_item` | Select and open an item or note | ZoteroPane.viewItems, Zotero_Tabs |
| `ui.notify` | `notify` | Short in-app message so the person sees what happened | Zotero.ProgressWindow |
| `job.status` | `get_job` | Job status and result | agentJobs |
| `job.cancel` | `cancel_job` | Cancel a queued job | agentJobs |
| `job.wait` | `wait_for_job` | Wait briefly for a job | agentJobs |
<!-- END AGENT VERBS -->

`item.create` accepts the natural shape (`itemType`, `fields`, `creators`, `tags`, `collections`)
and lets Zotero validate and save it. The bridge maps field names through
`Zotero.ItemFields.getID()` rather than writing columns.

`translate.save` is the important one for real work: an agent that has a DOI should not have to
invent a title and authors. It runs the same translators the "Add by Identifier" dialog runs and
returns the created item keys plus which attachments succeeded.

## MCP

`citewell mcp` speaks MCP over stdio (JSON-RPC, `initialize`, `tools/list`, `tools/call`) and maps
each verb to a tool with a JSON schema. The verb list above, the app's dispatcher and the MCP tools
all come from `resource/agent/verbs.json`; `cargo run -p xtask -- agent-docs` regenerates the table
and `validate-agent` fails on drift. The app does not need to embed an MCP server: MCP clients
start local processes, and the CLI already knows how to reach the app. This keeps the app free of
protocol code and lets the same bridge serve CLI scripts, MCP agents, and a future HTTP agent.

Example tools: `search_library`, `get_item`, `create_item`, `update_item`, `save_identifier`,
`attach_file`, `add_note`, `add_to_collection`, `select_items`, `open_item`, `get_selection`,
`get_job`, `wait_for_job`.

`citewell mcp --data-dir <library>` reads the same token file and speaks newline-delimited
JSON-RPC on stdin/stdout. It never prints anything else to stdout; diagnostics go to stderr. A
typical client entry is:

```json
{
  "mcpServers": {
    "citewell": {
      "command": "citewell",
      "args": ["mcp", "--data-dir", "/home/me/CiteWell"]
    }
  }
}
```

## Worked example

A person tells an agent: "Add the DOI 10.1234/example, attach the PDF in Downloads, put it in my
Reading collection, and show me."

1. `translate.save { identifier: "10.1234/example", collections: ["READING"] }` → translator
   creates the item and metadata.
2. `item.attachFile { key, path: "/home/me/Downloads/example.pdf" }` → child attachment, indexed.
3. `item.addNote { key, text: "Read for the methods section." }`.
4. `ui.select { keys: [key] }` and `ui.open { key }` → the window selects the row and opens the
   PDF.
5. `agent-actions.log` records four lines; the item is visible and editable like any other.

## Phases

| Phase | Outcome | Exit criterion |
|---|---|---|
| 1 **built** | `/agent/v2` with token, audit, `ping/search/item/collection/ui` and `item.create/update/addNote`; Preferences → Agent access | A script creates an item, adds a note, selects and opens it; the app shows it; log has entries |
| 2 **built** | `translate.save`, `attachFile`, `attachURL` | DOI → item with PDF, from one command, no manual metadata entry |
| 3 **built** | `citewell mcp` with tool schemas | An MCP client lists tools and completes the worked example end to end |
| 4 **withdrawn (D30)** | Reader-annotation verbs, removed with the PDF layer; `export.note` remains available | An agent exports an item's note to Markdown |

## Non-goals

- Arbitrary JavaScript execution. An agent gets verbs, not `eval`.
- Remote access. The bridge is loopback-only; exposing it to a network is a different product with
  a different security model.
- Bypassing Zotero's data layer. Every write goes through `Zotero.*` save and transaction APIs, so
  notifier events and sync-disabled state behave exactly as they do for a click; undoable writes
  enter the same undo history (D80).
- Replacing the local API. CRUD clients that only need data keep using `/api/`; the bridge is for
  actions that require the running app.

*For the full documentation index, see [index.md](index.md).*
