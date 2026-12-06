function runHandler(url) {
	var [_, extension] = url.match(/^zotero:\/\/([a-z]+)\//);
	var handler = Services.io.getProtocolHandler('zotero').wrappedJSObject;
	var uri = Services.io.newURI(url, null, null);
	return handler._extensions['zotero://' + extension].newChannel(uri);
}

function readChannel(channel) {
	return new Promise(function (resolve, reject) {
		var data = '';
		var stream = Components.classes['@mozilla.org/scriptableinputstream;1']
			.createInstance(Components.interfaces.nsIScriptableInputStream);
		channel.asyncOpen({
			onStartRequest() {},
			onDataAvailable(request, inputStream, offset, count) {
				stream.init(inputStream);
				data += stream.read(count);
			},
			onStopRequest(request, status) {
				if (Components.isSuccessCode(status)) {
					resolve(data);
				}
				else {
					reject(new Error('Channel failed with status ' + status));
				}
			}
		}).catch(reject);
	});
}

describe("Protocol Handler", function () {
	var win;
	var zp;
	
	before(async function () {
		win = await loadZoteroPane();
		zp = win.ZoteroPane;
	});
	
	after(function () {
		win.close();
	});
	
	describe("zotero://select", function () {
		async function waitForItemSelect(items) {
			if (items instanceof Zotero.Item) {
				items = [items];
			}
			while (true) {
				let selected = zp.getSelectedItems();
				if (selected.every(item => items.includes(item))) {
					return;
				}
				await Zotero.Promise.delay(20);
			}
		}
		
		it("should select an item", async function () {
			var item1 = await createDataObject('item', { title: 'A' });
			var item2 = await createDataObject('item', { title: 'B' });
			runHandler(`zotero://select/library/items/${item1.key}`);
			await waitForItemSelect(item1);
		});
		
		it("should select multiple items", async function () {
			var item1 = await createDataObject('item', { title: 'A' });
			var item2 = await createDataObject('item', { title: 'B' });
			var item3 = await createDataObject('item', { title: 'C' });
			runHandler(`zotero://select/library/items?itemKey=${item1.key},${item2.key}`);
			await waitForItemSelect([item1, item2]);
		});
	});

	describe("zotero://report", function () {
		it("should write the error fallback when report generation fails", async function () {
			var item = await createDataObject('item', { title: 'Report item' });
			var handler = Services.io.getProtocolHandler('zotero').wrappedJSObject;
			var uri = Services.io.newURI(
				`zotero://report/items/${item.libraryID}_${item.key}/html/report.html`,
				null,
				null
			);
			var original = Zotero.Report.HTML.listGenerator;
			Zotero.Report.HTML.listGenerator = function* () {
				throw new Error('report generation failed');
			};

			try {
				var data = await readChannel(handler._extensions['zotero://report'].newChannel(uri, null));
			}
			finally {
				Zotero.Report.HTML.listGenerator = original;
			}

			assert.include(data, 'Error generating report');
		});
	});

	describe("zotero://open-pdf", function () {
		it("should warn instead of throwing for an invalid ZotFile URL", async function () {
			var handler = Services.io.getProtocolHandler('zotero').wrappedJSObject;
			var uri = Services.io.newURI('zotero://open-pdf/not-a-library-key/1', null, null);
			var warnings = [];
			var originalWarn = Zotero.warn;
			var originalParseParams = Zotero.API.parseParams;
			var originalGetResults = Zotero.API.getResultsFromParams;

			Zotero.warn = message => warnings.push(String(message));
			// Isolate the invalid-URL branch from the database lookup that follows it.
			Zotero.API.parseParams = () => {};
			Zotero.API.getResultsFromParams = async () => [];

			try {
				await handler._extensions['zotero://open-pdf'].doAction(uri);
			}
			finally {
				Zotero.warn = originalWarn;
				Zotero.API.parseParams = originalParseParams;
				Zotero.API.getResultsFromParams = originalGetResults;
			}

			assert.include(warnings, `Invalid URL ${uri.spec}`);
		});
	});
});