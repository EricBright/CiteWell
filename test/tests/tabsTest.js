describe("Zotero_Tabs", function() {
	var win, doc, zp, tabs;

	before(async function () {
		win = await loadZoteroPane();
		doc = win.document;
		zp = win.ZoteroPane;
		tabs = win.Zotero_Tabs;
	});

	after(function () {
		win.close();
	});

	describe("Accessibility", function () {
		it("should expose the tab name, role and selected state", function () {
			let tab = doc.querySelector("#tab-bar-container .tab.selected");
			assert.ok(tab, "no selected tab");
			assert.equal(tab.getAttribute("role"), "tab");
			assert.equal(tab.getAttribute("aria-selected"), "true");
			assert.ok(tab.getAttribute("aria-label"), "the tab has no accessible name");
		});
	});

	describe("Title rendering", function () {
		// D30: no in-app reader
		it.skip("should render citeproc.js markup in a tab title", async function () {
			let item = await createDataObject('item', {
				title: 'Not italic, <i>italic</i>'
			});
			let attachment = await importPDFAttachment(item);
			let reader = await Zotero.Reader.open(attachment.id);
			let tab;
			while (!tab?.textContent.includes('Not italic, italic')) {
				await Zotero.Promise.delay(10);
				tab = doc.querySelector(`#tab-bar-container .tab[data-id="${reader.tabID}"]`);
			}
			assert.include(tab.querySelector('i').textContent, 'italic');
		});
		
		// D30: no in-app reader
		it.skip("should not render unknown markup in a tab title", async function () {
			let item = await createDataObject('item', {
				title: 'Something bad <img src="missing.jpg" onerror="alert(1)">'
			});
			let attachment = await importPDFAttachment(item);
			let reader = await Zotero.Reader.open(attachment.id);
			let tab;
			while (!tab?.textContent.includes('Something bad <img src="missing.jpg" onerror="alert(1)">')) {
				await Zotero.Promise.delay(10);
				tab = doc.querySelector(`#tab-bar-container .tab[data-id="${reader.tabID}"]`);
			}
			assert.notOk(tab.querySelector('img'));
		});
	});

	describe("Tabs menu", function () {
		it("should filter and highlight tabs case- and accent-insensitively", async function () {
			// One precomposed and one decomposed (e + combining acute accent) title
			let ids = ['Séance notes', 'Other', 'Cafe' + '\u0301' + ' society'].map(title => tabs.add({
				type: 'library-unloaded',
				title,
				data: { state: {} },
				select: false
			}).id);
			let panel = tabs.tabsMenuPanel;
			try {
				let shown = new Promise(resolve => panel.addEventListener('popupshown', resolve, { once: true }));
				tabs.showTabsMenu(true);
				await shown;
				let input = panel.querySelector('#zotero-tabs-menu-filter');
				let filter = (value) => {
					input.value = value;
					input.dispatchEvent(new win.Event('input'));
				};
				let getRow = tabID => panel.querySelector(`.row[data-tab-id="${tabID}"]`);

				filter('SEANCE');
				assert.ok(getRow(ids[0]));
				assert.notOk(getRow(ids[1]));
				assert.notOk(getRow(ids[2]));
				assert.equal(getRow(ids[0]).querySelector('b').textContent, 'Séance');

				filter('séance');
				assert.ok(getRow(ids[0]));

				filter('cafe');
				assert.notOk(getRow(ids[0]));
				assert.ok(getRow(ids[2]));
				// The combining mark is part of the highlighted match
				assert.equal(getRow(ids[2]).querySelector('b').textContent, 'Cafe' + '\u0301');

				filter('caf');
				assert.equal(getRow(ids[2]).querySelector('b').textContent, 'Caf');
			}
			finally {
				tabs.showTabsMenu(false);
				tabs.close(ids);
			}
		});
	});
});
