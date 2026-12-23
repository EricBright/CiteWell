# Keeping CiteWell in sync with Zotero

CiteWell tracks a stable upstream line and keeps one branch clean, so that "bring in a useful
Zotero fix" is a reviewed cherry-pick, not a wholesale merge.

## Branch model

| Branch | Tracks | Purpose | Rule |
|---|---|---|---|
| `main` | `upstream/main` | Reference mirror of Zotero's development line (12.0) | Fast-forward only; never commit |
| `citewell` | `upstream/10.0` | The product: CiteWell's changes live here | All work happens here; upstream is reference only (D28) |

`main` exists so you can read what upstream is doing without switching your working branch.
`citewell` is cut from the stable line because that is what you actually run; see
[decisions.md](decisions.md) D1.

As of 2026-12-21, upstream's `main` is the 12.0 development line and `11.0` is the stable branch;
`10.0` is the line CiteWell tracks (D1). Fetch `upstream/11.0` as a nearer reference when
comparing a change that is not on 10.0.

## One-time setup

```bash
git remote add upstream https://github.com/zotero/zotero.git   # already configured in this clone
git fetch upstream 10.0 11.0 main
git switch -c citewell upstream/10.0
git submodule update --init --recursive
git config core.hooksPath .githooks   # enables the tracked commit checks locally
```

## Upstream is reference only

CiteWell does not merge upstream (D28). Do not run a routine merge, do not update submodule
pointers to follow upstream, and do not run npm to reconcile a package tree (D32).

If a specific upstream file is ever needed, read it without changing the branch:

```bash
git fetch upstream 10.0
git show upstream/10.0:path/to/file
```

Adapt what is useful in a normal CiteWell commit. A wholesale merge would import architecture and
dependencies this project has deliberately removed.

## Submodules

Fifteen submodules, several with nested ones. Upstream updates their pinned commits often, and a
sync that changes a pointer without updating the checkout leaves the tree inconsistent in a way
that only fails at runtime.

```bash
git submodule status                        # entries starting with '-' are not initialized
git submodule update --init --recursive     # after any submodule change
```

Never edit files inside a submodule from this repo: commit there, or the change is invisible to
everyone else.

## CI on a fork

GitHub marks Zotero's `ci.yml` as `disabled_fork` on forked repositories, so it never runs
here and no longer needs to be defended against. What runs instead:

| Workflow | Trigger | What it proves |
|---|---|---|
| `docs.yml` | every push | README budget, index completeness, back-references (Rust gate) |
| `codeql.yml` | push to `main` or `citewell` | static analysis for actions, JS/TS and Python |

Workflows are taken from the branch being pushed, so configuration meant to run on
`citewell` must exist on `citewell` — not only on `main`. `main` stays a mirror; workflow
changes belong to the product branch.

## Firefox ESR upgrades

CiteWell's Linux build is on **153.9.0esr** (D15), while `upstream/10.0` stays on 140.x. The
runtime is therefore our own port, not something a routine sync brings in. When upstream `main`
moves to the next ESR, or when a new ESR patch needs the same treatment:

```bash
git log --oneline main --grep=fx153          # the port series to adapt for the new branch
# bump GECKO_VERSION_LINUX and application.ini Min/Max
app/scripts/fetch_xulrunner -p l -a x86_64   # downloads and patches the runtime in place
gio trash -f build
cargo run --manifest-path tools/Cargo.toml -p xtask -- build
app/scripts/dir_build -p l
cargo run --manifest-path tools/Cargo.toml -p xtask -- appimage
```

`fetch_xulrunner` aborts on the first pattern that the new Gecko moved or removed; each abort names
the file and the missing line. Take the replacement from the matching upstream `fxN` commit rather
than inventing one, and port the app-side commits in the same series. Then run
`test/runtests.sh searchTest.js advancedSearchTest.js pluginAPITest.js` and open the AppImage
before committing.

Cadence is the working rule in D79: a security-only release on the pinned branch is rebuilt and
published within about two weeks, and the tripwire issue is closed by the release that ships it. A
branch transition waits for upstream's matching `fxNNN` series.

