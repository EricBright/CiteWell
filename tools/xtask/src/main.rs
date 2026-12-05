// Copyright © 2026 Eric Bright
// This file is part of CiteWell, a fork of Zotero.
// Licensed under the GNU Affero General Public License, version 3 or later.
// See COPYING and NOTICE.

//! CiteWell build orchestration.
//!
//! Everything here is a thin Rust driver over tools that already exist. The
//! goal is not to reimplement `appimagetool` or `mksquashfs`, but to make the
//! packaging steps explicit, checkable and reproducible — and to keep the
//! CiteWell-specific logic out of upstream's shell scripts.

mod build;
mod localization;

/// What Gear Lever and AppImageUpdate read out of the AppImage. `latest` is GitHub's
/// newest stable release, so a test build must be published as a prerelease to stay
/// out of it.
const UPDATE_INFORMATION: &str =
    "gh-releases-zsync|EricBright|CiteWell|latest|CiteWell-*x86_64.AppImage.zsync";

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

const USAGE: &str = "\
usage: cargo run -p xtask -- <command>

commands:
  appimage    assemble and package the staged Linux build as an AppImage
  build       copy JS/test data, apply patches, symlink, and compile Sass
  sass        compile scss/ into build/ (replaces Node Sass)
  settings-docs      write the generated catalog block in docs/settings.md
  validate-settings  validate resource/settings/panes.json and its generated block
  agent-docs         write the generated verb table in docs/agent.md
  validate-agent     validate resource/agent/verbs.json and its generated block
  validate-plumbing  check that OS.File/OS.Path use has not grown
  validate-dependencies  check the loader and UI-SQL ceilings (A3)
  validate-localization  check duplicate keys across Fluent, properties and DTD
  help        show this message
";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("appimage") => appimage(),
        Some("build") => build::build(),
        Some("sass") => sass(),
        Some("settings-docs") => settings_docs(),
        Some("validate-settings") => validate_settings(),
        Some("agent-docs") => agent_docs(),
        Some("validate-agent") => validate_agent(),
        Some("validate-plumbing") => validate_plumbing(),
        Some("validate-dependencies") => validate_dependencies(),
        Some("validate-localization") => localization::validate(),
        Some("help") | Some("--help") | Some("-h") | None => {
            print!("{USAGE}");
            ExitCode::SUCCESS
        }
        Some(other) => {
            eprintln!("xtask: unknown command '{other}'\n\n{USAGE}");
            ExitCode::FAILURE
        }
    }
}

fn sass() -> ExitCode {
    match sass_inner() {
        Ok(count) => {
            println!("sass: {count} files");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("xtask: {error}");
            ExitCode::FAILURE
        }
    }
}

pub(crate) fn sass_inner() -> Result<usize, String> {
    let root = repo_root();
    let source_root = root.join("scss");
    let build_root = root.join("build");
    let mut entries = Vec::new();
    collect_scss_entries(&source_root, &mut entries)?;
    entries.sort();

    let count = entries.len();
    let options = grass::Options::default().style(grass::OutputStyle::Compressed);
    for source in entries {
        let relative = source
            .strip_prefix(&source_root)
            .map_err(|e| format!("mapping {}: {e}", source.display()))?;
        let stem = relative
            .file_stem()
            .and_then(|s| s.to_str())
            .ok_or_else(|| format!("non-UTF-8 Sass filename: {}", source.display()))?;

        let (platform, stem) = match stem.rsplit_once('-') {
            Some((name, platform @ ("win" | "mac" | "unix"))) => (Some(platform), name),
            _ => (None, stem),
        };
        let dest = if let Some(platform) = platform {
            build_root
                .join("chrome/content/zotero-platform")
                .join(platform)
                .join(relative.parent().unwrap_or(Path::new("")))
                .join(format!("{stem}.css"))
        } else {
            build_root
                .join("chrome/skin/default/zotero")
                .join(relative.parent().unwrap_or(Path::new("")))
                .join(format!("{stem}.css"))
        };
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("creating {}: {e}", parent.display()))?;
        }
        let css = grass::from_path(&source, &options)
            .map_err(|e| format!("compiling {}: {e}", source.display()))?;
        fs::write(&dest, css).map_err(|e| format!("writing {}: {e}", dest.display()))?;
        // Source maps were development-only and are not consumed by the app.
        let map = PathBuf::from(format!("{}.map", dest.display()));
        let _ = fs::remove_file(map);
    }
    Ok(count)
}

fn collect_scss_entries(dir: &Path, out: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("reading {}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("reading {}: {e}", dir.display()))?;
        let path = entry.path();
        if path.is_dir() {
            collect_scss_entries(&path, out)?;
        } else if path.extension().and_then(|e| e.to_str()) == Some("scss")
            && !path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .starts_with('_')
        {
            out.push(path);
        }
    }
    Ok(())
}


fn validate_dependencies() -> ExitCode {
    let root = repo_root();
    let loader_path = root.join("chrome/content/zotero/zotero.mjs");
    let loader = match fs::read_to_string(&loader_path) {
        Ok(text) => text,
        Err(e) => {
            eprintln!("xtask: reading {}: {e}", loader_path.display());
            return ExitCode::FAILURE;
        }
    };
    let loader_entries = loader
        .lines()
        .filter(|line| {
            let trimmed = line.trim();
            trimmed.starts_with('\'') && trimmed.trim_end_matches(',').ends_with('\'')
        })
        .count() as u64;

    let mut ui_db_references = 0u64;
    let mut scan = |dir: &Path| {
        let Ok(entries) = fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("js") {
                continue;
            }
            if let Ok(text) = fs::read_to_string(&path) {
                ui_db_references += text.matches("Zotero.DB.").count() as u64;
            }
        }
    };
    scan(&root.join("chrome/content/zotero"));
    scan(&root.join("chrome/content/zotero/preferences"));
    scan(&root.join("chrome/content/zotero/elements"));

    let baseline_path = root.join("tools/dependency-baseline.json");
    let baseline: serde_json::Value = match fs::read_to_string(&baseline_path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
    {
        Some(value) => value,
        None => {
            eprintln!("xtask: cannot read {}", baseline_path.display());
            return ExitCode::FAILURE;
        }
    };
    let max_loader = baseline.get("loaderEntries").and_then(|v| v.as_u64()).unwrap_or(0);
    let max_ui = baseline.get("uiDbReferences").and_then(|v| v.as_u64()).unwrap_or(0);
    let mut failed = false;
    if loader_entries > max_loader {
        eprintln!(
            "xtask: loader grew: {loader_entries} entries > {max_loader}; new code should be an ES module"
        );
        failed = true;
    }
    if ui_db_references > max_ui {
        eprintln!(
            "xtask: UI SQL grew: {ui_db_references} queries > {max_ui}; put queries in the data layer"
        );
        failed = true;
    }
    if failed {
        return ExitCode::FAILURE;
    }
    println!("dependencies: loader {loader_entries}/{max_loader}, UI SQL {ui_db_references}/{max_ui}");
    ExitCode::SUCCESS
}

