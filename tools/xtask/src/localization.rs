// Copyright © 2026 Eric Bright
// This file is part of CiteWell, a fork of Zotero.
// Licensed under the GNU Affero General Public License, version 3 or later.
// See COPYING and NOTICE.

//! Fail when a localization key is defined in more than one live layer.
//!
//! Three layers are live: Fluent (`*.ftl`), properties (`*.properties`) and
//! DTD entities (`*.dtd`). A key may legitimately move between layers while a
//! module is migrated, so exact duplicates are not automatically removed.
//! `tools/localization-baseline.json` records every duplicate that already
//! existed when the check was introduced. The baseline is a ceiling: adding a
//! definition fails, and removing one requires deleting its baseline entry.
//!
//! Keys are normalized before comparison because the layers spell the same
//! key differently: `zotero.general.cancel` (DTD), `general.cancel`
//! (properties) and `general-cancel` (Fluent) are the same key.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde_json::Value;

use crate::repo_root;

const BASELINE_PATH: &str = "tools/localization-baseline.json";
const LAYERS: [&str; 3] = ["ftl", "properties", "dtd"];

/// Definition counts by layer, in `LAYERS` order.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Counts([usize; 3]);

impl Counts {
	#[cfg(test)]
	fn new(ftl: usize, properties: usize, dtd: usize) -> Self {
		Self([ftl, properties, dtd])
	}

	fn add(&mut self, layer: usize) {
		self.0[layer] += 1;
	}

	fn total(self) -> usize {
		self.0.iter().sum()
	}

	fn grew_from(self, baseline: Self) -> bool {
		self.0.iter().zip(baseline.0.iter()).any(|(actual, old)| actual > old)
	}
}

impl std::fmt::Display for Counts {
	fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		let mut parts = Vec::new();
		for (index, name) in LAYERS.iter().enumerate() {
			if self.0[index] > 0 {
				parts.push(format!("{name}={}", self.0[index]));
			}
		}
		write!(formatter, "{}", parts.join(", "))
	}
}

#[derive(Clone, Debug)]
struct Definition {
	layer: usize,
	file: String,
	line: usize,
}

impl std::fmt::Display for Definition {
	fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		write!(formatter, "{} {}:{}", LAYERS[self.layer], self.file, self.line)
	}
}

struct LocaleScan {
	locale: String,
	definitions: BTreeMap<String, Vec<Definition>>,
}

/// Verify the repository's live localization layers against the baseline.
pub(crate) fn validate() -> ExitCode {
	match run() {
		Ok((duplicates, locales)) => {
			println!(
				"localization: {duplicates} grandfathered duplicate keys across {locales} locales; no new duplicates"
			);
			ExitCode::SUCCESS
		}
		Err(error) => {
			eprintln!("xtask: {error}");
			ExitCode::FAILURE
		}
	}
}

fn run() -> Result<(usize, usize), String> {
	let root = repo_root();
	let locale_root = root.join("chrome/locale");
	let mut scans = Vec::new();

	let entries = fs::read_dir(&locale_root)
		.map_err(|e| format!("reading {}: {e}", locale_root.display()))?;
	for entry in entries {
		let entry = entry.map_err(|e| format!("reading {}: {e}", locale_root.display()))?;
		let path = entry.path();
		let locale_dir = path.join("zotero");
		if !path.is_dir() || !locale_dir.is_dir() {
			continue;
		}
		let locale = entry.file_name().to_string_lossy().into_owned();
		scans.push(LocaleScan {
			locale,
			definitions: collect_locale(&locale_dir)?,
		});
	}
	scans.sort_by(|left, right| left.locale.cmp(&right.locale));
	if scans.is_empty() {
		return Err(format!("no locales found under {}", locale_root.display()));
	}

	let (actual, details) = aggregate(&scans);
	let baseline = load_baseline(&root.join(BASELINE_PATH))?;
	let duplicates = compare(&actual, &details, &baseline)?;
	Ok((duplicates, scans.len()))
}

