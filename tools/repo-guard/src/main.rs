// Copyright © 2026 Eric Bright
// This file is part of CiteWell, a fork of Zotero.
// Licensed under the GNU Affero General Public License, version 3 or later.
// See COPYING and NOTICE.

//! Dependency-free guard for the CiteWell dependency freeze (D32) and the
//! Rust-first language policy (D4, D12, D38).
//!
//! It rejects staged changes that would reintroduce a package manager or a
//! tracked dependency tree, checks that the repository's npm configuration
//! stays fail-closed, and keeps the opt-in type-check ratchet from shrinking.
//!
//! Usage, from the repository root:
//!
//! ```text
//! cargo run --quiet --manifest-path tools/Cargo.toml -p repo-guard -- --staged
//! cargo run --quiet --manifest-path tools/Cargo.toml -p repo-guard -- --range BASE..HEAD
//! ```

use std::path::Path;
use std::process::{Command, ExitCode};

const LOCKFILES: [&str; 2] = ["package-lock.json", "npm-shrinkwrap.json"];
const NPM_CONFIG: &str = ".npmrc";
const EXCEPTIONS_FILE: &str = "tools/policy-exceptions.txt";
const DECISIONS_FILE: &str = "docs/decisions.md";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut mode = Mode::Staged;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--staged" => mode = Mode::Staged,
            "--range" => {
                i += 1;
                match args.get(i) {
                    Some(range) => mode = Mode::Range(range.clone()),
                    None => return fail("--range needs BASE..HEAD"),
                }
            }
            "--help" | "-h" => {
                println!("usage: repo-guard [--staged | --range BASE..HEAD]");
                return ExitCode::SUCCESS;
            }
            other => return fail(&format!("unknown argument: {other}")),
        }
        i += 1;
    }

    let mut problems = Vec::new();
    let changed = match mode.clone() {
        Mode::Staged => git_lines(&["diff", "--cached", "--name-only", "--diff-filter=ACMRD"]),
        Mode::Range(range) => git_lines(&["diff", "--name-only", "--diff-filter=ACMRD", &range]),
    };
    let changed = match changed {
        Ok(lines) => lines,
        Err(error) => return fail(&error),
    };

    let changes = match git_changes(&mode) {
        Ok(changes) => changes,
        Err(error) => return fail(&error),
    };
    match typecheck_ratchet(&mode, &changes) {
        Ok(mut problems_now) => problems.append(&mut problems_now),
        Err(error) => return fail(&error),
    }

    for path in &changed {
        if (path == "package.json" || LOCKFILES.contains(&path.as_str()))
            && !Path::new(path).exists()
        {
            // Removing the retired npm metadata is allowed; reintroducing it is not.
            continue;
        }
        if path == "package.json" {
            match package_scripts_only(&mode) {
                Ok(true) => continue,
                Ok(false) => {
                    problems.push(format!(
                        "{path}: only the scripts block may change; dependencies are frozen (D32)"
                    ));
                    continue;
                }
                Err(error) => return fail(&error),
            }
        }
        if let Some(reason) = forbidden_path(path) {
            problems.push(format!("{path}: {reason}"));
        }
    }

    let added = match mode.clone() {
        Mode::Staged => git_name_status(&["diff", "--cached", "--name-status", "--diff-filter=A"]),
        Mode::Range(range) => {
            git_name_status(&["diff", "--name-status", "--diff-filter=A", &range])
        }
    };
    let added = match added {
        Ok(lines) => lines,
        Err(error) => return fail(&error),
    };
    let exceptions = match load_exceptions() {
        Ok(exceptions) => exceptions,
        Err(error) => return fail(&error),
    };
    for path in added {
        if let Some(language) = code_language(&path) {
            let decision = exceptions
                .iter()
                .find(|(_, allowed)| allowed == &path)
                .map(|(decision, _)| decision.clone());
            match decision {
                Some(decision) if decision_exists(&decision) => {}
                Some(decision) => problems.push(format!(
                    "{path}: exception names unknown decision {decision}; add the decision record"
                )),
                None => problems.push(format!(
                    "{path}: new {language} file; Rust is the default (D4/D12). Stop and ask, or add an explicit path to {EXCEPTIONS_FILE} with an accepted decision"
                )),
            }
        }
    }

    if let Ok(tracked) = git_lines(&["ls-files", "--", "node_modules", "**/node_modules/**"]) {
        for path in tracked {
            problems.push(format!("{path}: tracked node_modules are forbidden (D32)"));
        }
    }

    match std::fs::read_to_string(NPM_CONFIG) {
        Ok(text) if npm_config_is_fail_closed(&text) => {}
        Ok(_) => problems.push(format!(
            "{NPM_CONFIG}: must set offline=true and an unreachable loopback registry (D32)"
        )),
        Err(_) => problems.push(format!(
            "{NPM_CONFIG}: missing or unreadable; npm must fail closed (D32)"
        )),
    }

    if problems.is_empty() {
        println!("repo-guard: dependency freeze and language policy hold");
        ExitCode::SUCCESS
    } else {
        for problem in &problems {
            eprintln!("error: {problem}");
        }
        eprintln!("repo-guard: {} problem(s); see D4/D12/D32/D76", problems.len());
        ExitCode::FAILURE
    }
}