fn collect_app_js(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if path.is_dir() {
            if matches!(name, "translate" | "utilities" | "ace" | "vs") {
                continue;
            }
            collect_app_js(&path, out);
        }
        else if matches!(path.extension().and_then(|e| e.to_str()), Some("js") | Some("mjs"))
            && name != "citeproc.js"
        {
            out.push(path);
        }
    }
}

fn validate_plumbing() -> ExitCode {
    let root = repo_root();
    let mut files = Vec::new();
    collect_app_js(&root.join("chrome/content/zotero"), &mut files);
    let mut os_file = 0usize;
    let mut os_path = 0usize;
    let mut storage_opens = 0usize;
    let mut raw_storage_opens = Vec::new();
    let db_path = root.join("chrome/content/zotero/xpcom/db.js");
    for file in &files {
        let Ok(text) = fs::read_to_string(file) else { continue };
        os_file += text.matches("OS.File").count();
        os_path += text.matches("OS.Path").count();
        if file == &db_path {
            storage_opens += text.matches("this.Sqlite.openConnection(").count();
        }
        else if text.contains("Sqlite.openConnection") {
            raw_storage_opens.push(file.display().to_string());
        }
    }
    let baseline_path = root.join("tools/file-plumbing.json");
    let baseline: serde_json::Value = match fs::read_to_string(&baseline_path)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
    {
        Some(value) => value,
        None => {
            eprintln!("xtask: cannot read {}", baseline_path.display());
            return ExitCode::FAILURE;
        }
    };
    let max_file = baseline.get("OS.File").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let max_path = baseline.get("OS.Path").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
    let mut failed = false;
    if os_file > max_file {
        eprintln!(
            "xtask: file plumbing grew: OS.File {os_file} > {max_file}; use a Zotero.File wrapper"
        );
        failed = true;
    }
    if os_path > max_path {
        eprintln!(
            "xtask: file plumbing grew: OS.Path {os_path} > {max_path}; use PathUtils instead"
        );
        failed = true;
    }
    if storage_opens != 1 {
        eprintln!(
            "xtask: db plumbing: expected one Sqlite.openConnection() in db.js, found {storage_opens}; \
             open storage connections through _openStorageConnection()"
        );
        failed = true;
    }
    if !raw_storage_opens.is_empty() {
        eprintln!(
            "xtask: db plumbing: raw SQLite opens outside db.js: {}",
            raw_storage_opens.join(", ")
        );
        failed = true;
    }
    if failed {
        return ExitCode::FAILURE;
    }
    println!(
        "file plumbing: OS.File {os_file}/{max_file}, OS.Path {os_path}/{max_path}, \
         storage opens 1 seam"
    );
    ExitCode::SUCCESS
}

const AGENT_BEGIN: &str = "<!-- BEGIN AGENT VERBS -->";
const AGENT_END: &str = "<!-- END AGENT VERBS -->";

/// Render the verb table from the manifest shared with the app and the CLI.
fn render_agent_verbs(value: &serde_json::Value) -> Result<String, String> {
    let verbs = value
        .get("verbs")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "agent manifest is missing verbs[]".to_string())?;
    let mut lines = vec![
        AGENT_BEGIN.to_string(),
        "<!-- Generated from resource/agent/verbs.json by `cargo run -p xtask -- agent-docs`. Do not edit. -->".to_string(),
        "| Method | MCP tool | What it does | Zotero API |".to_string(),
        "|---|---|---|---|".to_string(),
    ];
    for verb in verbs {
        let name = verb.get("verb").and_then(|v| v.as_str()).unwrap_or("?");
        let mcp = verb
            .get("mcp")
            .and_then(|v| v.as_str())
            .unwrap_or("—");
        let summary = verb.get("summary").and_then(|v| v.as_str()).unwrap_or("");
        let api = verb.get("api").and_then(|v| v.as_str()).unwrap_or("");
        lines.push(format!("| `{name}` | `{mcp}` | {summary} | {api} |"));
    }
    lines.push(AGENT_END.to_string());
    Ok(lines.join("\n"))
}

fn replace_agent_block(docs: &str, rendered: &str) -> Result<String, String> {
    let start = docs
        .find(AGENT_BEGIN)
        .ok_or_else(|| format!("docs/agent.md is missing {AGENT_BEGIN}"))?;
    let end = docs
        .find(AGENT_END)
        .ok_or_else(|| format!("docs/agent.md is missing {AGENT_END}"))?
        + AGENT_END.len();
    Ok(format!("{}{}{}", &docs[..start], rendered, &docs[end..]))
}

fn validate_agent_manifest(value: &serde_json::Value) -> Result<usize, String> {
    if value.get("version").and_then(|v| v.as_u64()) != Some(1) {
        return Err("agent manifest version must be 1".to_string());
    }
    let verbs = value
        .get("verbs")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "agent manifest is missing verbs[]".to_string())?;
    if verbs.is_empty() {
        return Err("agent manifest has no verbs".to_string());
    }
    let mut seen_verbs = std::collections::BTreeSet::new();
    let mut seen_mcp = std::collections::BTreeSet::new();
    for verb in verbs {
        let name = verb
            .get("verb")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "agent verb is missing its name".to_string())?;
        if !seen_verbs.insert(name.to_string()) {
            return Err(format!("duplicate agent verb {name}"));
        }
        if let Some(mcp) = verb.get("mcp").and_then(|v| v.as_str()) {
            if !seen_mcp.insert(mcp.to_string()) {
                return Err(format!("duplicate MCP tool name {mcp}"));
            }
        }
        let params = verb
            .get("params")
            .and_then(|v| v.as_object())
            .ok_or_else(|| format!("agent verb {name} is missing params"))?;
        let required = verb
            .get("required")
            .and_then(|v| v.as_array())
            .ok_or_else(|| format!("agent verb {name} is missing required[]"))?;
        for field in required {
            let field = field
                .as_str()
                .ok_or_else(|| format!("agent verb {name} has a non-string required entry"))?;
            if !params.contains_key(field) {
                return Err(format!(
                    "agent verb {name} requires {field}, which is not in params"
                ));
            }
        }
        if verb.get("description").and_then(|v| v.as_str()).is_none() {
            return Err(format!("agent verb {name} is missing description"));
        }
        let writes_library = verb
            .get("writesLibrary")
            .and_then(|v| v.as_bool())
            .ok_or_else(|| format!("agent verb {name} is missing writesLibrary"))?;
        let atomic = verb.get("atomic").and_then(|v| v.as_bool());
        let idempotent = verb.get("idempotent").and_then(|v| v.as_bool());
        let partial = verb.get("partial").and_then(|v| v.as_str());
        if writes_library {
            if verb.get("mutating").and_then(|v| v.as_bool()) != Some(true) {
                return Err(format!(
                    "agent verb {name} writes the library but is not marked mutating"
                ));
            }
            let atomic =
                atomic.ok_or_else(|| format!("agent verb {name} is missing atomic"))?;
            idempotent.ok_or_else(|| format!("agent verb {name} is missing idempotent"))?;
            if atomic {
                if partial.is_some() {
                    return Err(format!(
                        "agent verb {name} is atomic but declares partial"
                    ));
                }
            }
            else {
                let Some(partial) = partial else {
                    return Err(format!(
                        "agent verb {name} is not atomic but has no partial text"
                    ));
                };
                if partial.trim().is_empty() {
                    return Err(format!("agent verb {name} has empty partial text"));
                }
            }
        }
        else if atomic.is_some() || idempotent.is_some() || partial.is_some() {
            return Err(format!(
                "agent verb {name} does not write the library but declares a write contract"
            ));
        }
    }
    Ok(verbs.len())
}

