describe("Settings tab (D48)", function () {
	var win, doc;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
	});

	after(function () {
		win.Zotero_Tabs.closeAll();
		win.close();
	});

	// The hosting spike, kept as the regression guard for the platform behavior
	// the whole design rests on: a XUL <window> document lives in an iframe,
	// initializes there, and cannot close the main window from inside.
	it("hosts the preferences window document in an iframe", async function () {
		this.timeout(30000);
		let iframe = doc.createElementNS("http://www.w3.org/1999/xhtml", "iframe");
		iframe.setAttribute("src", "chrome://zotero/content/preferences/preferences.xhtml");
		// Invisible on purpose: this raw platform probe must never flash over the
		// UI during test runs (it did — caught in a user screenshot).
		iframe.style.width = "10px";
		iframe.style.height = "10px";
		iframe.style.visibility = "hidden";

		let diag = "not loaded";
		doc.documentElement.appendChild(iframe);
		await Zotero.Promise.delay(5000);

		let iwin = iframe.contentWindow;
		let idoc = iwin && iwin.document;
		diag = "contentWindow=" + !!iwin
			+ " readyState=" + (idoc && idoc.readyState)
			+ " root=" + (idoc && idoc.documentElement
				? idoc.documentElement.localName : "(none)")
			+ " prefsNav=" + !!(idoc && idoc.getElementById("prefs-navigation"))
			+ " Zotero_Preferences=" + !!(iwin && iwin.Zotero_Preferences);

		assert.ok(iwin, "contentWindow reachable; diag: " + diag);
		assert.equal(
			idoc.documentElement.localName, "window",
			"iframe document root should be the window element; diag: " + diag
		);
		assert.ok(
			iwin.Zotero_Preferences,
			"preferences logic lives in the iframe window; diag: " + diag
		);
		await waitForCallback(
			() => idoc.getElementById("prefs-navigation")
				&& idoc.getElementById("prefs-navigation").childElementCount > 0,
			8000, 100
		);
		assert.ok(
			idoc.getElementById("prefs-navigation").childElementCount >= 3,
			"navigation list should show several panes; diag: " + diag
		);

		try {
			iwin.close();
		}
		catch (e) {
			// A thrown "not allowed to close" is also acceptable.
		}
		await Zotero.Promise.delay(200);
		assert.isFalse(win.closed, "main window must survive iframe window.close()");

		iframe.remove();
	});

	it("opens, deep-links, reroutes openPreferences, and closes cleanly", async function () {
		this.timeout(45000);
		let SettingsTab = win.Zotero_SettingsTab;
		let Zotero_Tabs = win.Zotero_Tabs;

		// Open straight to the General pane, where DNS now lives (D71).
		let id = SettingsTab.open("zotero-prefpane-general");
		assert.ok(id, "open() returns a tab id");
		assert.equal(Zotero_Tabs.selectedID, id, "settings tab is selected");
		assert.isTrue(SettingsTab.isOpen(id));

		let iframe = SettingsTab.getFrame(id);
		assert.isNotNull(iframe, "frame exists");
		let frameWin = iframe.contentWindow;

		// Deep link: the DNS pane fragment loads inside the frame.
		await waitForCallback(() => {
			try {
				return frameWin.document.getElementById("dns-resolver");
			}
			catch (e) {
				return false;
			}
		}, 10000, 100);
		assert.isNotNull(
			frameWin.document.getElementById("dns-resolver"),
			"DNS pane loaded via deep link"
		);

		// The choke point reroutes: no zotero:pref popup window may open.
		let returned = win.Zotero.Utilities.Internal.openPreferences("zotero-prefpane-library");
		assert.equal(returned, id, "openPreferences reuses the settings tab");
		assert.isNull(
			Services.wm.getMostRecentWindow("zotero:pref"),
			"no preferences popup window may exist"
		);
		await waitForCallback(
			() => frameWin.Zotero_Preferences.navigation.value === "zotero-prefpane-library",
			10000, 100
		);
		assert.equal(
			frameWin.Zotero_Preferences.navigation.value,
			"zotero-prefpane-library",
			"deep link navigates the frame"
		);

		// Second open with a pane reuses the same tab.
		let again = SettingsTab.open("zotero-prefpane-cite");
		assert.equal(again, id, "second open reuses the tab");

		// Ctrl+W inside the frame closes the tab (the frame's own keyset scope).
		frameWin.dispatchEvent(new frameWin.KeyboardEvent("keydown", {
			key: "w", keyCode: 87, ctrlKey: true, bubbles: true, cancelable: true,
		}));
		await waitForCallback(() => !SettingsTab.isOpen(id), 5000, 50);
		assert.isFalse(SettingsTab.isOpen(id), "Ctrl+W closed the settings tab");
		assert.isNull(doc.getElementById(id), "tab container removed from the deck");
		assert.isNull(SettingsTab.getFrame(id), "frame reference released");
	});

	it("shows a loading state and a failure state instead of a blank panel", async function () {
		this.timeout(45000);
		let SettingsTab = win.Zotero_SettingsTab;
		let Zotero_Tabs = win.Zotero_Tabs;

		// The failure renders into the same element the loading phase created, so it
		// is checked while that element still exists. The 5 s probe cap cannot be
		// forced without breaking the frame, so the rendering path is called directly.
		let id = SettingsTab.open();
		assert.ok(id, "open() returns a tab id");
		assert.equal(SettingsTab.getState(id), "loading", "a new tab starts loading");
		let state = SettingsTab._states.get(id);
		SettingsTab._settleStatus(state, "failed");
		assert.equal(SettingsTab.getState(id), "failed");
		let failed = doc.querySelector(".settings-status");
		assert.ok(failed, "the failure status is shown");
		assert.include(failed.textContent, "could not be loaded");
		Zotero_Tabs.close(id);
		await waitForCallback(() => !SettingsTab.isOpen(id), 5000, 50);

		let id2 = SettingsTab.open();
		assert.equal(SettingsTab.getState(id2), "loading");
		let status = doc.querySelector(".settings-status");
		assert.ok(status, "the loading status is shown");
		assert.include(status.textContent, "Loading settings");
		await waitForCallback(
			() => SettingsTab.getState(id2) === "ready",
			15000,
			100
		);
		assert.equal(SettingsTab.getState(id2), "ready");
		assert.isNull(doc.querySelector(".settings-status"), "the status is removed when ready");
		Zotero_Tabs.close(id2);
	});

	it("should keep a pane failure local and put the selection back", async function () {
		this.timeout(45000);
		let SettingsTab = win.Zotero_SettingsTab;
		let Zotero_Tabs = win.Zotero_Tabs;
		let id = SettingsTab.open();
		assert.ok(id, "open() returns a tab id");
		await waitForCallback(() => SettingsTab.getState(id) === "ready", 15000, 100);

		let frameWin = SettingsTab.getFrame(id).contentWindow;
		let navigation = frameWin.Zotero_Preferences.navigation;
		let previous = navigation.value;
		let original = frameWin.Zotero_Preferences.navigateToPane;
		try {
			frameWin.Zotero_Preferences.navigateToPane = () => {
				throw new Error("pane fixture");
			};
			SettingsTab.open("zotero-prefpane-advanced");
			await waitForCallback(
				() => doc.querySelector(".settings-status.error"),
				10000,
				50
			);
			let status = doc.querySelector(".settings-status.error");
			assert.include(status.textContent, "could not be opened");
			assert.equal(SettingsTab.getState(id), "ready", "the tab itself stays usable");
			assert.equal(
				navigation.value,
				previous,
				"the list must not claim a pane that never appeared"
			);
		}
		finally {
			frameWin.Zotero_Preferences.navigateToPane = original;
			Zotero_Tabs.close(id);
		}
	});

	// The Style Manager is inside this tab, and Zotero's own post-install refresh
	// walks `zotero:pref` windows, which this tab is not. Without the fix the style
	// installs but the open list never shows it.
	it("refreshes an open Style Manager after a style install", async function () {
		this.timeout(60000);
		let SettingsTab = win.Zotero_SettingsTab;
		let id = SettingsTab.open("zotero-prefpane-cite");
		assert.ok(id, "settings tab opened");
		let frameWin = SettingsTab.getFrame(id).contentWindow;
		await waitForCallback(
			() => frameWin.Zotero_Preferences?.Cite?.styles,
			30000,
			100
		);
		let pane = frameWin.Zotero_Preferences.Cite;
		let before = pane.styles.length;
		let styleID = "http://www.zotero.org/styles/citewell-settings-refresh-test";
		let title = "CiteWell Settings Refresh Test";
		let csl = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
	<info>
		<title>${title}</title>
		<id>${styleID}</id>
		<updated>2026-01-01T00:00:00+00:00</updated>
	</info>
	<citation><layout><text variable="title"/></layout></citation>
	<bibliography><layout><text variable="title"/></layout></bibliography>
</style>`;
		try {
			await Zotero.Styles.install(csl, styleID, true);
			await waitForCallback(
				() => pane.styles.some(style => style.title === title),
				20000,
				100
			);
			assert.isAbove(
				pane.styles.length,
				before,
				"the open Style Manager must show the installed style"
			);
		}
		finally {
			let style = Zotero.Styles.get(styleID);
			if (style) {
				await style.remove();
			}
			win.Zotero_Tabs.close(id);
		}
	});

	it("sends a deep link to a retired pane to the pane that absorbed it", async function () {
		this.timeout(45000);
		let SettingsTab = win.Zotero_SettingsTab;
		let id = SettingsTab.open("zotero-prefpane-dns");
		assert.ok(id, "settings tab opened");
		let frameWin = SettingsTab.getFrame(id).contentWindow;
		await waitForCallback(
			() => frameWin.Zotero_Preferences?.navigation?.value === "zotero-prefpane-general"
				&& frameWin.document.getElementById("dns-resolver"),
			30000,
			100
		);
		assert.equal(
			frameWin.Zotero_Preferences.navigation.value,
			"zotero-prefpane-general",
			"the retired DNS id must resolve to General, where DNS now lives"
		);
		win.Zotero_Tabs.close(id);
	});

	// Settings is a view, not a document option, and it is used often: it is a
	// top-level menubar command between Tools and Help, with no drop-down.
	it("opens Settings from a top-level menubar item, not from Edit", async function () {
		this.timeout(30000);
		let item = doc.getElementById("menubar-settings");
		assert.ok(item, "the top-level Settings item exists");
		assert.isNull(
			doc.getElementById("menu_EditPreferencesItem"),
			"Edit must not carry a second Settings entry"
		);
		let menubar = doc.getElementById("main-menubar");
		let visible = [...menubar.children].filter(child => !child.hidden);
		let index = visible.indexOf(item);
		assert.isTrue(index > 0, "Settings is a menubar child");
		assert.equal(visible[index - 1].id, "toolsMenu", "Settings sits after Tools");
		assert.equal(visible[index + 1].id, "helpMenu", "Settings sits before Help");

		item.click();
		await waitForCallback(
			() => doc.querySelector("iframe.settings-frame"),
			15000,
			100
		);
		let iframe = doc.querySelector("iframe.settings-frame");
		assert.ok(iframe, "one click opens the Settings tab");
		assert.equal(iframe.getAttribute("title"), "Settings",
			"the Settings frame has no accessible name");
		win.Zotero_Tabs.closeAll();
	});

	// The saved pane is read on load, not through a deep link; both paths have to
	// map an id that was merged away (DNS into General).
	it("maps a saved pane that no longer exists", async function () {
		this.timeout(45000);
		let previous = Zotero.Prefs.get("lastSelectedPrefPane");
		win.Zotero_Tabs.closeAll();
		await Zotero.Promise.delay(200);
		try {
			Zotero.Prefs.set("lastSelectedPrefPane", "zotero-prefpane-dns");
			let id = win.Zotero_SettingsTab.open();
			assert.ok(id, "settings tab opened");
			let frameWin = win.Zotero_SettingsTab.getFrame(id).contentWindow;
			await waitForCallback(
				() => frameWin.Zotero_Preferences?.navigation?.value === "zotero-prefpane-general",
				30000,
				100
			);
			assert.equal(
				frameWin.Zotero_Preferences.navigation.value,
				"zotero-prefpane-general",
				"a saved retired id must land on the pane that absorbed it"
			);
		}
		finally {
			if (previous) {
				Zotero.Prefs.set("lastSelectedPrefPane", previous);
			}
			else {
				Zotero.Prefs.clear("lastSelectedPrefPane");
			}
			win.Zotero_Tabs.closeAll();
		}
	});
});
