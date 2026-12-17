describe("Zotero.MIME", function () {
	describe("#sniffForMIMEType()", function () {
		async function test(filename, expectedType) {
			var path = OS.Path.join(getTestDataDirectory().path, filename);
			var sample = await Zotero.File.getSample(path);
			var type = Zotero.MIME.sniffForMIMEType(sample);
			assert.equal(type, expectedType);
		}
		
		it("should detect PNG", async function () {
			await test('test.png', 'image/png');
		});
		
		it("should detect JPEG", async function () {
			await test('test.jpg', 'image/jpeg');
		});
		
		it("should detect SQLite database", async function () {
			await test('test.sqlite', 'application/x-sqlite3');
		});

		it("should detect EPUB ebook", async function () {
			await test('stub.epub', 'application/epub+zip');
		});
	});
});

describe("Zotero.MIMETypeHandler", function () {
	describe("application/x-xpinstall", function () {
		var { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
		var httpd, baseURL;
		var addonID = 'page-install-test@zotero.org';
		
		before(async function () {
			var port;
			({ httpd, port } = await startHTTPServer());
			baseURL = `http://localhost:${port}/`;
			var xpiPath = await createTestPluginXPI({ id: addonID });
			httpd.registerContentType('xpi', 'application/x-xpinstall');
			httpd.registerFile('/test.xpi', Zotero.File.pathToFile(xpiPath));
		});
		
		after(async function () {
			await new Promise(resolve => httpd.stop(resolve));
		});
		
		it("shouldn't install a plugin from a document load", async function () {
			var newInstall = sinon.spy();
			var listener = { onNewInstall: newInstall };
			AddonManager.addInstallListener(listener);
			var logError = sinon.spy(Zotero, 'logError');
			var win;
			try {
				win = Zotero.openInViewer(baseURL + 'test.xpi');
				await waitForCallback(
					() => logError.args.some(([msg]) => String(msg).startsWith('Blocked plugin install')),
					100,
					10
				);
			}
			finally {
				logError.restore();
				AddonManager.removeInstallListener(listener);
				win?.close();
			}
			assert.isFalse(newInstall.called);
			assert.isNull(await AddonManager.getAddonByID(addonID));
		});
	});
});