fn agent_docs() -> ExitCode {
    let root = repo_root();
    let path = root.join("resource/agent/verbs.json");
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) => {
            eprintln!("xtask: reading {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
    };
    let value: serde_json::Value = match serde_json::from_str(&text) {
        Ok(value) => value,
        Err(e) => {
            eprintln!("xtask: parsing {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
    };
    let rendered = match render_agent_verbs(&value) {
        Ok(rendered) => rendered,
        Err(e) => {
            eprintln!("xtask: {e}");
            return ExitCode::FAILURE;
        }
    };
    let docs_path = root.join("docs/agent.md");
    let docs = match fs::read_to_string(&docs_path) {
        Ok(docs) => docs,
        Err(e) => {
            eprintln!("xtask: reading {}: {e}", docs_path.display());
            return ExitCode::FAILURE;
        }
    };
    let updated = match replace_agent_block(&docs, &rendered) {
        Ok(updated) => updated,
        Err(e) => {
            eprintln!("xtask: {e}");
            return ExitCode::FAILURE;
        }
    };
    if let Err(e) = fs::write(&docs_path, updated) {
        eprintln!("xtask: writing {}: {e}", docs_path.display());
        return ExitCode::FAILURE;
    }
    println!("agent-docs: updated docs/agent.md");
    ExitCode::SUCCESS
}

fn validate_agent() -> ExitCode {
    match validate_agent_inner() {
        Ok(count) => {
            println!("agent: {count} verbs valid");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("xtask: {error}");
            ExitCode::FAILURE
        }
    }
}

fn validate_agent_inner() -> Result<usize, String> {
    let root = repo_root();
    let path = root.join("resource/agent/verbs.json");
    let text = fs::read_to_string(&path).map_err(|e| format!("reading {}: {e}", path.display()))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("parsing {}: {e}", path.display()))?;
    let count = validate_agent_manifest(&value)?;
    let rendered = render_agent_verbs(&value)?;
    let docs_path = root.join("docs/agent.md");
    let docs = fs::read_to_string(&docs_path)
        .map_err(|e| format!("reading {}: {e}", docs_path.display()))?;
    if replace_agent_block(&docs, &rendered)? != docs {
        return Err("docs/agent.md verb table is out of date; run `cargo run -p xtask -- agent-docs`".to_string());
    }
    Ok(count)
}

const CATALOG_BEGIN: &str = "<!-- BEGIN SETTINGS CATALOG -->";
const CATALOG_END: &str = "<!-- END SETTINGS CATALOG -->";

/// Render the pane/section inventory from the manifest. This is the only place
/// where the structure is written for people; `validate-settings` compares the
/// checked-in block with this output.
fn render_settings_catalog(value: &serde_json::Value) -> Result<String, String> {
    let panes = value
        .get("panes")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "settings manifest is missing panes[]".to_string())?;
    let sections = value
        .get("sections")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut panes: Vec<&serde_json::Value> = panes.iter().collect();
    panes.sort_by_key(|pane| pane.get("order").and_then(|v| v.as_i64()).unwrap_or(0));
    let mut lines = vec![
        CATALOG_BEGIN.to_string(),
        "<!-- Generated from resource/settings/panes.json by `cargo run -p xtask -- settings-docs`. Do not edit. -->".to_string(),
        "| Pane | Order | Sections |".to_string(),
        "|---|---|---|".to_string(),
    ];
    for pane in panes {
        let id = pane.get("id").and_then(|v| v.as_str()).unwrap_or("?");
        let order = pane.get("order").and_then(|v| v.as_i64()).unwrap_or(0);
        let mut own: Vec<&serde_json::Value> = sections
            .iter()
            .filter(|section| section.get("paneId").and_then(|v| v.as_str()) == Some(id))
            .collect();
        own.sort_by_key(|section| section.get("order").and_then(|v| v.as_i64()).unwrap_or(0));
        let description = if own.is_empty() {
            "(no catalog sections)".to_string()
        } else {
            own.iter()
                .map(|section| {
                    let sid = section.get("id").and_then(|v| v.as_str()).unwrap_or("?");
                    let kind = section
                        .get("kind")
                        .and_then(|v| v.as_str())
                        .unwrap_or("group");
                    let items = section
                        .get("items")
                        .and_then(|v| v.as_array())
                        .map(|items| items.len())
                        .unwrap_or(0);
                    format!(
                        "`{sid}` ({kind}, {items} {})",
                        if items == 1 { "item" } else { "items" }
                    )
                })
                .collect::<Vec<_>>()
                .join("; ")
        };
        lines.push(format!("| `{id}` | {order} | {description} |"));
    }
    lines.push(CATALOG_END.to_string());
    Ok(lines.join("\n"))
}

