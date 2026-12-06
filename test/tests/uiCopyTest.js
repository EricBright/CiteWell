"use strict";

// Shipped copy, not code comments and not data formats (docs/ui.md, D54).
// The test runtime can run under a translation (it resolves to en-GB on this
// machine), so the scan reads the en-US source files, which are the copy this
// project owns and the build copies. Preference panes are content, not locale,
// and are read through chrome:// as shipped.
const SUPPORTED_LOCALES = [
	"en-US", "en-GB", "de", "fr-FR", "es-ES", "ja-JP", "zh-CN", "zh-TW",
];
const LOCALE_FILES = [
	"chrome/locale/en-US/zotero/zotero.ftl",
	"chrome/locale/en-US/zotero/zotero.properties",
	"chrome/locale/en-US/zotero/mozilla/updates.properties",
	"chrome/locale/en-US/zotero/citewell.ftl",
];

function repoRoot() {
	let appDir = Services.dirsvc.get("XREExeF", Ci.nsIFile).parent.path;
	let root = PathUtils.parent(PathUtils.parent(PathUtils.parent(appDir)));
	return root;
}

async function readLocale(relative) {
	// A source build keeps chrome/ under the repository root; an installed app
	// has no source tree, and the copy scan is a development check.
	let root = repoRoot();
	return Zotero.File.getContentsAsync(`${root}/${relative}`);
}
const EM_DASH = "\u2014";

function offenders(text) {
	let found = [];
	let lines = text.split("\n");
	for (let i = 0; i < lines.length; i++) {
		let line = lines[i];
		// A comment is not read by the person using the app.
		if (line.trimStart().startsWith("#")) continue;
		if (line.includes(EM_DASH)) {
			found.push(`${i + 1}: ${line.trim()}`);
		}
	}
	return found;
}

