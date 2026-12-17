"use strict";

describe("Agent bridge", function () {
	before(async function () {
		await resetDB({
			thisArg: this,
			skipBundledFiles: true
		});
	});

	it("should answer ping", async function () {
		let result = await Zotero.Server.Agent.dispatch("ping", {});
		assert.equal(result.version, 2);
		assert.equal(result.app, Zotero.appName);
		assert.include(result.capabilities, "item.create");
	});

	it("should keep the manifest, handlers and capabilities in step", async function () {
		let manifest = await Zotero.Server.Agent.getManifest();
		let verbs = manifest.verbs.map(verb => verb.verb);
		assert.sameMembers(verbs, Object.keys(Zotero.Server.Agent.handlers));

		let ping = await Zotero.Server.Agent.dispatch("ping", {});
		assert.sameMembers(ping.capabilities, verbs);

		let mcpNames = new Set();
		for (let verb of manifest.verbs) {
			assert.isString(verb.description, `${verb.verb} has a description`);
			for (let field of verb.required) {
				assert.property(verb.params, field, `${verb.verb} requires ${field}`);
			}
			if (verb.mcp) {
				assert.isFalse(mcpNames.has(verb.mcp), `${verb.mcp} is unique`);
				mcpNames.add(verb.mcp);
			}
		}
	});

	it("should reject an unknown verb", async function () {
		let e = await getPromiseError(Zotero.Server.Agent.dispatch("no.suchVerb", {}));
		assert.equal(e.status, 404);
	});

	it("should reject a request without the agent header or token", async function () {
		let headers = { authorization: "Bearer nope" };
		let response = await Zotero.Server.Agent.Endpoint.prototype.init({
			headers,
			data: { method: "ping" }
		});
		assert.equal(response[0], 400);
	});

	it("should create, find and note an item", async function () {
		let created = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Agent bridge test", date: "2026" },
			creators: [{ creatorType: "author", firstName: "Ada", lastName: "Lovelace" }],
			tags: ["agent-test"]
		});
		assert.ok(created.key);

		let found = await Zotero.Server.Agent.dispatch("search", {
			query: "Agent bridge test",
			limit: 5
		});
		assert.equal(found.total, 1);
		assert.equal(found.items[0].key, created.key);

		let note = await Zotero.Server.Agent.dispatch("item.addNote", {
			key: created.key,
			text: "A note from the test."
		});
		let item = await Zotero.Server.Agent.dispatch("item.get", { key: created.key });
		assert.include(item.item.attachments, note.key);
		let exported = await Zotero.Server.Agent.dispatch("export.note", { key: note.key });
		assert.equal(exported.markdown, "A note from the test.");
	});

	it("should return created items and failures for a partial translate.save", async function () {
		let OriginalSearch = Zotero.Translate.Search;
		let calls = 0;
		let createdItem;
		Zotero.Translate.Search = class {
			setIdentifier() {}
			async getTranslators() {
				return [{}];
			}
			setTranslator() {}
			async translate({ libraryID }) {
				calls++;
				if (calls > 1) {
					throw new Error("second identifier failed");
				}
				createdItem = new Zotero.Item('book');
				createdItem.libraryID = libraryID;
				createdItem.setField('title', "Partial " + Zotero.Utilities.randomString());
				await createdItem.saveTx();
				return [createdItem];
			}
		};
		try {
			let result = await Zotero.Server.Agent.dispatch("translate.save", {
				identifier: "978-0838985892 9781479347711"
			});
			assert.equal(result.count, 1);
			assert.lengthOf(result.items, 1);
			assert.lengthOf(result.failures, 1);
			assert.include(result.failures[0].error, "second identifier failed");
		}
		finally {
			Zotero.Translate.Search = OriginalSearch;
			if (createdItem) {
				await createdItem.eraseTx();
			}
		}
	});

	it("should return the original item for a repeated requestId", async function () {
		let requestId = "req-" + Zotero.Utilities.randomString();
		let first = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Idempotent create" },
			requestId,
		});
		let second = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Idempotent create" },
			requestId,
		});
		assert.equal(second.key, first.key);
		let count = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM itemData d JOIN itemDataValues v ON v.valueID=d.valueID "
				+ "WHERE v.value=?", ["Idempotent create"]
		);
		assert.equal(count, 1);

		let differentPayload = await getPromiseError(Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Different payload" },
			requestId,
		}));
		assert.equal(differentPayload.status, 409);

		let conflict = await getPromiseError(Zotero.Server.Agent.dispatch("collection.create", {
			name: "Idempotent collection", requestId,
		}));
		assert.equal(conflict.status, 409);

		let item = Zotero.Items.getByLibraryAndKey(1, first.key);
		await item.eraseTx();
	});

	it("should deduplicate two concurrent creates with the same requestId", async function () {
		let requestId = "req-" + Zotero.Utilities.randomString();
		let params = {
			itemType: "book",
			fields: { title: "Concurrent idempotent create" },
			requestId,
		};
		let [first, second] = await Promise.all([
			Zotero.Server.Agent.dispatch("item.create", params),
			Zotero.Server.Agent.dispatch("item.create", params),
		]);
		assert.equal(second.key, first.key);
		let count = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM itemData d JOIN itemDataValues v ON v.valueID=d.valueID "
				+ "WHERE v.value=?", ["Concurrent idempotent create"]
		);
		assert.equal(count, 1);
		let item = Zotero.Items.getByLibraryAndKey(1, first.key);
		await item.eraseTx();
	});

	it("should roll back a request row and item together on failure", async function () {
		let requestId = "req-" + Zotero.Utilities.randomString();
		let title = "Idempotent fault " + Zotero.Utilities.randomString();
		DBFault.installWrite(2);
		let error = await getPromiseError(Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title },
			requestId,
		}));
		DBFault.restore();
		assert.ok(error);
		let request = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM agentRequests WHERE requestID=?", [requestId]
		);
		assert.equal(request, 0);
		let count = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM itemData d JOIN itemDataValues v ON v.valueID=d.valueID "
				+ "WHERE v.value=?", [title]
		);
		assert.equal(count, 0);

		let retried = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title },
			requestId,
		});
		assert.ok(retried.key);
		count = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM itemData d JOIN itemDataValues v ON v.valueID=d.valueID "
				+ "WHERE v.value=?", [title]
		);
		assert.equal(count, 1);
		let item = Zotero.Items.getByLibraryAndKey(1, retried.key);
		await item.eraseTx();
	});

	it("should create two items when requestId is omitted", async function () {
		let title = "Intentional duplicate " + Zotero.Utilities.randomString();
		let first = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book", fields: { title },
		});
		let second = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book", fields: { title },
		});
		assert.notEqual(second.key, first.key);
		let count = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM itemData d JOIN itemDataValues v ON v.valueID=d.valueID "
				+ "WHERE v.value=?", [title]
		);
		assert.equal(count, 2);
		for (let key of [first.key, second.key]) {
			let item = Zotero.Items.getByLibraryAndKey(1, key);
			await item.eraseTx();
		}
	});

	it("should require ifMatch and reject a stale update", async function () {
		let created = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "ETag test" }
		});
		let got = await Zotero.Server.Agent.dispatch("item.get", { key: created.key });
		assert.isString(got.etag);

		let missing = await getPromiseError(Zotero.Server.Agent.dispatch("item.update", {
			key: created.key,
			fields: { date: "2020" }
		}));
		assert.equal(missing.status, 400);

		let stale = await getPromiseError(Zotero.Server.Agent.dispatch("item.update", {
			key: created.key,
			ifMatch: "00000000000000000000000000000000",
			fields: { date: "2020" }
		}));
		assert.equal(stale.status, 409);

		let updated = await Zotero.Server.Agent.dispatch("item.update", {
			key: created.key,
			ifMatch: got.etag,
			fields: { date: "2021" }
		});
		assert.notEqual(updated.etag, got.etag);

		// An exact retry with the old etag is a no-op success, not a conflict.
		let retry = await Zotero.Server.Agent.dispatch("item.update", {
			key: created.key,
			ifMatch: got.etag,
			fields: { date: "2021" }
		});
		assert.isTrue(retry.unchanged);
		assert.equal(retry.etag, updated.etag);
	});

	it("should let only one of two concurrent updates win", async function () {
		let created = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Concurrent ETag test" }
		});
		let got = await Zotero.Server.Agent.dispatch("item.get", { key: created.key });
		let results = await Promise.allSettled([
			Zotero.Server.Agent.dispatch("item.update", {
				key: created.key, ifMatch: got.etag, fields: { date: "2001" }
			}),
			Zotero.Server.Agent.dispatch("item.update", {
				key: created.key, ifMatch: got.etag, fields: { date: "2002" }
			}),
		]);
		let rejected = results.filter(result => result.status === "rejected");
		assert.lengthOf(rejected, 1);
		assert.equal(rejected[0].reason.status, 409);
	});

	it("should run a long translate.save as a job", async function () {
		let OriginalSearch = Zotero.Translate.Search;
		let calls = 0;
		let createdItem;
		Zotero.Translate.Search = class {
			setIdentifier() {}
			async getTranslators() {
				return [{}];
			}
			setTranslator() {}
			async translate({ libraryID }) {
				calls++;
				if (calls > 1) {
					throw new Error("second identifier failed");
				}
				createdItem = new Zotero.Item('book');
				createdItem.libraryID = libraryID;
				createdItem.setField('title', "Job partial " + Zotero.Utilities.randomString());
				await createdItem.saveTx();
				return [createdItem];
			}
		};
		let requestId = "req-" + Zotero.Utilities.randomString();
		try {
			let started = await Zotero.Server.Agent.dispatch("translate.save", {
				identifier: "978-0838985892 9781479347711",
				requestId,
			});
			assert.ok(started.jobID, "a requestId must start a job");
			let repeated = await Zotero.Server.Agent.dispatch("translate.save", {
				identifier: "978-0838985892 9781479347711",
				requestId,
			});
			assert.equal(repeated.jobID, started.jobID);

			let status;
			for (let i = 0; i < 100; i++) {
				status = await Zotero.Server.Agent.dispatch("job.status", {
					requestId,
				});
				if (status.status !== "queued" && status.status !== "running") break;
				await Zotero.Promise.delay(20);
			}
			assert.equal(status.status, "done");
			assert.equal(status.result.count, 1);
			assert.lengthOf(status.result.failures, 1);
		}
		finally {
			Zotero.Translate.Search = OriginalSearch;
			if (createdItem) {
				await createdItem.eraseTx();
			}
		}
	});

	it("should report a failed job through job.status", async function () {
		let parent = await createDataObject('item');
		let requestId = "req-" + Zotero.Utilities.randomString();
		let started = await Zotero.Server.Agent.dispatch("item.attachFile", {
			key: parent.key,
			path: "/no/such/job-file",
			requestId,
		});
		assert.ok(started.jobID);
		let status;
		for (let i = 0; i < 100; i++) {
			status = await Zotero.Server.Agent.dispatch("job.status", { jobID: started.jobID });
			if (status.status !== "queued" && status.status !== "running") break;
			await Zotero.Promise.delay(20);
		}
		assert.equal(status.status, "error");
		assert.include(status.error, "File not found");
		await parent.eraseTx();
	});

	it("should wait for a failed job and cancel a queued one", async function () {
		let parent = await createDataObject('item');
		let requestId = "req-" + Zotero.Utilities.randomString();
		let started = await Zotero.Server.Agent.dispatch("item.attachFile", {
			key: parent.key,
			path: "/no/such/waited-file",
			requestId,
		});
		let waited = await Zotero.Server.Agent.dispatch("job.wait", {
			jobID: started.jobID,
			timeout: 5,
		});
		assert.equal(waited.status, "error");
		assert.include(waited.error, "File not found");

		let cancelError = await getPromiseError(Zotero.Server.Agent.dispatch("job.cancel", {
			jobID: started.jobID,
		}));
		assert.equal(cancelError.status, 409);

		let queuedID = "job-" + Zotero.Utilities.randomString(16);
		let queuedRequest = "req-" + Zotero.Utilities.randomString();
		await Zotero.DB.queryAsync(
			"INSERT INTO agentJobs (jobID, requestID, method, scope, payloadHash, status) "
				+ "VALUES (?, ?, 'item.addNote', 'library:1', 'test', 'queued')",
			[queuedID, queuedRequest]
		);
		let cancelled = await Zotero.Server.Agent.dispatch("job.cancel", {
			requestId: queuedRequest,
		});
		assert.equal(cancelled.status, "cancelled");
		await Zotero.DB.queryAsync("DELETE FROM agentJobs WHERE jobID=?", [queuedID]);
		await parent.eraseTx();
	});

	it("should roll back a write that fails through the endpoint", async function () {
		let title = "Agent fault " + Zotero.Utilities.randomString();
		let token = await Zotero.Server.Agent.getToken();
		DBFault.installWrite(2);
		let response;
		try {
			response = await Zotero.Server.Agent.Endpoint.prototype.init({
				headers: {
					'x-citewell-agent': '1',
					authorization: 'Bearer ' + token,
				},
				data: {
					method: 'item.create',
					params: { itemType: 'book', fields: { title } },
				},
			});
		}
		finally {
			DBFault.restore();
		}
		assert.equal(response[0], 500);
		let body = JSON.parse(response[2]);
		assert.isFalse(body.ok);
		let count = await Zotero.DB.valueQueryAsync(
			"SELECT COUNT(*) FROM itemDataValues WHERE value=?", [title]
		);
		assert.equal(count, 0, "the endpoint must not turn a failed write into a 200");
	});

	it("should attach a file and a URL, and reject an unknown identifier", async function () {
		let created = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Attachment test" }
		});
		let path = OS.Path.join(Zotero.DataDirectory.dir, "agent-test.txt");
		await Zotero.File.putContentsAsync(path, "hello from the agent test");
		let file = await Zotero.Server.Agent.dispatch("item.attachFile", {
			key: created.key,
			path
		});
		assert.ok(file.key);
		assert.equal(file.parentKey, created.key);

		let link = await Zotero.Server.Agent.dispatch("item.attachURL", {
			key: created.key,
			url: "https://example.com/article"
		});
		assert.ok(link.key);
		assert.equal(link.parentKey, created.key);

		let item = await Zotero.Server.Agent.dispatch("item.get", { key: created.key });
		assert.include(item.item.attachments, file.key);
		assert.include(item.item.attachments, link.key);

		let error;
		try {
			await Zotero.Server.Agent.dispatch("translate.save", { identifier: "not an identifier" });
		}
		catch (e) {
			error = e;
		}
		assert.ok(error);
		assert.equal(error.status, 400);
	});

	it("should export a note as Markdown", async function () {
		let created = await Zotero.Server.Agent.dispatch("item.create", {
			itemType: "book",
			fields: { title: "Note export test" }
		});
		let note = await Zotero.Server.Agent.dispatch("item.addNote", {
			key: created.key,
			text: "# Heading\n\nHello **world**"
		});
		let exported = await Zotero.Server.Agent.dispatch("export.note", { key: note.key });
		assert.include(exported.markdown, "# Heading");
		assert.include(exported.markdown, "**world**");
	});

	it("should expose the skill from the Help menu", async function () {
		let win = await loadZoteroPane();
		try {
			assert.ok(win.document.getElementById('menu_agentSkill'));
		}
		finally {
			win.close();
		}
	});

	it("should register and load the preferences pane", async function () {
		await Zotero.PreferencePanes.loadBuiltInPanes();
		let pane = Zotero.PreferencePanes.builtInPanes.find(p => p.id == 'zotero-prefpane-agent');
		assert.ok(pane);
		assert.equal(pane.rawLabel, "Agent access");

		let win = Zotero.Utilities.Internal.openPreferences('zotero-prefpane-agent');
		try {
			let field = null;
			for (let i = 0; i < 50 && !field; i++) {
				await Zotero.Promise.delay(100);
				field = win.document.getElementById('agent-token');
			}
			assert.ok(field, "token field was not rendered");
			assert.equal(field.value, await Zotero.Server.Agent.getToken());

			let skillURL = win.document.getElementById('agent-skill-url');
			assert.ok(skillURL);
			assert.include(skillURL.textContent, 'SKILL.md');
		}
		finally {
			win.close();
		}
	});

	describe("undo", function () {
		beforeEach(function () {
			Zotero.UndoHistory.clear();
		});

		it("should undo and redo item creation and update", async function () {
			let created = await Zotero.Server.Agent.dispatch("item.create", {
				itemType: "book",
				fields: { title: "Undo item " + Zotero.Utilities.randomString() },
			});
			let item = Zotero.Items.getByLibraryAndKey(1, created.key);
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(item.deleted);
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.isFalse(item.deleted);

			let got = await Zotero.Server.Agent.dispatch("item.get", { key: created.key });
			Zotero.UndoHistory.clear();
			await Zotero.Server.Agent.dispatch("item.update", {
				key: created.key,
				ifMatch: got.etag,
				fields: { date: "2024" },
			});
			assert.equal(item.getField("date"), "2024");
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.notEqual(item.getField("date"), "2024");
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.equal(item.getField("date"), "2024");
		});

		it("should undo collection creation and adding items as one step each", async function () {
			let collectionResult = await Zotero.Server.Agent.dispatch("collection.create", {
				name: "Undo collection " + Zotero.Utilities.randomString(),
			});
			let collection = Zotero.Collections.getByLibraryAndKey(1, collectionResult.key);
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(collection.deleted);
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.isFalse(collection.deleted);

			let items = [];
			for (let i = 0; i < 2; i++) {
				let created = await Zotero.Server.Agent.dispatch("item.create", {
					itemType: "book",
					fields: { title: "Undo collection item " + Zotero.Utilities.randomString() },
				});
				items.push(Zotero.Items.getByLibraryAndKey(1, created.key));
			}
			Zotero.UndoHistory.clear();
			await Zotero.Server.Agent.dispatch("collection.addItems", {
				collectionKey: collection.key,
				itemKeys: items.map(item => item.key),
			});
			assert.isTrue(items.every(item => item.inCollection(collection.id)));
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(items.every(item => !item.inCollection(collection.id)));
			assert.isFalse(Zotero.UndoHistory.canUndo());
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.isTrue(items.every(item => item.inCollection(collection.id)));
		});

		it("should undo a Markdown note created by a job", async function () {
			let parent = await Zotero.Server.Agent.dispatch("item.create", {
				itemType: "book",
				fields: { title: "Undo note parent " + Zotero.Utilities.randomString() },
			});
			Zotero.UndoHistory.clear();
			let requestId = "req-" + Zotero.Utilities.randomString();
			let started = await Zotero.Server.Agent.dispatch("item.addNote", {
				key: parent.key,
				text: "Undo job note",
				requestId,
			});
			let status;
			for (let i = 0; i < 100; i++) {
				status = await Zotero.Server.Agent.dispatch("job.status", { requestId });
				if (status.status != "queued" && status.status != "running") break;
				await Zotero.Promise.delay(20);
			}
			assert.equal(status.status, "done");
			let note = Zotero.Items.getByLibraryAndKey(1, status.result.key);
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(note.deleted);
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.isFalse(note.deleted);
		});

		it("should undo file and URL attachments at the row level", async function () {
			let parent = await Zotero.Server.Agent.dispatch("item.create", {
				itemType: "book",
				fields: { title: "Undo attachment parent " + Zotero.Utilities.randomString() },
			});
			Zotero.UndoHistory.clear();
			let file = await Zotero.Server.Agent.dispatch("item.attachFile", {
				key: parent.key,
				path: OS.Path.join(getTestDataDirectory().path, "test.pdf"),
			});
			let attachment = Zotero.Items.getByLibraryAndKey(1, file.key);
			let attachmentPath = await attachment.getFilePathAsync();
			assert.isString(attachmentPath);
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(attachment.deleted);
			assert.isTrue(await Zotero.File.exists(attachmentPath));
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.isFalse(attachment.deleted);

			Zotero.UndoHistory.clear();
			let link = await Zotero.Server.Agent.dispatch("item.attachURL", {
				key: parent.key,
				url: "https://example.com/undo-test",
			});
			let linkItem = Zotero.Items.getByLibraryAndKey(1, link.key);
			assert.equal(
				Zotero.UndoHistory.getUndoAction().action,
				"undo-action-agent-changes"
			);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(linkItem.deleted);
			assert.isTrue(await Zotero.UndoHistory.redo());
			assert.isFalse(linkItem.deleted);
		});

		it("should keep returning the cached result for a requestId after undo", async function () {
			let requestId = "req-" + Zotero.Utilities.randomString();
			let params = {
				itemType: "book",
				fields: { title: "Undo replay " + Zotero.Utilities.randomString() },
				requestId,
			};
			let created = await Zotero.Server.Agent.dispatch("item.create", params);
			let item = Zotero.Items.getByLibraryAndKey(1, created.key);
			let before = await Zotero.Server.Agent.dispatch("item.create", params);
			assert.equal(before.key, created.key);
			assert.isFalse(item.deleted);
			assert.isTrue(await Zotero.UndoHistory.undo());
			assert.isTrue(item.deleted);
			let after = await Zotero.Server.Agent.dispatch("item.create", params);
			assert.equal(after.key, created.key);
			assert.isTrue(item.deleted);
		});

		it("should show the app-owned label in the Edit menu", async function () {
			let win = await loadZoteroPane();
			try {
				Zotero.UndoHistory.clear();
				await Zotero.Server.Agent.dispatch("item.create", {
					itemType: "book",
					fields: { title: "Undo menu " + Zotero.Utilities.randomString() },
				});
				win.document.commandDispatcher.focusedElement?.blur();
				win.eval("ZoteroStandalone._updateUndoRedoLabels()");
				assert.equal(
					Zotero.CiteWell.getString("undo-action-agent-changes"),
					"Agent changes"
				);
				let menuItem = win.document.getElementById("menu_undo");
				assert.equal(menuItem.getAttribute("label"), "Undo Agent changes");
			}
			finally {
				win.close();
			}
		});
	});
});