fn settings_docs() -> ExitCode {
    let root = repo_root();
    let path = root.join("resource/settings/panes.json");
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) => {
            eprintln!("xtask: reading {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
    };
    let value: serde_json::Value = match serde_json::from_str(&text) {
        Ok(value) => value,
        Err(e) => {
            eprintln!("xtask: parsing {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
    };
    let rendered = match render_settings_catalog(&value) {
        Ok(rendered) => rendered,
        Err(e) => {
            eprintln!("xtask: {e}");
            return ExitCode::FAILURE;
        }
    };
    let docs_path = root.join("docs/settings.md");
    let docs = match fs::read_to_string(&docs_path) {
        Ok(docs) => docs,
        Err(e) => {
            eprintln!("xtask: reading {}: {e}", docs_path.display());
            return ExitCode::FAILURE;
        }
    };
    let Some(start) = docs.find(CATALOG_BEGIN) else {
        eprintln!("xtask: docs/settings.md is missing {CATALOG_BEGIN}");
        return ExitCode::FAILURE;
    };
    let Some(end) = docs.find(CATALOG_END) else {
        eprintln!("xtask: docs/settings.md is missing {CATALOG_END}");
        return ExitCode::FAILURE;
    };
    let end = end + CATALOG_END.len();
    let updated = format!("{}{}{}", &docs[..start], rendered, &docs[end..]);
    if let Err(e) = fs::write(&docs_path, updated) {
        eprintln!("xtask: writing {}: {e}", docs_path.display());
        return ExitCode::FAILURE;
    }
    println!("settings-docs: updated docs/settings.md");
    ExitCode::SUCCESS
}

fn check_settings_catalog(root: &Path, value: &serde_json::Value) -> Result<(), String> {
    let docs_path = root.join("docs/settings.md");
    let docs = fs::read_to_string(&docs_path)
        .map_err(|e| format!("reading {}: {e}", docs_path.display()))?;
    let start = docs
        .find(CATALOG_BEGIN)
        .ok_or_else(|| format!("docs/settings.md is missing {CATALOG_BEGIN}"))?;
    let end = docs
        .find(CATALOG_END)
        .ok_or_else(|| format!("docs/settings.md is missing {CATALOG_END}"))?
        + CATALOG_END.len();
    let expected = render_settings_catalog(value)?;
    if docs[start..end] != expected {
        return Err(
            "docs/settings.md catalog block is out of date; run `cargo run -p xtask -- settings-docs`"
                .to_string(),
        );
    }
    Ok(())
}

fn validate_settings() -> ExitCode {
    match validate_settings_inner() {
        Ok(count) => {
            println!("settings: {count} panes valid");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("xtask: {error}");
            ExitCode::FAILURE
        }
    }
}

fn validate_settings_inner() -> Result<usize, String> {
    let root = repo_root();
    let path = root.join("resource/settings/panes.json");
    let text = fs::read_to_string(&path).map_err(|e| format!("reading {}: {e}", path.display()))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("parsing {}: {e}", path.display()))?;
    if value.get("version").and_then(|v| v.as_u64()) != Some(1) {
        return Err("settings manifest version must be 1".to_string());
    }
    let panes = value
        .get("panes")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "settings manifest is missing panes[]".to_string())?;
    if panes.is_empty() {
        return Err("settings manifest has no panes".to_string());
    }
    let mut ids = std::collections::BTreeSet::new();
    for pane in panes {
        let id = pane
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "settings pane is missing id".to_string())?;
        if !ids.insert(id.to_string()) {
            return Err(format!("duplicate settings pane id: {id}"));
        }
        if pane.get("label").and_then(|v| v.as_str()).is_none()
            && pane.get("rawLabel").and_then(|v| v.as_str()).is_none()
        {
            return Err(format!("settings pane {id} is missing label/rawLabel"));
        }
        if pane.get("order").and_then(|v| v.as_i64()).is_none() {
            return Err(format!("settings pane {id} is missing numeric order"));
        }
        if let Some(l10n_id) = pane.get("l10nId") {
            let l10n_id = l10n_id
                .as_str()
                .filter(|value| !value.is_empty())
                .ok_or_else(|| format!("settings pane {id} has an invalid l10nId"))?;
            if pane.get("rawLabel").and_then(|v| v.as_str()).is_none() {
                return Err(format!(
                    "settings pane {id} needs rawLabel as the fallback for l10nId {l10n_id}"
                ));
            }
        }
        let content = pane
            .get("content")
            .ok_or_else(|| format!("settings pane {id} is missing content"))?;
        if content.get("type").and_then(|v| v.as_str()) != Some("custom") {
            return Err(format!("settings pane {id} has unsupported content type"));
        }
        if content.get("src").and_then(|v| v.as_str()).is_none() {
            return Err(format!("settings pane {id} is missing content.src"));
        }
        let scripts = content
            .get("scripts")
            .and_then(|v| v.as_array())
            .ok_or_else(|| format!("settings pane {id} is missing content.scripts[]"))?;
        if scripts.iter().any(|script| script.as_str().is_none()) {
            return Err(format!("settings pane {id} has a non-string script"));
        }
    }
    for pane in panes {
        if let Some(parent) = pane.get("parent").and_then(|v| v.as_str()) {
            if !ids.contains(parent) {
                return Err(format!("settings pane has unknown parent: {parent}"));
            }
        }
    }
    let docs_path = root.join("docs/settings.md");
    let docs = fs::read_to_string(&docs_path)
        .map_err(|e| format!("reading {}: {e}", docs_path.display()))?;
    for pane in panes {
        let id = pane.get("id").and_then(|v| v.as_str()).unwrap();
        if !docs.contains(id) {
            return Err(format!(
                "settings pane {id} is not documented in docs/settings.md"
            ));
        }
    }
    let mut setting_ids = std::collections::BTreeSet::new();
    let mut preferences = std::collections::BTreeSet::new();
    validate_catalog_sections(&value, &ids, &mut preferences, &mut setting_ids)?;
    if let Some(retired) = value.get("retired") {
        let retired = retired
            .as_array()
            .ok_or_else(|| "settings manifest retired must be an array".to_string())?;
        for item in retired {
            let id = item
                .get("id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "retired settings entry is missing id".to_string())?;
            if let Some(pane_id) = item.get("paneId").and_then(|v| v.as_str()) {
                if !ids.contains(pane_id) {
                    return Err(format!(
                        "retired settings entry {id} has unknown paneId {pane_id}"
                    ));
                }
            }
        }
    }
    check_settings_catalog(&root, &value)?;
    Ok(panes.len())
}


