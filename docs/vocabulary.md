# Vocabulary: records, references and objects

**Status:** English UI rename implemented 2026-12-03. Other locales intentionally keep their
existing vocabulary. Single-source consolidation is a separate, not-yet-approved change.

## Why

A CiteWell library is a catalogue. The thing created by **New record** is a catalogue record — an
index card — not a document or a file. Attachments and notes are objects added to that record.

## User-facing terms

| Term | Meaning |
|---|---|
| **Record** | A library entry: book, article, note, standalone attachment, and so on. |
| **Record type** | The kind of record (book, article, …). Replaces “Item Type.” |
| **Record details** | The details pane for the selected record. |
| **Add to record** | Add a child note or attachment to the selected record. |
| **Reference** | A record as cited in a document or bibliography. Used in citation dialogs instead of “record.” |
| **Attachment / Note** | Objects attached to a record; a standalone note or attachment is itself a record. |

`item` remains the internal vocabulary: `Zotero.Item`, `item.*` API verbs, database columns,
`zotero/item` drag data, and test fixtures are unchanged.

## Scope

- **Changed:** en-US and en-GB user-facing copy in Fluent, properties, DTD and the few hardcoded
  UI strings.
- **Not changed:** de, es-ES, fr-FR, ja-JP, zh-CN, zh-TW. They keep their current translations
  until a translation pass is explicitly planned.
- **Not changed:** access keys, keyboard bindings, schema, sync protocol, local API and MCP verbs.
- **Not changed:** internal identifiers and selectors.

## Source layers

Three layers are live:

1. Fluent `*.ftl` for `data-l10n-id` and `getString()` fallback.
2. `zotero.properties` for synchronous `Zotero.getString()`.
3. `*.dtd` entities for static XUL labels.

`zotero.json` was a stale mirror and was removed on 2026-12-05; the app never loaded it. A
single-source design — likely Fluent plus generated properties/DTD — is being evaluated separately.
`xtask validate-localization` now guards the live layers against new duplicate keys. See
[D74](decisions.md#d74--english-ui-uses-record-item-stays-internal) and
[localization-consolidation.md](localization-consolidation.md).

*For the full documentation index, see [index.md](index.md).*