describe("UI copy", function () {
	it("should resolve the startup error title and message", function () {
		// The pane's startup-error path reads these strings; general.error moved to Fluent
		let title = Zotero.getString('general.error');
		assert.isNotEmpty(title);
		assert.notEqual(title, 'general.error');
		assert.include(Zotero.getString('startupError', [Zotero.appName]), Zotero.appName);
	});
	
	it("should carry no em dash in the shipped locale strings", async function () {
		for (let relative of LOCALE_FILES) {
			let text = await readLocale(relative);
			assert.lengthOf(
				offenders(text), 0,
				`${relative}\n${offenders(text).join("\n")}`
			);
		}
	});

	it("should carry no em dash in preference pane copy", async function () {
		await Zotero.PreferencePanes.loadBuiltInPanes();
		let panes = Zotero.PreferencePanes.builtInPanes;
		assert.isAbove(panes.length, 0, "no preference panes were loaded");
		for (let pane of panes) {
			let text = await Zotero.File.getContentsFromURLAsync(pane.src);
			assert.lengthOf(
				offenders(text),
				0,
				`${pane.src}\n${offenders(text).join("\n")}`
			);
		}
	});

	it("should keep English confirmation prompts direct", async function () {
		let keys = [
			"dataDir.unsafeLocation.selected.areYouSure",
			"pane.feed.deleteWithItems",
			"pane.collections.emptyTrash",
			"pane.collections.removeLibrary.text",
			"pane.tagSelector.delete.message",
			"pane.tagSelector.deleteAutomatic.message",
			"pane.items.trash",
			"pane.items.trash.multiple",
			"pane.items.delete",
			"pane.items.delete.multiple",
			"pane.items.remove",
			"pane.items.remove.multiple",
			"pane.items.removeFromOther",
			"pane.items.removeFromPublications",
			"pane.items.removeFromPublications.multiple",
			"pane.items.removeRecursive",
			"pane.items.removeRecursive.multiple",
			"pane.item.changeType.text",
			"pane.item.notes.delete.confirm",
			"pane.item.attachments.rename.confirmExtChange.text1",
			"pane.item.attachments.delete.confirm",
			"ingester.importFile.text",
			"styles.validationWarning",
			"integration.regenerate.title",
			"integration.revertAll.title",
			"integration.revert.title",
			"integration.removeBibEntry.body",
			"integration.emptyCitationWarning.body",
			"integration.missingItem.single",
			"integration.missingItem.multiple",
			"integration.removeCodesWarning",
			"integration.upgradeWarning",
			"integration.citationChanged",
			"integration.citationChanged.edit",
		];
		for (let locale of ["en-US", "en-GB"]) {
			let text = await readLocale(`chrome/locale/${locale}/zotero/zotero.properties`);
			for (let key of keys) {
				let value;
				for (let line of text.split("\n")) {
					let index = line.indexOf("=");
					if (index > 0 && line.slice(0, index).trim() === key) {
						value = line.slice(index + 1).trim();
						break;
					}
				}
				assert.ok(value, `${locale} is missing ${key}`);
				assert.notMatch(
					value,
					/\b(Are you sure|Do you want|you|your|you're|you've)\b/i,
					`${locale} ${key} still addresses the reader`
				);
			}
		}
	});

	it("should keep the Docs handoff generic and the reason specific", async function () {
		let text = await readLocale(LOCALE_FILES[0]);
		let open = text.match(/^docs-gate-open = (.+)$/m);
		assert.ok(open, "docs-gate-open is missing");
		assert.notInclude(open[1], "Firefox", "the button opens whatever browser is configured");
		assert.include(open[1].toLowerCase(), "browser");
		let title = text.match(/^docs-gate-title = (.+)$/m);
		assert.ok(title, "docs-gate-title is missing");
		assert.include(title[1], "Firefox", "the reason names Firefox because it is specific");
	});

	it("should send the Docs gate to the Connector page", async function () {
		let text = await Zotero.File.getContentsAsync(
			`${repoRoot()}/chrome/content/zotero/browseDocsGate.js`
		);
		assert.include(text, "https://www.zotero.org/download/connectors");
		assert.notInclude(text, "https://www.zotero.org/download\"");
	});

	it("should keep every Docs gate step on one numbered line", async function () {
		let text = await readLocale(LOCALE_FILES[0]);
		for (let n of [1, 2, 3]) {
			let match = text.match(new RegExp(`^docs-gate-step${n} = (.+)$`, "m"));
			assert.ok(match, `docs-gate-step${n} is missing`);
			assert.match(match[1], new RegExp(`^${n}\\. `), `step ${n} is not numbered`);
			assert.notInclude(match[1], EM_DASH, `step ${n} uses an em dash`);
		}
	});

	it("should keep the empty library to one welcome line", async function () {
		// The removed instructions named a connector that no longer exists and
		// linked to Zotero's Quick Start Guide. Guidance lives in the Help menu.
		let copy = await readLocale("chrome/locale/en-US/zotero/zotero.properties");
		assert.notInclude(copy, "pane.items.intro.text2");
		assert.notInclude(copy, "pane.items.intro.text3");
		let source = await readLocale("chrome/content/zotero/collectionViewItemTree.js");
		assert.notInclude(source, "pane.items.intro.text2");
		assert.notInclude(source, "pane.items.intro.text3");
		assert.include(source, "pane.items.intro.text1");
	});

	it("should send Help to CiteWell's own page", async function () {
		// Zotero's support site would answer for a different product.
		assert.equal(Zotero.HELP_URL, "https://github.com/EricBright/CiteWell");
		let source = await readLocale("chrome/content/zotero/standalone/standalone.js");
		assert.include(source, "Zotero.HELP_URL");
	});

	it("should send problem reports to CiteWell's tracker", async function () {
		assert.equal(
			Zotero.REPORT_PROBLEM_URL,
			"https://github.com/EricBright/CiteWell/issues/new"
		);
		let pane = await readLocale("chrome/content/zotero/zoteroPane.xhtml");
		assert.include(pane, 'data-l10n-id="report-problem-menuitem"');
		assert.notInclude(pane, "&helpReportErrors.label;");
		let fluent = await readLocale(LOCALE_FILES[0]);
		assert.include(fluent, "report-problem-menuitem");
		let source = await readLocale("chrome/content/zotero/zoteroPane.js");
		assert.include(source, "Zotero.REPORT_PROBLEM_URL");
		let copy = await readLocale("chrome/locale/en-US/zotero/zotero.properties");
		assert.include(copy, "reportProblem.copyFailed");
		// The inherited wizard posted the log to repo.zotero.org; no reachable path
		// may still open it.
		assert.notInclude(source, "errorReport.xhtml");
	});

	it("should keep the local API beside agent access", async function () {
		let manifest = JSON.parse(await readLocale("resource/settings/panes.json"));
		let section = (manifest.sections || []).find(entry => entry.id === "local-api");
		assert.ok(section, "the local API group is missing from the catalog");
		assert.equal(section.paneId, "zotero-prefpane-agent");
		let itemIDs = (section.items || []).map(item => item.id);
		assert.include(itemIDs, "local-api-enabled");
		assert.include(itemIDs, "local-api-clear");
		assert.equal(section.titleKey, "local-api-title");
		let agent = await readLocale(
			"chrome/content/zotero/preferences/preferences_agent.xhtml"
		);
		assert.notInclude(agent, "enable-local-api");
		let advanced = await readLocale(
			"chrome/content/zotero/preferences/preferences_advanced.xhtml"
		);
		assert.notInclude(advanced, "enable-local-api");
		assert.notInclude(advanced, "httpServer.localAPI.enabled");
	});

	it("should keep the connector explanation in Settings", async function () {
		assert.equal(
			Zotero.CONNECTORS_URL,
			"https://www.zotero.org/download/connectors"
		);
		let manifest = JSON.parse(await readLocale("resource/settings/panes.json"));
		let section = (manifest.sections || []).find(
			entry => entry.id === "browser-connector"
		);
		assert.ok(section, "the connector section is missing from the catalog");
		assert.equal(section.paneId, "zotero-prefpane-integrations");
		let itemIDs = (section.items || []).map(item => item.id);
		assert.include(itemIDs, "browser-connector-body1");
		assert.include(itemIDs, "browser-connector-download");
		let pane = await readLocale(
			"chrome/content/zotero/preferences/preferences_integrations.xhtml"
		);
		assert.notInclude(pane, "connector-download");
		assert.notInclude(pane, "zotero-prefpane-integrations-connector");
		let advanced = await readLocale(
			"chrome/content/zotero/preferences/preferences_advanced.xhtml"
		);
		assert.notInclude(advanced, "connector-download");
		let menu = await readLocale("chrome/content/zotero/zoteroPane.xhtml");
		assert.notInclude(menu, "installConnector");
		let prompt = await readLocale(
			"chrome/content/zotero/xpcom/server/server_connector.js"
		);
		assert.notInclude(prompt, "CONNECTORS_URL");
		assert.include(prompt, "openPreferences('zotero-prefpane-integrations')");
		for (let locale of SUPPORTED_LOCALES) {
			let properties = await readLocale(
				`chrome/locale/${locale}/zotero/zotero.properties`
			);
			assert.notInclude(
				properties, "connector.section.",
				`${locale} still carries the old connector strings`
			);
			let fluent = await readLocale(
				`chrome/locale/${locale}/zotero/preferences.ftl`
			);
			for (let key of [
				"browser-connector-title",
				"browser-connector-body1",
				"browser-connector-body2",
				"browser-connector-download",
			]) {
				assert.include(fluent, key, `${locale} is missing ${key}`);
			}
		}
	});

	it("should carry every app-owned key in every maintained locale", async function () {
		let keys = [
			"preferences-pane-maintenance",
			"dialog-about-title",
			"dialog-confirm-action-title",
			"dialog-merge-title",
			"dialog-quick-copy-site-editor-title",
			"dialog-publications-title",
			"integration-mendeley-import-open-importer",
			"data-dir-nonempty-text",
			"data-dir-empty-text",
			"data-dir-in-installation-dir-selected",
			"data-dir-in-installation-dir-existing",
			"locate-view-on-service",
			"locate-open-file",
			"new-record-add",
			"new-record-common-types",
			"new-record-more-types",
			"new-record-identifier-placeholder",
		];
		for (let locale of SUPPORTED_LOCALES) {
			let fluent = await readLocale(`chrome/locale/${locale}/zotero/citewell.ftl`);
			for (let key of keys) {
				assert.include(fluent, `${key} =`, `${locale} is missing ${key}`);
			}
			assert.notInclude(fluent, "...", `${locale} still has an ASCII ellipsis`);
		}
	});

	it("should resolve every app-owned dialog title", function () {
		for (let [key, value] of [
			["dialog-about-title", "About CiteWell"],
			["dialog-confirm-action-title", "Confirm Action"],
			["dialog-merge-title", "Merge Records"],
			["dialog-quick-copy-site-editor-title", "Quick Copy Site Editor"],
			["dialog-publications-title", "Publications"],
		]) {
			assert.equal(
				Zotero.CiteWell.getString(key, "fallback"),
				value,
				`${key} did not resolve from citewell.ftl`
			);
		}
	});

	it("should resolve app-owned copy instead of the inherited strings", function () {
		assert.match(
			Zotero.CiteWell.getString(
				"integration-mendeley-import-open-importer",
				"integration.mendeleyImport.openImporter"
			),
			/…$/
		);
		let nonempty = Zotero.CiteWell.getString(
			"data-dir-nonempty-text",
			"dataDir.selectedDirNonEmpty.text"
		);
		assert.include(nonempty, "CiteWell");
		assert.notInclude(nonempty, "Zotero");
		let empty = Zotero.CiteWell.getString(
			"data-dir-empty-text",
			"dataDir.selectedDirEmpty.text",
			"CiteWell"
		);
		assert.include(empty, "CiteWell");
		assert.notInclude(empty, "Zotero");
	});

	it("should title the file locator as the locator, not Preferences", async function () {
		let markup = await readLocale("chrome/content/zotero/locateManager.xhtml");
		assert.include(
			markup,
			'title="&zotero.preferences.locate.locateEngineManager;"'
		);
		assert.notInclude(markup, 'title="&zotero.preferences.title;"');
	});

	it("should describe CiteWell in the desktop entry", async function () {
		let desktop = await readLocale("packaging/citewell.desktop");
		assert.include(desktop, "Comment=Citation catalogue for Linux");
		assert.include(desktop, "GenericName=Citation Manager");
		assert.include(desktop, "Keywords=citation;bibliography;reference;research;library;csl;bibtex;");
		assert.include(desktop, "StartupNotify=true");
		assert.notInclude(desktop, "text/application/x-research-info-systems");
	});

	it("should bind a title to every live dialog", async function () {
		let dialogs = [
			["chrome/content/zotero/about.xhtml", "dialog-about-title"],
			["chrome/content/zotero/hardConfirmationDialog.xhtml", "dialog-confirm-action-title"],
			["chrome/content/zotero/merge.xhtml", "dialog-merge-title"],
			["chrome/content/zotero/preferences/quickCopySiteEditor.xhtml",
				"dialog-quick-copy-site-editor-title"],
			["chrome/content/zotero/publicationsDialog.xhtml", "dialog-publications-title"],
		];
		for (let [file, key] of dialogs) {
			let markup = await readLocale(file);
			assert.include(markup, `setWindowTitle(window, '${key}')`, `${file} has no title key`);
			assert.notInclude(markup, `data-l10n-id="${key}"`,
				`${file} must not localize the window root`);
		}
	});

	it("should send help to CiteWell's own community", async function () {
		assert.equal(
			Zotero.DISCUSSIONS_URL,
			"https://github.com/EricBright/CiteWell/discussions"
		);
		let pane = await readLocale("chrome/content/zotero/zoteroPane.xhtml");
		assert.include(pane, 'id="discussions"');
		assert.notInclude(pane, "troubleShooting");
		assert.notInclude(pane, "feedbackPage");
		assert.notInclude(pane, "post-upgrade-container");
		let advanced = await readLocale(
			"chrome/content/zotero/preferences/preferences_advanced.js"
		);
		assert.notInclude(advanced, "zotero_data");
		let wizard = await readLocale("chrome/content/zotero/import/importWizard.xhtml");
		assert.notInclude(wizard, "mendeley_import");
	});

	it("should not link Mendeley import to Zotero help", async function () {
		for (let locale of SUPPORTED_LOCALES) {
			let fluent = await readLocale(`chrome/locale/${locale}/zotero/zotero.ftl`);
			let line = fluent.split("\n").find(
				candidate => candidate.trimStart().startsWith("import-mendeley-encrypted")
			);
			if (!line) continue;
			assert.notInclude(line, "Zotero", `${locale}: Mendeley error`);
			assert.include(fluent, "ask-question-menuitem", `${locale}: no question label`);
		}
	});

	it("should not call the app Zotero in any supported locale", async function () {
		// The strings name the application itself, not an upstream service or an
		// inherited identifier. Zotero here is the previous product's name.
		let keys = [
			"general.operationInProgress",
			"pane.items.attach.link.uri.unrecognized",
			"startupError.databaseInUse",
			"startupError.zoteroVersionIsOlder",
			"db.integrityCheck.failed",
			"db.integrityCheck.repairAttempt",
			"db.integrityCheck.errorsFixed",
			"db.integrityCheck.errorsNotFixed",
			"db.integrityCheck.reportInForums",
			"report.title.default",
			"lookup.failure.description",
			"lookup.failureToID.description",
			"styles.editor.warning.noItems",
			"styles.preview.instructions",
			"styles.validationWarning",
			"standalone.rootWarning",
			"proxies.recognized.message",
			"standalone.addonInstallationFailed.body",
			"upgrade.nonupgradeableDB1",
			"upgrade.nonupgradeableDB2",
			"upgrade.failed",
			"upgrade.dbUpdateRequired",
			"upgrade.integrityCheckFailed",
			"upgrade.couldNotMigrate",
			"ingester.scrapeErrorDescription.previousError",
		];
		let entities = [
			["csledit.dtd", "styles.editor"],
			["cslpreview.dtd", "styles.preview"],
			["preferences.dtd", "zotero.preferences.title"],
		];
		for (let locale of SUPPORTED_LOCALES) {
			let properties = await readLocale(
				`chrome/locale/${locale}/zotero/zotero.properties`
			);
			for (let key of keys) {
				let line = properties.split("\n").find(
					candidate => candidate.trimStart().startsWith(key + " ")
						|| candidate.trimStart().startsWith(key + "=")
				);
				if (!line) continue;
				assert.notInclude(line, "Zotero", `${locale}: ${key}`);
			}
			for (let [file, entity] of entities) {
				let text = await readLocale(`chrome/locale/${locale}/zotero/${file}`);
				let match = text.match(
					new RegExp(`<!ENTITY\\s+${entity}\\s+"([^"]*)"`)
				);
				if (!match) continue;
				assert.notInclude(match[1], "Zotero", `${locale}: ${file}:${entity}`);
			}
		}
	});

	it("should not call the word-processor format Zotero", async function () {
		for (let locale of SUPPORTED_LOCALES) {
			let properties = await readLocale(
				`chrome/locale/${locale}/zotero/zotero.properties`
			);
			let leftovers = properties.split("\n").filter(
				line => line.trimStart().startsWith("integration.") && line.includes("Zotero")
			);
			assert.lengthOf(leftovers, 0, `${locale}: ${leftovers.join(" | ")}`);
			let fluent = await readLocale(
				`chrome/locale/${locale}/zotero/integration.ftl`
			);
			assert.notInclude(fluent, "Zotero", `${locale}: integration.ftl`);
		}
	});

	it("should ship only the maintained locales", function () {
		assert.sameMembers(
			Services.locale.availableLocales,
			SUPPORTED_LOCALES
		);
		assert.sameMembers(
			Object.keys(Zotero.Locale.availableLocales),
			SUPPORTED_LOCALES
		);
		assert.include(SUPPORTED_LOCALES, Zotero.locale);
	});

	it("should translate the problem-report copy in every supported locale", async function () {
		let keys = [
			"reportProblem.copied",
			"reportProblem.copiedHint",
			"reportProblem.copyFailed",
			"reportProblem.copyFailedHint",
		];
		for (let locale of SUPPORTED_LOCALES) {
			let properties = await readLocale(
				`chrome/locale/${locale}/zotero/zotero.properties`
			);
			for (let key of keys) {
				assert.include(properties, key, `${locale} is missing ${key}`);
			}
			let fluent = await readLocale(`chrome/locale/${locale}/zotero/zotero.ftl`);
			assert.include(
				fluent, "report-problem-menuitem",
				`${locale} is missing the Report a Problem label`
			);
		}
	});

	it("should offer a Browse action on an empty library", async function () {
		let tree = await readLocale("chrome/content/zotero/collectionViewItemTree.js");
		assert.include(tree, "Browse the web");
		assert.include(tree, '"open-browse"');
		let itemTree = await readLocale("chrome/content/zotero/itemTree.js");
		assert.include(itemTree, '"open-browse"');
	});
});