/// Validate the optional `sections[]` catalog. It is deliberately empty until the
/// first renderer pilot: the rules exist so a section cannot be introduced without a
/// home, a label and exactly one binding.
fn validate_catalog_sections(
    value: &serde_json::Value,
    pane_ids: &std::collections::BTreeSet<String>,
    preferences: &mut std::collections::BTreeSet<String>,
    item_ids: &mut std::collections::BTreeSet<String>,
) -> Result<usize, String> {
    let Some(sections) = value.get("sections") else {
        return Ok(0);
    };
    let sections = sections
        .as_array()
        .ok_or_else(|| "settings sections must be an array".to_string())?;
    let mut section_ids = std::collections::BTreeSet::new();
    for section in sections {
        let id = section
            .get("id")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "catalog section is missing id".to_string())?;
        if !section_ids.insert(id.to_string()) {
            return Err(format!("duplicate catalog section id: {id}"));
        }
        let pane_id = section
            .get("paneId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| format!("catalog section {id} is missing paneId"))?;
        if !pane_ids.contains(pane_id) {
            return Err(format!("catalog section {id} has unknown paneId {pane_id}"));
        }
        if section.get("order").and_then(|v| v.as_i64()).is_none() {
            return Err(format!("catalog section {id} is missing numeric order"));
        }
        if section.get("titleKey").and_then(|v| v.as_str()).is_none() {
            return Err(format!("catalog section {id} is missing titleKey"));
        }
        let kind = section
            .get("kind")
            .and_then(|v| v.as_str())
            .unwrap_or("group");
        if !matches!(kind, "group" | "content" | "component") {
            return Err(format!("catalog section {id} has unsupported kind {kind}"));
        }
        if kind == "component"
            && section.get("component").and_then(|v| v.as_str()).is_none()
        {
            return Err(format!("catalog component section {id} is missing component"));
        }

        let empty = Vec::new();
        let items = match section.get("items").and_then(|v| v.as_array()) {
            Some(items) => items,
            None if kind == "component" => &empty,
            None => return Err(format!("catalog section {id} is missing items[]")),
        };
        for item in items {
            let item_id = item
                .get("id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("catalog section {id} has an item without id"))?;
            if !item_ids.insert(item_id.to_string()) {
                return Err(format!("duplicate catalog item id: {item_id}"));
            }
            let item_kind = item
                .get("kind")
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("catalog item {item_id} is missing kind"))?;
            match item_kind {
                "setting" => {
                    // A setting may apply through a named change action instead of
                    // a direct preference binding (the DNS resolver does).
                    let change = item.get("change").and_then(|v| v.as_str());
                    if let Some(pref) = item.get("pref").and_then(|v| v.as_str()) {
                        if !preferences.insert(pref.to_string()) {
                            return Err(format!("duplicate preference key: {pref}"));
                        }
                    }
                    else if change.is_none() {
                        return Err(format!(
                            "catalog setting {item_id} is missing pref or change"
                        ));
                    }
                    let control = item
                        .get("control")
                        .and_then(|v| v.as_str())
                        .ok_or_else(|| {
                            format!("catalog setting {item_id} is missing control")
                        })?;
                    if !matches!(
                        control,
                        "checkbox" | "radio" | "number" | "menulist" | "text"
                    ) {
                        return Err(format!(
                            "catalog setting {item_id} has unsupported control {control}"
                        ));
                    }
                    if control == "radio" {
                        let options = item
                            .get("options")
                            .and_then(|v| v.as_array())
                            .ok_or_else(|| {
                                format!("catalog radio {item_id} is missing options[]")
                            })?;
                        if options.len() < 2 {
                            return Err(format!("catalog radio {item_id} has too few options"));
                        }
                        for option in options {
                            if option.get("value").and_then(|v| v.as_str()).is_none()
                                || option.get("labelKey").and_then(|v| v.as_str()).is_none()
                            {
                                return Err(format!(
                                    "catalog radio {item_id} has an option without value/labelKey"
                                ));
                            }
                        }
                    }
                    if control == "number" {
                        for key in ["beforeKey", "afterKey"] {
                            if item.get(key).and_then(|v| v.as_str()).is_none() {
                                return Err(format!(
                                    "catalog number {item_id} is missing {key}"
                                ));
                            }
                        }
                    }
                    else if item.get("labelKey").and_then(|v| v.as_str()).is_none() {
                        return Err(format!("catalog setting {item_id} is missing labelKey"));
                    }
                }
                "action" => {
                    if item.get("command").and_then(|v| v.as_str()).is_none() {
                        return Err(format!("catalog action {item_id} is missing command"));
                    }
                    if item.get("labelKey").and_then(|v| v.as_str()).is_none() {
                        return Err(format!("catalog action {item_id} is missing labelKey"));
                    }
                }
                "display" => {
                    if item.get("labelKey").and_then(|v| v.as_str()).is_none() {
                        return Err(format!("catalog display {item_id} is missing labelKey"));
                    }
                }
                "text" => {
                    if item.get("textKey").and_then(|v| v.as_str()).is_none() {
                        return Err(format!("catalog text {item_id} is missing textKey"));
                    }
                }
                other => {
                    return Err(format!(
                        "catalog item {item_id} has unsupported kind {other}"
                    ));
                }
            }
        }
    }
    Ok(sections.len())
}

pub(crate) fn repo_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(2)
        .expect("workspace layout changed")
        .to_path_buf()
}

/// Top-level paths in the staged application that must never enter a release.
/// Test staging may contain them; packaging is the release boundary.
///
/// The AI/inference libraries are not used by any CiteWell surface. They are
/// omitted only after a packaged feature matrix passed without them. The media
/// codec group is not listed: `libgkcodecs.so` is required at startup, and
/// `libmozavcodec.so`/`libmozavutil.so` have no CiteWell feature to prove safe.
const PACKAGE_EXCLUDES: &[&str] = &[
    "tests",
    "libonnxruntime.so",
    "libmozinference.so",
];

fn appimage() -> ExitCode {
    match appimage_inner() {
        Ok(path) => {
            println!("built {}", path.display());
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("xtask: {error}");
            ExitCode::FAILURE
        }
    }
}