fn collect_locale(directory: &Path) -> Result<BTreeMap<String, Vec<Definition>>, String> {
	let mut files: Vec<PathBuf> = fs::read_dir(directory)
		.map_err(|e| format!("reading {}: {e}", directory.display()))?
		.filter_map(|entry| entry.ok())
		.map(|entry| entry.path())
		.filter(|path| path.is_file() && layer_for(path).is_some())
		.collect();
	files.sort();

	let mut definitions: BTreeMap<String, Vec<Definition>> = BTreeMap::new();
	for path in files {
		let layer = layer_for(&path).expect("filtered to a known layer");
		let file_name = path
			.file_name()
			.and_then(|name| name.to_str())
			.ok_or_else(|| format!("non-UTF-8 locale filename: {}", path.display()))?
			.to_string();
		let text = fs::read_to_string(&path)
			.map_err(|e| format!("reading {}: {e}", path.display()))?;
		for (index, line) in text.lines().enumerate() {
			let Some(raw_key) = definition_key(layer, line) else {
				continue;
			};
			definitions
				.entry(normalize(&raw_key))
				.or_default()
				.push(Definition {
					layer,
					file: file_name.clone(),
					line: index + 1,
				});
		}
	}
	Ok(definitions)
}

fn layer_for(path: &Path) -> Option<usize> {
	match path.extension().and_then(|extension| extension.to_str())? {
		"ftl" => Some(0),
		"properties" => Some(1),
		"dtd" => Some(2),
		_ => None,
	}
}

/// Extract a message/entity key from one line. Continuations, attributes and
/// comments deliberately return `None`.
fn definition_key(layer: usize, line: &str) -> Option<String> {
	let line = line.strip_prefix('\u{feff}').unwrap_or(line);
	match layer {
		0 => ftl_key(line),
		1 => properties_key(line),
		2 => dtd_key(line),
		_ => None,
	}
}

fn ftl_key(line: &str) -> Option<String> {
	if line.is_empty() || line.chars().next()?.is_whitespace() {
		return None;
	}
	let equal = line.find('=')?;
	let key = line[..equal].trim();
	if key.is_empty()
		|| key.starts_with('#')
		|| key.starts_with('.')
		|| key.chars().any(char::is_whitespace)
	{
		return None;
	}
	let first = key.chars().next()?;
	if !first.is_ascii_alphabetic() && first != '-' {
		return None;
	}
	Some(key.to_string())
}

fn properties_key(line: &str) -> Option<String> {
	let line = line.trim_start();
	if line.is_empty() || line.starts_with('#') || line.starts_with('!') {
		return None;
	}
	let separator = line.find(|character| character == '=' || character == ':')?;
	let key = line[..separator].trim_end();
	if key.is_empty() || key.chars().any(char::is_whitespace) {
		return None;
	}
	Some(key.to_string())
}

fn dtd_key(line: &str) -> Option<String> {
	let line = line.trim_start();
	let rest = line.strip_prefix("<!ENTITY")?.trim_start();
	// Parameter entities are DTD plumbing, not user-facing strings.
	if rest.starts_with('%') {
		return None;
	}
	let key = rest.split_whitespace().next()?.trim_end_matches('>');
	if key.is_empty() {
		return None;
	}
	Some(key.to_string())
}

/// Make the three spellings of a key comparable without changing identifiers
/// that callers use at runtime.
fn normalize(key: &str) -> String {
	let mut normalized = key
		.trim()
		.to_ascii_lowercase()
		.replace('.', "-")
		.replace('_', "-");
	if let Some(stripped) = normalized.strip_prefix("zotero-") {
		normalized = stripped.to_string();
	}
	normalized
}

