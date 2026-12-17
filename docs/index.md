# Documentation

CiteWell's documentation, grouped by what you are trying to do. Start with the README if you are
new; start with the agent context if you are working in the repository.

## Documentation index

### Start here

| File | Read it when | Purpose |
|---|---|---|
| `README.md` | first visit | What CiteWell is, install, features and limits |
| `docs/why-citewell.md` | deciding whether CiteWell fits | Full selling points and trade-offs |
| `roadmap.md` | choosing what to work on | Now / Next / Later, not-doing, exit criteria |
| `docs/status.md` | resuming after a break | Current state, next work, pitfalls |
| `docs/status-history.md` | wanting an older handoff | Dated snapshots through 2026-12-14 |

### Working in the repository

| File | Read it when | Purpose |
|---|---|---|
| `AGENTS.md` | working as an AI agent | Agent contract and hard rules |
| `SKILL.md` | an agent needs the compact skill | Self-contained skill definition served for agents (see docs/agent.md) |
| `docs/agent-context.md` | starting any session | Build, test, repository map, state |
| `docs/packaging.md` | building or shipping a release | AppImage pipeline, prerequisites |
| `docs/rust.md` | choosing a language or dependency | Where Rust may land, crates |
| `docs/sync.md` | relating CiteWell to upstream | Branch model; upstream is reference only |
| `docs/upstream-ports.md` | triaging an upstream commit | Per-commit port, coverage and skip ledger |
| `docs/decisions.md` | asking why something is | Decision records and dead ends |
| `docs/plumbing.md` | planning post-R19 refactors | Agent manifest, file plumbing, rules |
| `docs/type-checking.md` | editing JavaScript or adding a module | `tsc` opt-in, scope, limits |
| `docs/failure-triage.md` | triaging a red suite | Known-failure classes, evidence and order |
| `docs/data-hardening.md` | hardening the data layer | Connection ownership, fault injection, invariants; proposed |
| `docs/naming.md` | touching a name, id, path, or URL | What is CiteWell, what must stay `zotero` |
| `docs/branding.md` | titles, icons, installer, channel | Where each piece of branding lives |
| `docs/ui.md` | UI copy, layout, interaction | Rules and their tests |
| `docs/ui-architecture.md` | UI structure decisions | Settings schema, toolkit limits |
| `docs/r19-sync-removal.md` | starting the sync-removal program | Staged deletion, seams, verification |
| `docs/settings.md` | reorganizing settings or adding a pane | Inventory, registry rules, tests |
| `docs/kde-hig-audit.md` | UI polish decisions | HIG conformance |
| `docs/vocabulary.md` | changing user-facing names or localization | Record/reference terms, scope, live string layers |
| `docs/localization-consolidation.md` | planning a single string source | Current layers, locale blocker, options, safe next steps |
| `docs/r42-menu-unification.md` | completed item-menu policy | Inventory, applicability/availability policy, test matrix |
| `docs/r43-keyboard-accessibility.md` | starting the keyboard and accessibility pass | Shortcuts, access keys, focus, Orca, test evidence |
| `docs/r43-keyboard-audit.md` | reviewing the keyboard and accessibility inventory | Current bindings, conflicts, access keys, AT-SPI probe |
| `docs/ublock-spike.md` | Browse content blocking | R38 spike |
| `CLAUDE.md` | needing upstream architecture detail | Zotero's own guide, kept verbatim |

### Using CiteWell

| File | Read it when | Purpose |
|---|---|---|
| `docs/cli.md` | agents and scripting | `citewell` CLI, local API, write authorization |
| `docs/agent.md` | the agent bridge and MCP tools | `/agent/v2`, verb surface, token model |
| `docs/import.md` | importing a Zotero library or changing data paths | Isolation, adopt-copy, merge |
| `docs/notes.md` | changing notes or the editor | File-backed Markdown notes |
| `docs/export.md` | planning a vault export | Obsidian/Markdown export design |
| `docs/libreoffice.md` | working on LibreOffice integration | OXT, protocol, citation, Flatpak safety |
| `docs/libreoffice-parity.md` | building or repairing the LibreOffice adapter | Parity scope, protocol |
| `docs/attention.md` | changing dialogs, activation, or notifications | Attention contract, escalation |
| `docs/connectors.md` | the retired browser connector | Retirement record, 23119 listener |

### Project and legal

| File | Read it when | Purpose |
|---|---|---|
| `docs/index.md` | looking for a document | This index |
| `NOTICE` | redistributing, or asking about attribution | Fork statement, copyright, trademark |
| `COPYING` | legal questions | Full AGPL-3.0 text |

*For the full documentation index, see [index.md](index.md).*