The weekly tripwire reads `GECKO_VERSION_LINUX` from `app/config.sh` and compares it with
Mozilla's `FIREFOX_ESR`. GitHub can disable or drop a scheduled workflow on a fork; if the weekly
run is missing, dispatch it with `gh workflow run esr-tripwire.yml --ref citewell`.

## Conflict policy for selective picks

| File | Resolution |
|---|---|
| `README.md`, `AGENTS.md`, `NOTICE`, `docs/**`, `roadmap.md` | Ours. They are CiteWell's; upstream has no equivalent. Re-check whether upstream's README gained a fact worth copying |
| `.gitmodules` | Ours. Submodule pins move only as a deliberate, separate change — never to follow upstream |
| `COPYING`, `CLAUDE.md`, `CONTRIBUTING.md` | Theirs, untouched. If upstream changes them, take upstream |
| `.github/workflows/**` | Decide per change. Upstream CI targets their infrastructure; keep only jobs that make sense here |
| Code | Resolve toward upstream function + our change, then run the tests. If a conflict is structural, record the reasoning in [decisions.md](decisions.md) |

## Push safety

`zotero/zotero` is a source of changes, never a destination. The clone is configured so that a
mistake fails loudly rather than silently aiming at upstream:

| Setting | Value | Why |
|---|---|---|
| `remote.upstream.pushurl` | `DISABLED` | `git push upstream` fails immediately; fetching still works |
| `remote.pushDefault` | `origin` | A bare `git push` can only reach the fork |
| `gh` default repository | `EricBright/CiteWell` | `gh pr create` cannot target upstream by accident |
| Branch tracking | `citewell` → `origin/citewell` | `git push` and `git pull` stay on the fork |

`tools/docs-check` reads `.git/config` and fails if any remote's effective push target points at
`zotero/zotero`. To restore a fetch-only upstream after a clone:

```bash
git remote add upstream https://github.com/zotero/zotero.git
git remote set-url --push upstream DISABLED
git config remote.pushDefault origin
gh repo set-default EricBright/CiteWell
```

### What configuration cannot stop

The remote settings above stop accidental *pushes*. They do not stop everything, and pretending
otherwise would be worse than saying so:

| Path | Reachable by accident? | Control |
|---|---|---|
| `git push upstream` | No — push URL is `DISABLED` | Repository config + docs-check |
| `gh pr create` / `gh issue create -R zotero/zotero` | Only if `-R` is typed explicitly | `gh` default is the fork |
| Browser "Contribute" / "New issue" on their repo | Yes, by clicking | Deliberate action only |
| `zotero/zotero#123` in a commit or issue title | Yes | Never write upstream issue numbers; link to zotero.org instead |
| `@`-mentioning a Zotero maintainer | Yes | Do not; mentions notify regardless of repository |

The durable control is credential scope, not discipline: a **fine-grained token limited to
`EricBright/CiteWell`** cannot push, open issues, or comment anywhere else, even if a command is
mistyped. `gh auth status` shows whether the current token is user-wide OAuth (`gho_…`) or scoped.

## Cadence

Review upstream when a specific fix is needed, or at a low-frequency maintenance point. Do not
schedule a routine merge: fetch `upstream/10.0` (and `upstream/11.0` or `upstream/main` for
reference), read the log, and cherry-pick only reviewed commits with `-x`. Fast-forward the
`main` mirror to `upstream/main` during the same review. Record every reviewed commit, including
skipped and not-taken ones, in [upstream-ports.md](upstream-ports.md). A pick that is structural,
or that conflicts badly, belongs in a decision record — not in a bulk merge.

## When something goes wrong

```bash
git cherry-pick --abort              # before committing the pick
git reset --hard <pre-pick-commit>   # undo a completed but unverified pick
git reflog                           # find the pre-pick state
```

Verify with a build before deleting the backup branch; a pick that compiles is not the same as a
pick that runs.

*For the full documentation index, see [index.md](index.md).*