fn appimage_inner() -> Result<PathBuf, String> {
    let root = repo_root();
    let staged = root.join("app/staging/Zotero_linux-x86_64");

    if !staged.join("zotero").is_file() {
        return Err(format!(
            "no staged build at {}\nrun `app/scripts/dir_build -p l` first",
            staged.display()
        ));
    }

    // Never under build/: Zotero's packaging zips everything there into omni.ja,
    // which would sweep previous AppImages into the application.
    // A staged build can be missing assets if `build/` was deleted without
    // clearing `.signatures.json`: the JS/Sass tasks then think everything is
    // current and produce an incomplete bundle. Refuse to package that.
    let omni = staged.join("app/omni.ja");
    let listing = Command::new("unzip")
        .arg("-l")
        .arg(&omni)
        .output()
        .map_err(|e| format!("running unzip: {e}"))?;
    let listing = String::from_utf8_lossy(&listing.stdout);
    for required in ["chrome/content/zotero-platform/unix/zotero.css"] {
        if !listing.contains(required) {
            return Err(format!(
                "staged build is incomplete (missing {required}).\n\
                 Rebuild from scratch:\n  gio trash -f build .signatures.json\n  \
                 cargo run --manifest-path tools/Cargo.toml -p xtask -- build\n  app/scripts/dir_build -p l"
            ));
        }
    }

    let work = root.join("tmp/appimage");
    let appdir = work.join("AppDir");
    if appdir.exists() {
        fs::remove_dir_all(&appdir).map_err(|e| format!("clearing {}: {e}", appdir.display()))?;
    }

    // 1. The application itself. Test staging may contain tests/; a release must not.
    let app_dest = appdir.join("usr/lib/citewell");
    copy_app_dir(&staged, &app_dest)?;

    // The import helper lives next to the app binary. It is built here, not
    // by the upstream staging script, so a source build keeps its own copy.
    let importer = build_importer(&root)?;
    let importer_dest = app_dest.join("citewell-import");
    copy(&importer, &importer_dest)?;
    make_executable(&importer_dest)?;

    // The updater helper ships beside the app so a downloaded AppImage can verify and
    // replace itself after this process exits (D60).
    let updater = build_updater(&root)?;
    let updater_dest = app_dest.join("citewell-update");
    copy(&updater, &updater_dest)?;
    make_executable(&updater_dest)?;

    // The CiteWell-owned OXT is built from extension source, never copied from
    // Zotero. A Python builder is used because the OXT format is a ZIP plus
    // Python UNO sources; no Python package dependencies are involved.
    let lo_oxt = build_lo_extension(&root)?;
    let lo_oxt_dest = app_dest.join("integration/libreoffice/CiteWell_LibreOffice_Integration.oxt");
    copy(&lo_oxt, &lo_oxt_dest)?;

    // 2. Desktop entry and icons.
    fs::create_dir_all(appdir.join("usr/share/icons/hicolor/256x256/apps"))
        .map_err(|e| format!("creating icon directory: {e}"))?;
    let desktop = root.join("packaging/citewell.desktop");
    let icon = root.join("packaging/citewell.png");
    let version = fs::read_to_string(root.join("version"))
        .map_err(|e| format!("reading version: {e}"))?
        .trim()
        .trim_end_matches(".SOURCE")
        .to_string();
    if version.is_empty() {
        return Err("version is empty".to_string());
    }
    let application_ini = fs::read_to_string(staged.join("app/application.ini"))
        .map_err(|e| format!("reading staged application.ini: {e}"))?;
    if !application_ini.lines().any(|line| line == format!("Version={version}") || line.starts_with(&format!("Version={version}."))) {
        return Err(format!(
            "staged app version does not match {version}; run `cargo run -p xtask -- build` and \
             `ZOTERO_TEST=1 app/scripts/dir_build -p l -f` after changing version"
        ));
    }
    let mut desktop_text = fs::read_to_string(&desktop)
        .map_err(|e| format!("reading {}: {e}", desktop.display()))?;
    if !desktop_text.lines().any(|line| line.starts_with("X-AppImage-Version=")) {
        if !desktop_text.ends_with('\n') {
            desktop_text.push('\n');
        }
        desktop_text.push_str(&format!("X-AppImage-Version={version}\n"));
    }
    fs::write(appdir.join("citewell.desktop"), desktop_text)
        .map_err(|e| format!("writing desktop entry: {e}"))?;
    copy(&icon, &appdir.join("citewell.png"))?;
    copy(&icon, &appdir.join(".DirIcon"))?;
    copy(
        &icon,
        &appdir.join("usr/share/icons/hicolor/256x256/apps/citewell.png"),
    )?;

    // 3. AppRun: a Rust launcher, so the bundle needs no shell interpreter.
    let launcher = build_launcher(&root)?;
    let app_run = appdir.join("AppRun");
    copy(&launcher, &app_run)?;
    make_executable(&app_run)?;

    let (files, bytes) = package_inventory(&appdir)?;
    println!(
        "package: {files} files, {:.1} MiB",
        bytes as f64 / (1024.0 * 1024.0)
    );

    // 4. Package. appimagetool and mksquashfs are build tools, not code of ours.
    let tool = env::var("APPIMAGETOOL").unwrap_or_else(|_| "appimagetool".to_string());
    let output = root.join("dist/CiteWell-x86_64.AppImage");
    if let Some(parent) = output.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("creating {}: {e}", parent.display()))?;
    }

    println!("packaging {} -> {}", appdir.display(), output.display());
    let status = Command::new(&tool)
        .env("ARCH", "x86_64")
        .arg("--no-appstream")
        .arg("-u")
        .arg(UPDATE_INFORMATION)
        .arg(&appdir)
        .arg(&output)
        .status()
        .map_err(|e| format!("running {tool}: {e} (set APPIMAGETOOL to override)"))?;

    if !status.success() {
        return Err(format!("{tool} exited with {status}"));
    }

    // The update information is the contract Gear Lever reads out of the file with
    // readelf; prove it landed instead of trusting the packaging tool.
    let printed = Command::new(&output)
        .arg("--appimage-updateinformation")
        .output()
        .map_err(|e| format!("reading the embedded update information: {e}"))?;
    let embedded = String::from_utf8_lossy(&printed.stdout).trim().to_string();
    if embedded != UPDATE_INFORMATION {
        return Err(format!(
            "embedded update information is {embedded:?}, expected {UPDATE_INFORMATION:?}"
        ));
    }

    // The zsync file and the checksum are release assets, not build afterthoughts:
    // without them Gear Lever can describe the update but not fetch it.
    let file = output
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "the AppImage has no file name".to_string())?
        .to_string();
    let zsync = output.with_file_name(format!("{file}.zsync"));
    let zsync_status = Command::new("zsyncmake")
        .arg("-u")
        .arg(format!(
            "https://github.com/EricBright/CiteWell/releases/latest/download/{file}"
        ))
        .arg("-o")
        .arg(&zsync)
        .arg(&output)
        .status()
        .map_err(|e| format!("running zsyncmake: {e}"))?;
    if !zsync_status.success() || !zsync.is_file() {
        return Err(format!("zsyncmake did not write {}", zsync.display()));
    }

    // Gear Lever 4.6.x reads the whole-file SHA-1 from the zsync header, while
    // current zsyncmake writes only File-Hash: SHA-256. Add the standard SHA-1
    // line so the same asset works with Gear Lever, AppImageUpdate and zsync.
    let zsync_bytes = fs::read(&zsync)
        .map_err(|e| format!("reading {}: {e}", zsync.display()))?;
    let split = zsync_bytes
        .windows(2)
        .position(|window| window == b"\n\n")
        .ok_or_else(|| format!("{} has no zsync header terminator", zsync.display()))?;
    if !zsync_bytes[..split].windows(6).any(|window| window == b"SHA-1:") {
        let output = Command::new("sha1sum")
            .arg(&output)
            .output()
            .map_err(|e| format!("running sha1sum: {e}"))?;
        if !output.status.success() {
            return Err("sha1sum failed".to_string());
        }
        let sha1 = String::from_utf8_lossy(&output.stdout)
            .split_whitespace()
            .next()
            .ok_or_else(|| "sha1sum produced no hash".to_string())?
            .to_string();
        let mut updated = Vec::with_capacity(zsync_bytes.len() + 48);
        updated.extend_from_slice(&zsync_bytes[..split]);
        updated.extend_from_slice(format!("\nSHA-1: {sha1}").as_bytes());
        updated.extend_from_slice(&zsync_bytes[split..]);
        fs::write(&zsync, updated).map_err(|e| format!("writing {}: {e}", zsync.display()))?;
    }

    let sum = Command::new("sha256sum")
        .arg(&output)
        .output()
        .map_err(|e| format!("running sha256sum: {e}"))?;
    if !sum.status.success() {
        return Err("sha256sum failed".to_string());
    }
    let text = String::from_utf8_lossy(&sum.stdout);
    let hash = text
        .split_whitespace()
        .next()
        .ok_or_else(|| "sha256sum printed no hash".to_string())?;
    let checksum = output.with_file_name(format!("{file}.sha256"));
    fs::write(&checksum, format!("{hash}  {file}\n"))
        .map_err(|e| format!("writing {}: {e}", checksum.display()))?;

    Ok(output)
}

fn build_importer(root: &Path) -> Result<PathBuf, String> {
    let status = Command::new(env::var("CARGO").unwrap_or_else(|_| "cargo".to_string()))
        .current_dir(root.join("tools"))
        .args(["build", "--release", "--quiet", "-p", "citewell-import"])
        .status()
        .map_err(|e| format!("building the import helper: {e}"))?;
    if !status.success() {
        return Err(format!(
            "cargo build for the import helper failed ({status})"
        ));
    }

    let binary = root.join("tools/target/release/citewell-import");
    if !binary.is_file() {
        return Err(format!(
            "import helper binary missing at {}",
            binary.display()
        ));
    }
    Ok(binary)
}

fn build_updater(root: &Path) -> Result<PathBuf, String> {
    let status = Command::new(env::var("CARGO").unwrap_or_else(|_| "cargo".to_string()))
        .current_dir(root.join("tools"))
        .args(["build", "--release", "--quiet", "-p", "citewell-update"])
        .status()
        .map_err(|e| format!("building the update helper: {e}"))?;
    if !status.success() {
        return Err(format!(
            "cargo build for the update helper failed ({status})"
        ));
    }

    let binary = root.join("tools/target/release/citewell-update");
    if !binary.is_file() {
        return Err(format!(
            "update helper binary missing at {}",
            binary.display()
        ));
    }
    Ok(binary)
}

