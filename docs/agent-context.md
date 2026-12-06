# Agent context

Read this after `AGENTS.md`. The README is the human front page; this page holds what an agent
needs before touching code.

CiteWell is a citation catalogue built on Zotero's engine. The base branch is `citewell`. R43
and the English record vocabulary are merged (merges `c42e4e72b` and `156d13932`); release
**`v2026.12.05.001`** was cut from `490050b3d`. The version file is `2026.12.05.SOURCE` between
releases. The branch also carries the 2026-12-05 security sync, citeproc-rs removal, lint cleanup and toolbar IA. A
JavaScript type-check pilot is in place: only first-party ESM files with `// @ts-check` are checked (D76). Current
state and pitfalls: [status.md](status.md).

## Commands

```bash
app/scripts/build_and_run            # build and launch with debug output
cargo run --manifest-path tools/Cargo.toml -p xtask -- build
test/runtests.sh                     # targeted tests, in a built app
test/runtests.sh -k                  # full suite, accepting test/known-failures.txt
```

`-k` is the full-suite gate: every failure must be listed in `test/known-failures.txt`, and any new
failure exits 1. Without `-k`, a batch must be green. The harness closes the main database and
force-closes any connection a test left open, printing its creation stack. A stray modal can outlive
its suite and block shutdown; stub the modal's seam in the suite that triggers it. The full gate's
test command sets `CI=1`, which selects automated mode and skips live-service tests.

There is no JS watcher: rerun `xtask build` after JavaScript changes. Test files are packed into the
app image, so after editing a test run `xtask build` and then `ZOTERO_TEST=1 app/scripts/dir_build -p l -f`
before `test/runtests.sh`.

Gates:

```bash
cargo run --quiet --manifest-path tools/docs-check/Cargo.toml
tsc -p tsconfig.typecheck.json --pretty false
cargo run --quiet --manifest-path tools/Cargo.toml -p xtask -- validate-settings
cargo run --quiet --manifest-path tools/Cargo.toml -p xtask -- validate-agent
cargo run --quiet --manifest-path tools/Cargo.toml -p xtask -- validate-plumbing
cargo run --quiet --manifest-path tools/Cargo.toml -p xtask -- validate-dependencies
cargo run --quiet --manifest-path tools/Cargo.toml -p xtask -- validate-localization
```

## Repository map

| Path | Contents |
|---|---|
| `chrome/` | Application UI and XPCOM |
| `resource/` | Bundled runtime resources, including `settings/panes.json`, `agent/verbs.json` and `keyboard/kde-shortcuts.json` |
| `scss/` | Styles, compiled to CSS during the build |
| `app/` | Packaging and platform runtimes |
| `test/` | Tests and support code |
| `docs/` | Documentation; `research/` is archival |
| `tools/` | Rust tooling |

## Rules that bite

- Read `AGENTS.md` before changing anything; it holds the language, naming and dependency rules.
- Never `rm`. Use Trash. Never interact with `zotero/zotero`.
- Tests use an isolated profile; never point them at the real library.
- Run the full suite on an idle desktop; focus tests depend on window activation and fail en masse
  if another window takes focus.
- Settings are data: change `resource/settings/panes.json`, run the validator, and regenerate the
  inventory with `xtask settings-docs`.
- New ESM code should start with `// @ts-check`; legacy classic scripts are not swept in. See
  [type-checking.md](type-checking.md).
- Release procedure is in [packaging.md](packaging.md); the installed app lives outside the repo.

## Where to look

- Documentation index: [index.md](index.md)
- Current state: [status.md](status.md)
- Why a choice was made: [decisions.md](decisions.md)
- How to build and ship: [packaging.md](packaging.md)
- Data-layer hardening plan: [data-hardening.md](data-hardening.md)