fn aggregate(
	scans: &[LocaleScan],
) -> (
	BTreeMap<String, Counts>,
	BTreeMap<String, (String, Vec<Definition>)>,
) {
	let mut actual: BTreeMap<String, Counts> = BTreeMap::new();
	let mut details: BTreeMap<String, (String, Vec<Definition>)> = BTreeMap::new();
	let mut detail_sizes: BTreeMap<String, usize> = BTreeMap::new();

	for scan in scans {
		for (key, definitions) in &scan.definitions {
			if definitions.len() < 2 {
				continue;
			}
			let mut counts = Counts::default();
			for definition in definitions {
				counts.add(definition.layer);
			}
			let aggregate = actual.entry(key.clone()).or_default();
			for index in 0..LAYERS.len() {
				aggregate.0[index] = aggregate.0[index].max(counts.0[index]);
			}
			if detail_sizes.get(key).copied().unwrap_or(0) < definitions.len() {
				detail_sizes.insert(key.clone(), definitions.len());
				details.insert(key.clone(), (scan.locale.clone(), definitions.clone()));
			}
		}
	}
	(actual, details)
}

fn load_baseline(path: &Path) -> Result<BTreeMap<String, Counts>, String> {
	let text = fs::read_to_string(path)
		.map_err(|e| format!("reading {}: {e}", path.display()))?;
	let value: Value = serde_json::from_str(&text)
		.map_err(|e| format!("parsing {}: {e}", path.display()))?;
	if value.get("schema").and_then(Value::as_u64) != Some(1) {
		return Err(format!("{}: expected schema 1", path.display()));
	}
	let duplicates = value
		.get("duplicates")
		.and_then(Value::as_array)
		.ok_or_else(|| format!("{}: missing duplicates array", path.display()))?;

	let mut baseline = BTreeMap::new();
	for (index, item) in duplicates.iter().enumerate() {
		let key = item
			.get("key")
			.and_then(Value::as_str)
			.filter(|key| !key.is_empty())
			.ok_or_else(|| format!("{}: duplicate {index} has no key", path.display()))?;
		let mut counts = Counts::default();
		for (layer_index, layer) in LAYERS.iter().enumerate() {
			let count = item.get(*layer).and_then(Value::as_u64).unwrap_or(0) as usize;
			counts.0[layer_index] = count;
		}
		if counts.total() < 2 {
			return Err(format!(
				"{}: duplicate '{key}' must have at least two definitions",
				path.display()
			));
		}
		if baseline.insert(key.to_string(), counts).is_some() {
			return Err(format!("{}: duplicate '{key}' appears twice", path.display()));
		}
	}
	Ok(baseline)
}