fn build_lo_extension(root: &Path) -> Result<PathBuf, String> {
    let script = root.join("extensions/citewell-libreoffice/tools/build.py");
    let status = Command::new("python3")
        .arg(&script)
        .current_dir(root)
        .status()
        .map_err(|e| format!("building the LibreOffice OXT: {e}"))?;
    if !status.success() {
        return Err(format!("LibreOffice OXT build failed ({status})"));
    }

    let oxt =
        root.join("extensions/citewell-libreoffice/build/CiteWell_LibreOffice_Integration.oxt");
    if !oxt.is_file() {
        return Err(format!("LibreOffice OXT missing at {}", oxt.display()));
    }
    Ok(oxt)
}

fn build_launcher(root: &Path) -> Result<PathBuf, String> {
    let status = Command::new(env::var("CARGO").unwrap_or_else(|_| "cargo".to_string()))
        .current_dir(root.join("tools"))
        .args(["build", "--release", "--quiet", "-p", "citewell-launcher"])
        .status()
        .map_err(|e| format!("building the AppRun launcher: {e}"))?;
    if !status.success() {
        return Err(format!("cargo build for the launcher failed ({status})"));
    }

    let binary = root.join("tools/target/release/citewell-launcher");
    if !binary.is_file() {
        return Err(format!("launcher binary missing at {}", binary.display()));
    }
    Ok(binary)
}

fn copy(from: &Path, to: &Path) -> Result<(), String> {
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("creating {}: {e}", parent.display()))?;
    }
    fs::copy(from, to)
        .map(|_| ())
        .map_err(|e| format!("copying {} -> {}: {e}", from.display(), to.display()))
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| format!("creating {}: {e}", to.display()))?;
    let entries = fs::read_dir(from).map_err(|e| format!("reading {}: {e}", from.display()))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("reading {}: {e}", from.display()))?;
        let source = entry.path();
        let target = to.join(entry.file_name());
        let file_type = entry
            .file_type()
            .map_err(|e| format!("stat {}: {e}", source.display()))?;

        if file_type.is_dir() {
            copy_dir(&source, &target)?;
        } else if file_type.is_file() {
            copy(&source, &target)?;
        } else if file_type.is_symlink() {
            let link = fs::read_link(&source)
                .map_err(|e| format!("reading symlink {}: {e}", source.display()))?;
            std::os::unix::fs::symlink(&link, &target)
                .map_err(|e| format!("linking {}: {e}", target.display()))?;
        }
    }
    Ok(())
}

/// Copy the staged application into the AppDir, excluding release-only omissions.
///
/// The exclusion is deliberately top-level: a nested `tests/` directory is not
/// the test suite and must survive. The staged tree is never modified.
fn copy_app_dir(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| format!("creating {}: {e}", to.display()))?;
    let entries = fs::read_dir(from).map_err(|e| format!("reading {}: {e}", from.display()))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("reading {}: {e}", from.display()))?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if PACKAGE_EXCLUDES
            .iter()
            .any(|excluded| *excluded == name.as_ref())
        {
            continue;
        }

        let source = entry.path();
        let target = to.join(entry.file_name());
        let file_type = entry
            .file_type()
            .map_err(|e| format!("stat {}: {e}", source.display()))?;

        if file_type.is_dir() {
            copy_dir(&source, &target)?;
        } else if file_type.is_file() {
            copy(&source, &target)?;
        } else if file_type.is_symlink() {
            return Err(format!(
                "unexpected top-level symlink in staged app: {}",
                source.display()
            ));
        }
    }

    for excluded in PACKAGE_EXCLUDES {
        let path = to.join(excluded);
        if path.symlink_metadata().is_ok() {
            return Err(format!(
                "refusing to package excluded path {}",
                path.display()
            ));
        }
    }
    Ok(())
}

/// Count the files and bytes in a staged AppDir. Directories are not counted.
fn package_inventory(root: &Path) -> Result<(u64, u64), String> {
    let mut files = 0u64;
    let mut bytes = 0u64;
    let entries = fs::read_dir(root).map_err(|e| format!("reading {}: {e}", root.display()))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("reading {}: {e}", root.display()))?;
        let path = entry.path();
        let file_type = entry
            .file_type()
            .map_err(|e| format!("stat {}: {e}", path.display()))?;
        if file_type.is_dir() {
            let (child_files, child_bytes) = package_inventory(&path)?;
            files += child_files;
            bytes += child_bytes;
        } else if file_type.is_file() {
            files += 1;
            bytes += entry
                .metadata()
                .map_err(|e| format!("stat {}: {e}", path.display()))?
                .len();
        } else if file_type.is_symlink() {
            files += 1;
        }
    }
    Ok((files, bytes))
}

fn make_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let mut permissions = fs::metadata(path)
        .map_err(|e| format!("stat {}: {e}", path.display()))?
        .permissions();
    permissions.set_mode(0o755);
    fs::set_permissions(path, permissions).map_err(|e| format!("chmod {}: {e}", path.display()))
}

#[cfg(test)]
mod catalog_tests {
    use super::*;
    use serde_json::json;
    use std::collections::BTreeSet;

    fn panes() -> BTreeSet<String> {
        ["zotero-prefpane-general".to_string()]
            .into_iter()
            .collect()
    }

    fn check(
        value: serde_json::Value,
        preferences: &mut BTreeSet<String>,
        item_ids: &mut BTreeSet<String>,
    ) -> Result<usize, String> {
        validate_catalog_sections(&value, &panes(), preferences, item_ids)
    }

    fn fresh() -> (BTreeSet<String>, BTreeSet<String>) {
        (BTreeSet::new(), BTreeSet::new())
    }

    #[test]
    fn accepts_a_setting_and_an_action() {
        let value = json!({"sections": [{
            "id": "local-api",
            "paneId": "zotero-prefpane-general",
            "order": 10,
            "titleKey": "local-api-title",
            "items": [
                {"id": "local-api-enabled", "kind": "setting", "control": "checkbox",
                 "pref": "extensions.zotero.httpServer.localAPI.enabled",
                 "labelKey": "local-api-enabled-label"},
                {"id": "local-api-clear", "kind": "action",
                 "command": "clear-local-api-authorizations",
                 "labelKey": "local-api-clear-label"}
            ]
        }]});
        let (mut prefs, mut ids) = fresh();
        assert_eq!(check(value, &mut prefs, &mut ids).unwrap(), 1);
        assert!(prefs.contains("extensions.zotero.httpServer.localAPI.enabled"));
    }

    #[test]
    fn accepts_a_radio_bound_to_a_change_action() {
        let value = json!({"sections": [{
            "id": "dns", "paneId": "zotero-prefpane-general", "order": 1, "titleKey": "t",
            "items": [{"id": "dns-resolver", "kind": "setting", "control": "radio",
                       "change": "apply-dns-resolver", "labelKey": "l",
                       "options": [{"value": "a", "labelKey": "la"},
                                   {"value": "b", "labelKey": "lb"}]}]
        }]});
        let (mut prefs, mut ids) = fresh();
        assert_eq!(check(value, &mut prefs, &mut ids).unwrap(), 1);
    }

