---
name: citewell
description: Drive the CiteWell desktop research library — search, create and edit items, resolve DOIs/ISBNs/URLs, attach PDFs, add notes, file items into collections, and select or open them in the app. Use this skill whenever the user wants an agent to work with their CiteWell (or Zotero-style) library, even if they do not say "CiteWell" explicitly, including requests like "add this paper to my library", "file these PDFs", "make a reading list", or "open that item for me".
compatibility: Linux desktop; requires the running CiteWell app and the `citewell` CLI (MCP-capable). DOI/URL lookups need network; no Zotero account or sync is used.
---

# Driving CiteWell

CiteWell is a desktop research manager (a fork of Zotero). The app owns the library; this skill
talks to it through an authenticated loopback bridge. Never read or write `zotero.sqlite` yourself.

## Before anything

1. The CiteWell window must be running. It can be minimised, but not closed.
2. Find the library data directory. The default is `~/CiteWell`; if the person launched with
   `-datadir`, use that path instead.
3. Check the connection:

```bash
export CITEWELL_DATA_DIR="$HOME/CiteWell"
citewell agent ping
```

`{"version":2,"capabilities":[...]}` means you are ready. `cannot read the agent token` means the
app has never run with that data directory, or the path is wrong. `Connection refused` means
CiteWell is not running.

The token is read from `<data-dir>/agent-token`. Never print it or put it in a prompt.

## Preferred connection: MCP

Start the MCP server and use its tools:

```bash
citewell mcp --data-dir "$CITEWELL_DATA_DIR"
```

MCP client entry:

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

The server speaks newline-delimited JSON-RPC on stdio. Use the tools below; do not shell out to
`citewell` as well.

## Tools

| Tool | Arguments | When |
|---|---|---|
| `citewell_status` | — | Verify the app and version |
| `search_library` | `query`, `limit?` | Always search before creating |
| `get_item` | `key` | Fields, creators, tags, notes, attachments and the current `etag` |
| `save_identifier` | `identifier`, `collections?`, `saveAttachments?`, `requestId?` | DOI, ISBN, PMID or page URL → real metadata; with `requestId`, returns a job |
| `create_item` | `itemType`, `fields`, `creators?`, `tags?`, `collections?`, `requestId?` | Manual item when no identifier exists |
| `update_item` | `key`, `ifMatch`, `fields?`, `creators?`, `tags?` | Fill or correct fields; `ifMatch` is the `etag` from `get_item` |
| `add_note` | `key`, `text`, `requestId?` | Child `.md` file attachment; with `requestId`, returns a job |
| `attach_file` | `key`, `path`, `title?`, `requestId?` | Import a PDF/file already on disk; with `requestId`, returns a job |
| `attach_url` | `key`, `url`, `title?`, `requestId?` | Linked URL attachment; with `requestId`, returns a job |
| `export_note` | `key` | Markdown note file contents |
| `list_collections` | — | Collection tree |
| `create_collection` | `name`, `parentKey?`, `requestId?` | New collection |
| `add_to_collection` | `collectionKey`, `itemKeys` | File existing items |
| `get_selection` | — | What the person has selected |
| `select_items` | `keys` | Show items in the window |
| `open_item` | `key` | Open item/note/PDF |
| `notify` | `text` | Short message in the app |
| `get_job` | `jobID` or `requestId` | Status and result of a long write |
| `cancel_job` | `jobID` or `requestId` | Cancel a queued job; running jobs cannot be cancelled |
| `wait_for_job` | `jobID` or `requestId`, `timeout?` | Wait up to 25 seconds; `timedOut` means it is still running |

`create_item` and `create_collection` accept an optional `requestId`. Reusing a key with the same
payload returns the first result; reusing it with a different payload, method or scope is a 409.
`add_note`, `attach_file`, `attach_url` and `save_identifier` also accept `requestId`; with one they
return `{ "jobID": "...", "status": "queued" }` and run in the background. Poll `get_job`, or use
`wait_for_job`; `cancel_job` only works while the job is queued. A job left running when the app
restarts is marked `interrupted`; inspect before starting another.

## A good working loop

