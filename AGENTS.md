# Agent contract

Read [docs/agent-context.md](docs/agent-context.md) first: commands, repository map, current state.
[README.md](README.md) is for humans.

## Rules

1. **New code is Rust.** Do not add JavaScript, Python, or shell programs. Markdown, YAML, JSON,
   CSS and HTML are data and are exempt. Tooling lives under `tools/`. Rationale: D4.
2. **Internal identifiers stay `zotero`.** Never rename `chrome://zotero/…`, the `Zotero.*`
   namespace, `APP_ID`, `extensions.zotero.*` keys, the data directory or the sync protocol. See
   [docs/naming.md](docs/naming.md).
3. **Documentation has one index.** New documents go under `docs/`, are registered in
   [docs/index.md](docs/index.md), and carry the back-reference line. `tools/docs-check` enforces
   the budgets and the index.
4. **Leave upstream files alone.** `COPYING`, `CLAUDE.md` and `CONTRIBUTING.md` are upstream's;
   `CLAUDE.md` is Zotero's architecture reference, not our contract.
5. **Never interact with `zotero/zotero`.** Upstream is fetch-only; pushes go to `origin`. No
   upstream issues, PRs, comments or `zotero/zotero#NNN` references.
6. **Port JavaScript seam by seam.** Plan the module, keep JavaScript as the test oracle, prove
   parity before deleting it; no big-bang translation. See [docs/rust.md](docs/rust.md).
7. **Never `rm`; use Trash.** Add no dependencies without approval (D32). External profiles are
   append-only: add our artifact, never rewrite user state. If `agent-toolbelt/AGENTS.md` exists,
   read it before document, PDF, or SVG work.

## Quality gates

Run the gates in `gates.toml`, cheapest first. During work the fast tier is the gate; run the
focused test for the area you touched, not the full suite. Before pushing, merging or handing the
branch back, the full chain must pass on the final tree.

- Do not edit `gates.toml`, `.gates/baseline.json`, `.githooks/*` or
  `tools/policy-exceptions.txt` to make a gate pass.
- Do not add suppression comments (`oxlint-disable`, `eslint-disable`, `#[allow]`, `@ts-ignore`,
  `# noqa`, skip markers).
- Do not weaken, delete or skip a test. Import-only test edits are allowed; a behavior change
  needs the owner's agreement.
- The lint floor (`.gates/baseline.json`) may only go down.
- Receipts go to `.gates/receipts/` (gitignored). If a gate cannot run, say so; never report it
  as passed.

If `lint-skill` is installed, `gate.py run --tier full` then `gate.py verify` is the supported
way. Without it, run the commands in `gates.toml` by hand; the rules still apply.