fn compare(
	actual: &BTreeMap<String, Counts>,
	details: &BTreeMap<String, (String, Vec<Definition>)>,
	baseline: &BTreeMap<String, Counts>,
) -> Result<usize, String> {
	let mut errors = Vec::new();

	for (key, counts) in actual {
		match baseline.get(key) {
			None => {
				let (locale, definitions) = details
					.get(key)
					.expect("every actual duplicate has a detail");
				let definitions = definitions
					.iter()
					.map(ToString::to_string)
					.collect::<Vec<_>>()
					.join(", ");
				errors.push(format!(
					"localization: new duplicate key '{key}' in {locale} ({definitions}); \
					 keep only one live definition"
				));
			}
			Some(expected) if counts != expected => {
				if counts.grew_from(*expected) {
					errors.push(format!(
						"localization: duplicate key '{key}' grew (baseline {expected}; actual {counts}); \
						 remove the extra definition instead of adding it to the baseline"
					));
				}
				else {
					errors.push(format!(
						"localization: baseline entry '{key}' shrank (baseline {expected}; actual {counts}); \
						 remove the entry from {BASELINE_PATH} so the list only shrinks"
					));
				}
			}
			Some(_) => {}
		}
	}

	for (key, expected) in baseline {
		if !actual.contains_key(key) {
			errors.push(format!(
				"localization: stale baseline entry '{key}' ({expected}); \
				 remove it from {BASELINE_PATH} so the list only shrinks"
			));
		}
	}

	if errors.is_empty() {
		Ok(actual.len())
	}
	else {
		Err(errors.join("\n"))
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	fn counts(ftl: usize, properties: usize, dtd: usize) -> Counts {
		Counts::new(ftl, properties, dtd)
	}

	fn detail(locale: &str) -> (String, Vec<Definition>) {
		(
			locale.to_string(),
			vec![Definition {
				layer: 0,
				file: "zotero.ftl".to_string(),
				line: 1,
			}],
		)
	}

	#[test]
	fn normalizes_the_three_layer_spellings() {
		assert_eq!(normalize("general-cancel"), "general-cancel");
		assert_eq!(normalize("general.cancel"), "general-cancel");
		assert_eq!(normalize("zotero.general.cancel"), "general-cancel");
		assert_eq!(normalize("general_cancel"), "general-cancel");
	}

	#[test]
	fn extracts_one_key_per_layer() {
		assert_eq!(ftl_key("general-cancel = Cancel").as_deref(), Some("general-cancel"));
		assert_eq!(
			properties_key("general.cancel = Cancel").as_deref(),
			Some("general.cancel")
		);
		assert_eq!(
			dtd_key("<!ENTITY zotero.general.cancel \"Cancel\">").as_deref(),
			Some("zotero.general.cancel")
		);
	}

	#[test]
	fn ignores_ftl_attributes_continuations_and_comments() {
		assert_eq!(ftl_key("    .label = Cancel"), None);
		assert_eq!(ftl_key("    Cancel"), None);
		assert_eq!(ftl_key("# general-cancel = Cancel"), None);
	}

	#[test]
	fn ignores_properties_comments_and_dtd_parameter_entities() {
		assert_eq!(properties_key("# general.cancel = Cancel"), None);
		assert_eq!(properties_key("! general.cancel = Cancel"), None);
		assert_eq!(dtd_key("<!ENTITY % zotero.general.cancel \"Cancel\">"), None);
	}

	#[test]
	fn accepts_an_unchanged_baseline() {
		let actual = BTreeMap::from([("general-cancel".to_string(), counts(2, 0, 1))]);
		let baseline = actual.clone();
		let mut details = BTreeMap::new();
		details.insert("general-cancel".to_string(), detail("en-US"));
		assert_eq!(compare(&actual, &details, &baseline).unwrap(), 1);
	}

	#[test]
	fn rejects_a_new_duplicate_key() {
		let actual = BTreeMap::from([("new-key".to_string(), counts(1, 1, 0))]);
		let mut details = BTreeMap::new();
		details.insert("new-key".to_string(), detail("en-US"));
		let error = compare(&actual, &details, &BTreeMap::new()).unwrap_err();
		assert!(error.contains("new duplicate key 'new-key'"), "{error}");
		assert!(error.contains("ftl zotero.ftl:1"), "{error}");
	}

	#[test]
	fn rejects_a_baseline_entry_that_grows() {
		let actual = BTreeMap::from([("general-cancel".to_string(), counts(3, 0, 1))]);
		let baseline = BTreeMap::from([("general-cancel".to_string(), counts(2, 0, 1))]);
		let mut details = BTreeMap::new();
		details.insert("general-cancel".to_string(), detail("en-US"));
		let error = compare(&actual, &details, &baseline).unwrap_err();
		assert!(error.contains("grew"), "{error}");
	}

	#[test]
	fn rejects_a_stale_baseline_entry() {
		let actual = BTreeMap::new();
		let baseline = BTreeMap::from([("general-cancel".to_string(), counts(2, 0, 1))]);
		let error = compare(&actual, &BTreeMap::new(), &baseline).unwrap_err();
		assert!(error.contains("stale baseline entry"), "{error}");
	}

	#[test]
	fn rejects_a_baseline_entry_that_shrinks() {
		let actual = BTreeMap::from([("general-cancel".to_string(), counts(1, 0, 1))]);
		let baseline = BTreeMap::from([("general-cancel".to_string(), counts(2, 0, 1))]);
		let mut details = BTreeMap::new();
		details.insert("general-cancel".to_string(), detail("en-US"));
		let error = compare(&actual, &details, &baseline).unwrap_err();
		assert!(error.contains("shrank"), "{error}");
	}
}