1. **Search first.** Duplicate items are easy to create accidentally. Search by title, author,
   DOI, ISBN or a distinctive phrase.
2. **Prefer `save_identifier`.** For a DOI/ISBN/PMID/URL it creates correct metadata and optional
   attachments. Do not invent titles or authors.
3. **Then enrich.** Fetch the item with `get_item`, then pass its `etag` as `ifMatch` to
   `update_item`; use `add_note` for reading notes and `attach_file` for a PDF path.
4. **File it.** Use `add_to_collection` with the collection key; create a collection first if
   needed.
5. **Show the result.** `select_items` and `open_item` put the item in front of the person;
   `notify` explains what you did.

Example: “Add 10.1038/nphys1170, attach ~/Downloads/paper.pdf, and show me.”

1. `save_identifier { "identifier": "10.1038/nphys1170" }`
2. `attach_file { "key": "<returned key>", "path": "/home/me/Downloads/paper.pdf" }`
3. `select_items { "keys": ["<key>"] }`
4. `open_item { "key": "<key>" }`

## Rules

- **Never touch `~/Zotero`, the Zotero profile, or a Zotero instance’s port 23119.** CiteWell’s
  data is `~/CiteWell`, profile `~/.config/citewell/profile`, and its agent bridge is port 23120.
  It may listen on 23119 only for Zotero’s browser connector; that is not your route.
- **There is no delete or empty-trash verb.** Anything destructive stays a human action in the
  app. Never read or write `zotero.sqlite` or `ftindex` directly.
- **A completed write can be undone by the person.** Undo covers item/collection creation and
  updates, collection membership, Markdown notes and file/URL attachments; it moves new records to
  the trash. Files copied or moved into storage are not restored. `save_identifier` is not undoable.
  A cached `requestId` still returns the old result after an undo, so inspect the item before
  assuming it is active.
- **Read before update.** `update_item` requires the `etag` from `get_item` as `ifMatch`. A 409
  means the item changed; fetch it again and reapply. An exact retry with the old etag is a 200
  no-op only when the item already matches your payload.
- **Absolute paths only** for `attach_file`. Files are copied into CiteWell storage; the original
  is left alone.
- **Use Zotero field names** (`title`, `date`, `publicationTitle`, `DOI`, `url`, `abstractNote`,
  …) and item types (`book`, `journalArticle`, `preprint`, `webpage`, …).
- **If a tool returns `isError: true`**, read the message. A 401 means the token changed; ask the
  person to copy the current token from Preferences → Agent access. A 409 on `update_item` is a
  real conflict. `outcome unknown:` (CLI exit 4) means the request may have run; inspect with
  `search_library` or `get_item` before retrying. A connection error means the app is not running.
- **`save_identifier` can partly succeed.** If the result has `failures`, the items in `items`
  already exist; do not retry the whole identifier list blindly.
- **A long write without `requestId` is still synchronous** and can outlive the client timeout.
  After a lost reply, treat it as outcome unknown; never replay it automatically.
- **Do not batch blindly.** Create one item, check its key and fields, then continue. This keeps
  failures small and reversible.
- **`export_note`** takes a Markdown attachment key and returns its file contents; it does not write a file.
- **Markdown only.** Notes are `.md` file attachments; do not send HTML or expect an in-app editor.

## CLI fallback

If MCP is unavailable, the same bridge is reachable one call at a time:

```bash
citewell agent search --params '{"query":"attention","limit":5}'
citewell agent translate.save --params '{"identifier":"10.1038/nphys1170"}'
citewell agent item.attachFile --params '{"key":"ABCD1234","path":"/home/me/paper.pdf"}'
# item.get returns the etag; item.update requires it as ifMatch
citewell agent item.update --params '{"key":"ABCD1234","ifMatch":"<etag>","fields":{"date":"2026"}}'
citewell agent ui.notify --params '{"text":"Added the paper"}'
```

Method names are the bridge names, not the MCP tool names. Prefer MCP when it is available.
Without `requestId`, writes are synchronous; with one, the long writes return a job. A lost reply
after any write is an unknown outcome, so inspect before retrying.

More detail: `docs/agent.md` and `docs/cli.md` in the CiteWell repository.