// D63: support and help go to CiteWell's own pages, never to Zotero's support
// site. The pane registry is data, so the copy scan above cannot see it.
describe("Support links", function () {
	const REPO = "https://github.com/EricBright/CiteWell";
	const HELP_PANES = [
		"zotero-prefpane-general",
		"zotero-prefpane-cite",
		"zotero-prefpane-advanced",
	];

	it("should keep every settings help link on CiteWell's pages", async function () {
		let text = await readLocale("resource/settings/panes.json");
		let panes = JSON.parse(text).panes;
		let withHelp = panes.filter(pane => pane.helpURL).map(pane => pane.id);
		for (let id of HELP_PANES) {
			assert.include(withHelp, id, `${id} lost its help link`);
		}
		for (let pane of panes) {
			if (!pane.helpURL) continue;
			assert.notInclude(
				pane.helpURL, "zotero.org",
				`${pane.id} points at Zotero's site`
			);
			assert.match(
				pane.helpURL, /^https:\/\/github\.com\/EricBright\/CiteWell(\/|$)/,
				`${pane.id} does not point at CiteWell`
			);
		}
	});

	it("should point the app's help and discussions URLs at CiteWell", async function () {
		let src = await readLocale("chrome/content/zotero/xpcom/zotero.js");
		assert.include(src, `this.HELP_URL = '${REPO}';`);
		assert.include(src, `this.DISCUSSIONS_URL = '${REPO}/discussions';`);
		// The connector page is a named exception (D63), so it stays on zotero.org.
		assert.include(
			src, "this.CONNECTORS_URL = 'https://www.zotero.org/download/connectors';"
		);
	});

	// The settings links were easy to miss because they live in data, and the
	// first sweep missed every link outside Settings. Scan the source, not the
	// rendered UI, so a new link fails here even if no test opens its dialog.
	const ALLOWLIST = new Map([
		["utilities_internal.js", "the OpenURL resolver list is fetched data, not documentation"],
		["server_localAPI.js", "matches are comments that mirror the upstream API reference"],
		["runJS.js", "developer console, not a user surface"],
	]);

	it("should not send anyone from the app to Zotero's support site", async function () {
		let files = [];
		let stack = [`${repoRoot()}/chrome/content`];
		while (stack.length) {
			let dir = stack.pop();
			for (let path of await IOUtils.getChildren(dir)) {
				let stat = await IOUtils.stat(path);
				if (stat.type === "directory") stack.push(path);
				else if (/\.(js|xhtml)$/.test(path)) files.push(path);
			}
		}
		assert.isAbove(files.length, 100, "the source scan found too few files");

		let offenders = [];
		for (let path of files) {
			let name = PathUtils.filename(path);
			if (ALLOWLIST.has(name)) continue;
			let lines = (await Zotero.File.getContentsAsync(path)).split("\n");
			for (let i = 0; i < lines.length; i++) {
				let text = lines[i].trim();
				if (text.startsWith("//") || text.startsWith("*")
						|| text.startsWith("/*") || text.startsWith("<!--")) {
					continue;
				}
				if (lines[i].includes("zotero.org/support")) {
					offenders.push(`${name}:${i + 1}`);
				}
			}
		}
		assert.lengthOf(offenders, 0, `support links remain in ${offenders.join(", ")}`);
	});
});