fn git_name_status(args: &[&str]) -> Result<Vec<String>, String> {
    let output = Command::new("git")
        .args(args)
        .output()
        .map_err(|error| format!("could not run git: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "git {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.split_once('\t').map(|(_, path)| path.to_string()))
        .filter(|path| !path.is_empty())
        .collect())
}

fn code_language(path: &str) -> Option<&'static str> {
    for (extension, language) in [
        (".js", "JavaScript"),
        (".jsx", "JavaScript"),
        (".mjs", "JavaScript"),
        (".cjs", "JavaScript"),
        (".py", "Python"),
        (".sh", "shell"),
    ] {
        if path.ends_with(extension) {
            return Some(language);
        }
    }
    None
}

fn repo_file(path: &str) -> std::path::PathBuf {
    if let Ok(output) = Command::new("git")
        .args(["rev-parse", "--show-toplevel"])
        .output()
    {
        if output.status.success() {
            let root = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !root.is_empty() {
                return std::path::Path::new(&root).join(path);
            }
        }
    }
    std::path::PathBuf::from(path)
}

fn load_exceptions() -> Result<Vec<(String, String)>, String> {
    let text = match std::fs::read_to_string(repo_file(EXCEPTIONS_FILE)) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("{EXCEPTIONS_FILE}: {error}")),
    };
    let mut exceptions = Vec::new();
    for (number, line) in text.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        let decision = parts.next().unwrap_or("");
        let path = parts.next().unwrap_or("");
        if decision.is_empty() || path.is_empty() || parts.next().is_some() {
            return Err(format!(
                "{EXCEPTIONS_FILE}:{}: expected '<decision> <path>'",
                number + 1
            ));
        }
        exceptions.push((decision.to_string(), path.to_string()));
    }
    Ok(exceptions)
}

fn decision_exists(decision: &str) -> bool {
    std::fs::read_to_string(repo_file(DECISIONS_FILE))
        .map(|text| text.contains(&format!("## {decision}")))
        .unwrap_or(false)
}

#[derive(Clone)]
enum Mode {
    Staged,
    Range(String),
}

fn fail(message: &str) -> ExitCode {
    eprintln!("error: {message}");
    ExitCode::FAILURE
}