    #[test]
    fn rejects_an_unknown_pane() {
        let value = json!({"sections": [{
            "id": "x", "paneId": "zotero-prefpane-nowhere", "order": 1,
            "titleKey": "t", "items": []
        }]});
        let (mut prefs, mut ids) = fresh();
        assert!(check(value, &mut prefs, &mut ids).unwrap_err().contains("unknown paneId"));
    }

    #[test]
    fn rejects_duplicate_item_ids_across_sections() {
        let value = json!({"sections": [
            {"id": "a", "paneId": "zotero-prefpane-general", "order": 1, "titleKey": "t",
             "items": [{"id": "same", "kind": "display", "labelKey": "l"}]},
            {"id": "b", "paneId": "zotero-prefpane-general", "order": 2, "titleKey": "t",
             "items": [{"id": "same", "kind": "display", "labelKey": "l"}]}
        ]});
        let (mut prefs, mut ids) = fresh();
        assert!(check(value, &mut prefs, &mut ids)
            .unwrap_err()
            .contains("duplicate catalog item id"));
    }

    #[test]
    fn rejects_a_setting_without_a_label() {
        let value = json!({"sections": [{
            "id": "a", "paneId": "zotero-prefpane-general", "order": 1, "titleKey": "t",
            "items": [{"id": "s", "kind": "setting", "control": "checkbox",
                       "pref": "p"}]
        }]});
        let (mut prefs, mut ids) = fresh();
        assert!(check(value, &mut prefs, &mut ids)
            .unwrap_err()
            .contains("missing labelKey"));
    }

    #[test]
    fn rejects_a_preference_already_bound_elsewhere() {
        let value = json!({"sections": [{
            "id": "a", "paneId": "zotero-prefpane-general", "order": 1, "titleKey": "t",
            "items": [{"id": "s", "kind": "setting", "control": "checkbox",
                       "pref": "p", "labelKey": "l"}]
        }]});
        let mut prefs = BTreeSet::new();
        prefs.insert("p".to_string());
        let mut ids = BTreeSet::new();
        assert!(check(value, &mut prefs, &mut ids)
            .unwrap_err()
            .contains("duplicate preference key"));
    }
}

#[cfg(test)]
mod agent_contract_tests {
    use super::*;
    use serde_json::json;

    fn manifest(extra: serde_json::Value) -> serde_json::Value {
        let mut verb = json!({
            "verb": "item.create",
            "mcp": "create_item",
            "description": "Create an item",
            "mutating": true,
            "writesLibrary": true,
            "atomic": true,
            "idempotent": false,
            "params": {},
            "required": []
        });
        for (key, value) in extra.as_object().unwrap() {
            verb[key] = value.clone();
        }
        json!({ "version": 1, "verbs": [verb] })
    }

    #[test]
    fn accepts_a_complete_library_writer() {
        assert_eq!(validate_agent_manifest(&manifest(json!({}))).unwrap(), 1);
    }

    #[test]
    fn rejects_a_library_writer_without_writes_library() {
        let mut value = manifest(json!({}));
        value["verbs"][0].as_object_mut().unwrap().remove("writesLibrary");
        assert!(validate_agent_manifest(&value)
            .unwrap_err()
            .contains("missing writesLibrary"));
    }

    #[test]
    fn rejects_a_non_atomic_writer_without_partial_text() {
        let value = manifest(json!({"atomic": false}));
        assert!(validate_agent_manifest(&value)
            .unwrap_err()
            .contains("no partial text"));
    }

    #[test]
    fn rejects_an_atomic_writer_with_partial_text() {
        let value = manifest(json!({"partial": "leftovers"}));
        assert!(validate_agent_manifest(&value)
            .unwrap_err()
            .contains("atomic but declares partial"));
    }

    #[test]
    fn rejects_a_reader_with_write_contract_fields() {
        let value = manifest(json!({"writesLibrary": false, "atomic": true}));
        assert!(validate_agent_manifest(&value)
            .unwrap_err()
            .contains("declares a write contract"));
    }
}

#[cfg(test)]
mod package_tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "citewell-xtask-{name}-{}-{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&path).unwrap();
        path
    }

    #[test]
    fn excludes_top_level_tests_but_keeps_nested_tests() {
        let root = scratch("exclude");
        let staged = root.join("staged");
        let appdir = root.join("AppDir");
        fs::create_dir_all(staged.join("tests")).unwrap();
        fs::write(staged.join("tests/shipped.txt"), "no").unwrap();
        fs::write(staged.join("libonnxruntime.so"), "no").unwrap();
        fs::write(staged.join("libmozinference.so"), "no").unwrap();
        fs::create_dir_all(staged.join("assets/tests")).unwrap();
        fs::write(staged.join("assets/tests/keep.txt"), "keep").unwrap();
        fs::write(staged.join("application.ini"), "Version=1").unwrap();

        copy_app_dir(&staged, &appdir).unwrap();

        assert!(!appdir.join("tests").exists());
        assert!(!appdir.join("libonnxruntime.so").exists());
        assert!(!appdir.join("libmozinference.so").exists());
        assert_eq!(
            fs::read_to_string(appdir.join("assets/tests/keep.txt")).unwrap(),
            "keep"
        );
        assert_eq!(
            fs::read_to_string(appdir.join("application.ini")).unwrap(),
            "Version=1"
        );
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn absent_excluded_path_is_not_an_error() {
        let root = scratch("no-tests");
        let staged = root.join("staged");
        let appdir = root.join("AppDir");
        fs::create_dir_all(&staged).unwrap();
        fs::write(staged.join("application.ini"), "Version=1").unwrap();

        copy_app_dir(&staged, &appdir).unwrap();

        assert!(appdir.join("application.ini").is_file());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn refuses_a_destination_that_already_has_tests() {
        let root = scratch("existing-tests");
        let staged = root.join("staged");
        let appdir = root.join("AppDir");
        fs::create_dir_all(&staged).unwrap();
        fs::create_dir_all(appdir.join("tests")).unwrap();

        let error = copy_app_dir(&staged, &appdir).unwrap_err();

        assert!(error.contains("refusing to package excluded path"), "{error}");
        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_an_unexpected_top_level_symlink() {
        let root = scratch("symlink");
        let staged = root.join("staged");
        let appdir = root.join("AppDir");
        fs::create_dir_all(&staged).unwrap();
        std::os::unix::fs::symlink("/tmp", staged.join("linked")).unwrap();

        let error = copy_app_dir(&staged, &appdir).unwrap_err();

        assert!(error.contains("unexpected top-level symlink"), "{error}");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn counts_files_and_bytes() {
        let root = scratch("inventory");
        let appdir = root.join("AppDir");
        fs::create_dir_all(appdir.join("usr")).unwrap();
        fs::write(appdir.join("a"), b"123").unwrap();
        fs::write(appdir.join("usr/b"), b"45").unwrap();

        let (files, bytes) = package_inventory(&appdir).unwrap();

        assert_eq!(files, 2);
        assert_eq!(bytes, 5);
        fs::remove_dir_all(root).unwrap();
    }
}