fn git_lines(args: &[&str]) -> Result<Vec<String>, String> {
    let output = Command::new("git")
        .args(args)
        .output()
        .map_err(|error| format!("could not run git: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "git {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_string)
        .collect())
}

fn package_scripts_only(mode: &Mode) -> Result<bool, String> {
    let (old_spec, new_spec) = match mode {
        Mode::Staged => ("HEAD:package.json".to_string(), ":package.json".to_string()),
        Mode::Range(range) => {
            let (base, head) = range_ends(range)?;
            (
                format!("{base}:package.json"),
                format!("{head}:package.json"),
            )
        }
    };
    let old = git_show(&old_spec)?;
    let new = git_show(&new_spec)?;
    Ok(outside_scripts(&old) == outside_scripts(&new))
}

fn git_show(spec: &str) -> Result<String, String> {
    let output = Command::new("git")
        .args(["show", spec])
        .output()
        .map_err(|error| format!("could not run git show: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "git show {spec} failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn range_ends(range: &str) -> Result<(String, String), String> {
    if let Some((base, head)) = range.split_once("...") {
        Ok((base.to_string(), head.to_string()))
    }
    else if let Some((base, head)) = range.split_once("..") {
        Ok((base.to_string(), head.to_string()))
    }
    else {
        Err(format!("invalid range: {range}"))
    }
}

struct Change {
    old: Option<String>,
    new: Option<String>,
}

/// Staged or range changes with rename detection, so a checked file that is
/// renamed and loses its pragma is caught rather than treated as a new path.
fn git_changes(mode: &Mode) -> Result<Vec<Change>, String> {
    let args = match mode {
        Mode::Staged => vec![
            "diff",
            "--cached",
            "--name-status",
            "-M",
            "--diff-filter=ACMRD",
        ],
        Mode::Range(range) => vec![
            "diff",
            "--name-status",
            "-M",
            "--diff-filter=ACMRD",
            range.as_str(),
        ],
    };
    let output = Command::new("git")
        .args(&args)
        .output()
        .map_err(|error| format!("could not run git: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "git {} failed: {}",
            args.join(" "),
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    let mut changes = Vec::new();
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        let fields: Vec<&str> = line.split('\t').collect();
        if fields.len() < 2 {
            continue;
        }
        let status = fields[0].chars().next().unwrap_or(' ');
        let change = match status {
            'A' => Change {
                old: None,
                new: Some(fields[1].to_string()),
            },
            'D' => Change {
                old: Some(fields[1].to_string()),
                new: None,
            },
            'R' | 'C' => Change {
                old: Some(fields[1].to_string()),
                new: fields.get(2).map(|path| path.to_string()),
            },
            _ => Change {
                old: Some(fields[1].to_string()),
                new: Some(fields[1].to_string()),
            },
        };
        changes.push(change);
    }
    Ok(changes)
}

/// The type-check ratchet only grows. A checked first-party module that loses
/// its pragma, including through a rename, would silently leave the gate.
fn typecheck_ratchet(mode: &Mode, changes: &[Change]) -> Result<Vec<String>, String> {
    let (old_prefix, new_prefix) = match mode {
        Mode::Staged => ("HEAD:".to_string(), ":".to_string()),
        Mode::Range(range) => {
            let (base, head) = range_ends(range)?;
            (format!("{base}:"), format!("{head}:"))
        }
    };
    let mut problems = Vec::new();
    for change in changes {
        let Some(old_path) = &change.old else {
            continue;
        };
        if !typechecked_path(old_path) {
            continue;
        }
        let old = match git_show(&format!("{old_prefix}{old_path}")) {
            Ok(text) => text,
            Err(_) => continue,
        };
        if !has_typecheck(&old) {
            continue;
        }
        // A deletion removes the file, not just the pragma; that is a visible change.
        let Some(new_path) = &change.new else {
            continue;
        };
        let new = git_show(&format!("{new_prefix}{new_path}"))?;
        if !has_typecheck(&new) {
            let label = if old_path == new_path {
                old_path.clone()
            }
            else {
                format!("{old_path} -> {new_path}")
            };
            problems.push(format!(
                "{label}: lost @ts-check; the type-check ratchet only grows (D76)"
            ));
        }
    }
    Ok(problems)
}

fn typechecked_path(path: &str) -> bool {
    path.starts_with("chrome/content/zotero/")
        && path.ends_with(".mjs")
        && !path.starts_with("chrome/content/zotero/xpcom/translate/")
        && !path.starts_with("chrome/content/zotero/xpcom/utilities/")
}

fn has_typecheck(text: &str) -> bool {
    text.lines().any(|line| line.trim() == "// @ts-check")
}

fn outside_scripts(text: &str) -> String {
    let mut result = String::new();
    let mut in_scripts = false;
    let mut depth = 0i32;
    for line in text.lines() {
        let trimmed = line.trim();
        if !in_scripts && trimmed.starts_with("\"scripts\"") {
            in_scripts = true;
            depth = line.matches('{').count() as i32 - line.matches('}').count() as i32;
            continue;
        }
        if in_scripts {
            depth += line.matches('{').count() as i32;
            depth -= line.matches('}').count() as i32;
            if depth <= 0 {
                in_scripts = false;
            }
            continue;
        }
        result.push_str(trimmed);
        result.push('\n');
    }
    result
}

fn forbidden_path(path: &str) -> Option<&'static str> {
    if path == "package.json" {
        return Some("package changes are frozen; consult the owner (D32)");
    }
    if LOCKFILES.contains(&path) {
        return Some("lockfile changes are frozen; npm is retired (D32)");
    }
    if path == "node_modules"
        || path.starts_with("node_modules/")
        || path.contains("/node_modules/")
    {
        return Some(
            "tracked node_modules are forbidden; the dependency tree stays untracked (D32)",
        );
    }
    None
}

fn npm_config_is_fail_closed(text: &str) -> bool {
    let mut offline = false;
    let mut loopback = false;
    let mut scripts = false;
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with('#') || line.is_empty() {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let value = value.trim();
        match key.trim() {
            "offline" => offline = value.eq_ignore_ascii_case("true"),
            "registry" => {
                loopback =
                    value.starts_with("http://127.0.0.1:") || value.starts_with("http://[::1]:");
            }
            "ignore-scripts" => scripts = value.eq_ignore_ascii_case("true"),
            _ => {}
        }
    }
    offline && loopback && scripts
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn package_and_lockfiles_are_forbidden() {
        assert!(forbidden_path("package.json").is_some());
        assert!(forbidden_path("package-lock.json").is_some());
        assert!(forbidden_path("npm-shrinkwrap.json").is_some());
        assert!(forbidden_path("notes.md").is_none());
    }

    #[test]
    fn nested_node_modules_are_forbidden() {
        assert!(forbidden_path("node_modules/x/index.js").is_some());
        assert!(forbidden_path("tools/node_modules/x").is_some());
        assert!(forbidden_path("docs/node_modules.md").is_none());
    }

    #[test]
    fn attention_exception_has_a_decision_record() {
        let exceptions = load_exceptions().expect("exception manifest");
        assert!(exceptions.iter().any(|(decision, path)| {
            decision == "D38" && path == "chrome/content/zotero/xpcom/attention.js"
        }));
        assert!(decision_exists("D38"));
    }

    #[test]
    fn new_code_languages_are_recognized() {
        assert_eq!(code_language("a.js"), Some("JavaScript"));
        assert_eq!(code_language("a.mjs"), Some("JavaScript"));
        assert_eq!(code_language("a.py"), Some("Python"));
        assert_eq!(code_language("a.sh"), Some("shell"));
        assert_eq!(code_language("a.rs"), None);
        assert_eq!(code_language("a.json"), None);
    }

    #[test]
    fn npmrc_must_fail_closed() {
        assert!(npm_config_is_fail_closed(
            "offline=true\nregistry=http://127.0.0.1:9/\nignore-scripts=true\n"
        ));
        assert!(!npm_config_is_fail_closed(
            "offline=false\nregistry=https://registry.npmjs.org/\nignore-scripts=true\n"
        ));
        assert!(!npm_config_is_fail_closed("offline=true\n"));
    }

    #[test]
    fn typecheck_pragma_is_detected() {
        assert!(has_typecheck("// @ts-check\n"));
        assert!(has_typecheck("  // @ts-check\n"));
        assert!(!has_typecheck("// @ts-checked\n"));
        assert!(!has_typecheck("const x = 1;\n"));
    }

    #[test]
    fn typecheck_scope_is_first_party_mjs() {
        assert!(typechecked_path("chrome/content/zotero/x.mjs"));
        assert!(typechecked_path("chrome/content/zotero/elements/x.mjs"));
        assert!(!typechecked_path("chrome/content/zotero/x.js"));
        assert!(!typechecked_path("chrome/content/zotero/xpcom/translate/x.mjs"));
        assert!(!typechecked_path("chrome/content/zotero/xpcom/utilities/x.mjs"));
        assert!(!typechecked_path("resource/vs/x.mjs"));
    }
}
