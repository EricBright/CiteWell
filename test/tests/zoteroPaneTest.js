"use strict";

describe("ZoteroPane", function () {
	var win, doc, zp, userLibraryID;
	
	// Load Zotero pane and select library
	before(function* () {
		win = yield loadZoteroPane();
		doc = win.document;
		zp = win.ZoteroPane;
		userLibraryID = Zotero.Libraries.userLibraryID;
	});
	
	after(function () {
		win.close();
	});
	
	describe("#_setHighlightedRowsCallback()", function () {
		it("should highlight containing collection of selected item on Ctrl/Option", async function () {
			var collection = await createDataObject('collection');
			var item = await createDataObject('item', { collections: [collection.id] });
			
			await selectLibrary(win);
			await zp.itemsView.selectItem(item.id);
			
			var itemTree = doc.getElementById("item-tree-main-default");
			itemTree.focus();
			assert.equal(doc.activeElement.id, "item-tree-main-default");
			
			var key = Zotero.isMac ? "Alt" : "Control";
			itemTree.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
			
			// The handler sets a 225ms timer before applying highlights
			await waitForCallback(() => doc.querySelectorAll('.highlighted').length > 0, 50, 5);
			
			var rows = doc.querySelectorAll('.highlighted');
			assert.lengthOf(rows, 1);
			
			await zp.collectionsView.setHighlightedRows();
		});
		
		it("should highlight parent collection of collection in trash", async function () {
			var collection1 = await createDataObject('collection');
			var collection2 = await createDataObject('collection', { parentID: collection1.id, deleted: true });
			
			await selectTrash(win);
			
			var row = zp.itemsView.getRowIndexByID(collection2.treeViewID);
			zp.itemsView.selection.select(row);
			
			var spy = sinon.spy(zp.collectionsView, 'setHighlightedRows');
			await zp._setHighlightedRowsCallback();
			
			assert.sameMembers(spy.getCall(0).args[0], [collection1.treeViewID]);
			var rows = win.document.querySelectorAll('.highlighted');
			assert.lengthOf(rows, 1);
			
			await zp.collectionsView.setHighlightedRows();
			
			spy.restore();
			// Switch back to library to avoid breaking other tests
			await selectLibrary(win);
		});
	});
	
	it("uses the KDE-first main-window shortcut map", function () {
		assert.isNull(doc.getElementById("key_openSettings"));
		assert.isNull(doc.getElementById("key_findAgain"));
		assert.isNull(doc.getElementById("key_findPrevious"));
		assert.equal(doc.getElementById("key_findAgain2").getAttribute("keycode"), "VK_F3");
	});

	it("opens Settings from Ctrl+Shift+Comma", function () {
		let spy = sinon.stub(win.Zotero.Utilities.Internal, "openPreferences");
		try {
			let event = new win.KeyboardEvent("keydown", {
				key: "<",
				code: "Comma",
				ctrlKey: true,
				shiftKey: true,
				bubbles: true,
				cancelable: true
			});
			doc.dispatchEvent(event);
			assert.isTrue(spy.calledOnce, "Settings was not opened by Ctrl+Shift+Comma");
			assert.isTrue(event.defaultPrevented, "the shortcut was not consumed");
		}
		finally {
			spy.restore();
		}
	});

	describe("#newItem", function () {
		it("should create an item and focus the title field", async function () {
			await zp.newItem(Zotero.ItemTypes.getID('book'), {}, null, true);
			assert.equal(doc.activeElement.closest("editable-text").id, "itembox-field-value-title");
			doc.activeElement.blur();
			await Zotero.Promise.delay(1);
		})
		
		it("should save an entered value when New Item is used", async function () {
			var value = "Test";
			var item = await zp.newItem(Zotero.ItemTypes.getID('book'), {}, null, true);
			let header = doc.getElementById('zotero-item-pane-header');
			let title = header.querySelector("editable-text");
			title.value = value;
			await header.save();
			item = await Zotero.Items.getAsync(item.id);
			assert.equal(item.getField('title'), value);
		})
	});
	
	describe("#newNote()", function () {
		it("should create a child Markdown note file and select it", async function () {
			var item = await createDataObject('item');
			var noteID = await zp.newNote(false, item.key, "Test");
			var note = Zotero.Items.get(noteID);
			assert.ok(note.isAttachment());
			assert.equal(note.attachmentContentType, "text/markdown");
			assert.equal(note.parentID, item.id);
			var selected = zp.itemsView.getSelectedItems(true);
			assert.lengthOf(selected, 1);
			assert.equal(selected, noteID);
		})
		
		it("should create a standalone Markdown note file within a collection and select it", async function () {
			var collection = await createDataObject('collection');
			await select(win, collection);
			var noteID = await zp.newNote(false, false, "Test");
			var note = Zotero.Items.get(noteID);
			assert.ok(note.isAttachment());
			assert.equal(note.attachmentContentType, "text/markdown");
			assert.equal(zp.collectionsView.getSelectedCollections()[0], collection);
			var selected = zp.itemsView.getSelectedItems(true);
			assert.lengthOf(selected, 1);
			assert.equal(selected, noteID);
		})
	})
	
	describe("#newCollection()", function () {
		it("should focus the name field and restore focus when cancelled", async function () {
			let search = doc.getElementById("zotero-tb-search-textbox");
			search.focus();

			let focusedID;
			let dialogPromise = waitForDialog(
				win => {
					focusedID = win.document.activeElement.id;
					if (focusedID != "name") {
						throw new Error("the collection name field did not receive focus");
					}
				},
				"cancel",
				'chrome://zotero/content/newCollectionDialog.xhtml'
			);
			let result = await zp.newCollection();
			await dialogPromise;

			assert.equal(focusedID, "name");
			assert.isNotOk(result);
			assert.equal(doc.activeElement.id, "zotero-tb-search-textbox",
				"focus did not return to the search field");
		});

		it("should create a collection", async function () {
			var promise = waitForDialog(
				null,
				'accept',
				'chrome://zotero/content/newCollectionDialog.xhtml'
			);
			var id = await zp.newCollection();
			await promise;
			var collection = Zotero.Collections.get(id);
			assert.isTrue(collection.name.startsWith(Zotero.getString('pane.collections.untitled')));
		});
	});
	
	describe("Advanced Search", function () {
		it("should create a saved search", async function () {
			await selectLibrary(win);
			await zp.toggleAdvancedSearchState('open');
			var deck = doc.getElementById('zotero-advanced-search-pane-deck');
			
			var searchIDs = (await Zotero.Searches.getAll(userLibraryID)).map(s => s.id);
			// Saving prompts for a name; accept the default
			var promptService = Services.prompt;
			Services.prompt = { prompt: () => true };
			try {
				await deck.pane.save();
			}
			finally {
				Services.prompt = promptService;
			}

			var newSearches = (await Zotero.Searches.getAll(userLibraryID))
				.filter(s => !searchIDs.includes(s.id));
			assert.lengthOf(newSearches, 1);
			assert.isTrue(newSearches[0].name.startsWith(Zotero.getString('pane.collections.untitled')));
			assert.equal(deck.state, 'closed');
			
			await newSearches[0].eraseTx();
		});
	});
	
	describe("#itemSelected()", function () {
		it.skip("should update the item count", function* () {
			var collection = new Zotero.Collection;
			collection.name = "Count Test";
			var id = yield collection.saveTx();
			yield waitForItemsLoad(win);
			
			// Unselected, with no items in view
			assert.equal(
				doc.getElementById('zotero-item-pane-message-box').textContent,
				yield doc.l10n.formatValue('item-pane-message-unselected', { count: 0 })
			);
			
			// Unselected, with one item in view
			var item = new Zotero.Item('newspaperArticle');
			item.setCollections([id]);
			var itemID1 = yield item.saveTx({
				skipSelect: true
			});
			assert.equal(
				doc.getElementById('zotero-item-pane-message-box').textContent,
				yield doc.l10n.formatValue('item-pane-message-unselected', { count: 1 })
			);
			
			// Unselected, with multiple items in view
			var item = new Zotero.Item('audioRecording');
			item.setCollections([id]);
			var itemID2 = yield item.saveTx({
				skipSelect: true
			});
			assert.equal(
				doc.getElementById('zotero-item-pane-message-box').textContent,
				yield doc.l10n.formatValue('item-pane-message-unselected', { count: 2 })
			);
			
			// Multiple items selected
			var promise = zp.itemsView._getItemSelectedPromise();
			zp.itemsView.rememberSelection([itemID1, itemID2]);
			yield promise;
			assert.equal(
				doc.getElementById('zotero-item-pane-message-box').textContent,
				Zotero.getString('pane.item.selected.multiple', 2)
			);
		})

		it("should update the item count when filtering with nothing selected", async function () {
			var collection = await createDataObject('collection');
			await createDataObject('item', { collections: [collection.id], title: 'Perez study' });
			await createDataObject('item', { collections: [collection.id], title: 'Unrelated paper' });

			await zp.collectionsView.selectByID("C" + collection.id);
			await waitForItemsLoad(win);

			var messageBox = doc.getElementById('zotero-item-pane-message-box');
			var twoInView = await doc.l10n.formatValue('item-pane-message-unselected', { count: 2 });
			var oneInView = await doc.l10n.formatValue('item-pane-message-unselected', { count: 1 });

			// Nothing selected, both items shown
			await waitForCallback(() => messageBox.textContent == twoInView, 100, 5);

			// Quick search filters to one item; the count should update even though the
			// selection (nothing) hasn't changed
			await zp.itemsView.setFilter('search', 'perez');
			await waitForCallback(() => messageBox.textContent == oneInView, 100, 5);

			await zp.itemsView.setFilter('search', '');
			await collection.eraseTx();
		})
	})

	describe("#duplicateSelectedItem()", function () {
		it("should add reverse relations", async function () {
			await selectLibrary(win);
			var item1 = await createDataObject('item');
			var item2 = await createDataObject('item');
			item1.addRelatedItem(item2);
			await item1.saveTx();
			item2.addRelatedItem(item1);
			await item2.saveTx();
			var item3 = await zp.duplicateSelectedItem();
			assert.sameMembers(item3.relatedItems, [item1.key]);
			assert.sameMembers(item2.relatedItems, [item1.key]);
			assert.sameMembers(item1.relatedItems, [item2.key, item3.key]);
		});
	});
	
	
	describe("#duplicateAndConvertSelectedItem()", function () {
		describe("book to book section", function () {
			it("should not add relations to other book sections for the same book", async function () {
				await selectLibrary(win);
				var bookItem = await createDataObject('item', { itemType: 'book', title: "Book Title" });
				
				// Relate book to another book section with a different title
				var otherBookSection = createUnsavedDataObject('item', { itemType: 'bookSection', setTitle: true })
				otherBookSection.setField('bookTitle', "Another Book Title");
				await otherBookSection.saveTx();
				bookItem.addRelatedItem(otherBookSection);
				await bookItem.saveTx();
				otherBookSection.addRelatedItem(bookItem);
				await otherBookSection.saveTx();
				
				await zp.selectItem(bookItem.id);
				var bookSectionItem1 = await zp.duplicateAndConvertSelectedItem();
				await zp.selectItem(bookItem.id);
				var bookSectionItem2 = await zp.duplicateAndConvertSelectedItem();
				
				// Book sections should only be related to parent
				assert.sameMembers(bookSectionItem1.relatedItems, [bookItem.key, otherBookSection.key]);
				assert.sameMembers(bookSectionItem2.relatedItems, [bookItem.key, otherBookSection.key]);
			});
		});
		
		it("should not copy abstracts", async function () {
			await selectLibrary(win);
			var bookItem = await createDataObject('item', { itemType: 'book', title: "Book Title" });
			bookItem.setField('abstractNote', 'An abstract');
			bookItem.saveTx();

			var bookSectionItem = await zp.duplicateAndConvertSelectedItem();
			assert.isEmpty(bookSectionItem.getField('abstractNote'));
		});
		
		it("should not copy DOIs", async function () {
			await selectLibrary(win);
			var bookItem = await createDataObject('item', { itemType: 'book', title: "Book Title" });
			bookItem.setField('DOI', '10.1515/9783111453750');
			bookItem.saveTx();

			var bookSectionItem = await zp.duplicateAndConvertSelectedItem();
			assert.isEmpty(bookSectionItem.getField('DOI'));
			
			bookSectionItem.setField('DOI', '10.1515/9783111453750-003');
			await bookSectionItem.saveTx();
			bookItem = await zp.duplicateAndConvertSelectedItem();
			assert.isEmpty(bookItem.getField('DOI'));
		});
	});
	
	
	describe("#deleteSelectedItems()", function () {
		afterEach(async function () {
			await selectLibrary(win);
		});

		it("should be called on Delete key", async function () {
			var item = await createDataObject('item');
			var iv = zp.itemsView;
			iv.selectItem(item.id);

			var tree = doc.getElementById(iv.id);
			tree.focus();

			var stub = sinon.stub(zp, 'deleteSelectedItems');

			// Unmodified Delete -- force should be false
			tree.dispatchEvent(new KeyboardEvent(
				"keypress",
				{
					key: 'Delete',
					code: 'Delete',
					keyCode: 46,
					bubbles: true,
					cancelable: true,
				}
			));
			assert.isTrue(stub.calledOnce);
			assert.isFalse(stub.firstCall.args[0]);
			stub.resetHistory();

			// Modified Delete -- force should be true
			tree.dispatchEvent(new KeyboardEvent(
				"keypress",
				{
					key: 'Delete',
					code: 'Delete',
					keyCode: 46,
					bubbles: true,
					cancelable: true,
					metaKey: Zotero.isMac,
					shiftKey: !Zotero.isMac,
				}
			));
			assert.isTrue(stub.calledOnce);
			assert.isTrue(stub.firstCall.args[0]);

			stub.restore();
		});

		it("should remove an item from My Publications", async function () {
			var item = createUnsavedDataObject('item');
			item.inPublications = true;
			await item.saveTx();

			await zp.collectionsView.selectByID("P" + userLibraryID);
			await waitForItemsLoad(win);
			var iv = zp.itemsView;

			var selected = iv.selectItem(item.id);
			assert.ok(selected);

			var promise = waitForDialog();
			await zp.deleteSelectedItems();
			await promise;

			assert.isFalse(item.inPublications);
			assert.isFalse(item.deleted);
		});
		
		it("should move My Publications item to trash with prompt for modified Delete", async function () {
			var item = createUnsavedDataObject('item');
			item.inPublications = true;
			await item.saveTx();

			await zp.collectionsView.selectByID("P" + userLibraryID);
			await waitForItemsLoad(win);
			var iv = zp.itemsView;

			var selected = iv.selectItem(item.id);
			assert.ok(selected);

			var promise = waitForDialog();
			await zp.deleteSelectedItems(true);
			await promise;

			assert.isTrue(item.inPublications);
			assert.isTrue(item.deleted);
		});
		
		it("should move saved search item to trash with prompt for unmodified Delete", async function () {
			var search = await createDataObject('search');
			var title = [...Object.values(search.conditions)]
				.filter(x => x.condition == 'title' && x.operator == 'contains')[0].value;
			var item = await createDataObject('item', { title });

			await select(win, search);
			var iv = zp.itemsView;

			var selected = iv.selectItem(item.id);
			assert.ok(selected);

			var promise = waitForDialog();
			await zp.deleteSelectedItems();
			await promise;

			assert.isTrue(item.deleted);
		});
		
		it("should move saved search item to trash without prompt for modified Delete", async function () {
			var search = await createDataObject('search');
			var title = [...Object.values(search.conditions)]
				.filter(x => x.condition == 'title' && x.operator == 'contains')[0].value;
			var item = await createDataObject('item', { title });

			await select(win, search);
			var iv = zp.itemsView;

			var selected = iv.selectItem(item.id);
			assert.ok(selected);

			await zp.deleteSelectedItems(true);

			assert.isTrue(item.deleted);
		});

		it("should prompt to remove an item from subcollections when recursiveCollections enabled", async function () {
			Zotero.Prefs.set('recursiveCollections', true);

			let collection1 = await createDataObject('collection');
			let collection2 = await createDataObject('collection', { parentID: collection1.id });
			let item = await createDataObject('item', { collections: [collection2.id] });

			await select(win, collection1);
			let iv = zp.itemsView;
			assert.ok(await iv.selectItem(item.id));

			await Zotero.Promise.delay(100);

			let promise = waitForDialog();
			let modifyPromise = waitForItemEvent('modify');

			await zp.deleteSelectedItems(false);

			let dialog = await promise;
			await modifyPromise;

			assert.include(dialog.document.documentElement.textContent, Zotero.getString('pane.items.removeRecursive'));
			assert.isFalse(item.inCollection(collection2.id));

			Zotero.Prefs.clear('recursiveCollections');
		});
	});
	
	describe("#deleteSelectedCollection()", function () {
		it("should move collection to trash but not descendant items by default", async function () {
			var collection = await createDataObject('collection');
			await select(win, collection);
			var item = await createDataObject('item', { collections: [collection.id] });
			var promise = waitForDialog();
			await zp.deleteSelectedCollection();
			assert.isTrue(collection.deleted);
			assert.isTrue(Zotero.Items.exists(item.id));
			assert.isFalse(item.deleted);
		});
		
		it("should move to trash collection and descendant items when deleteItems=true", async function () {
			var collection = await createDataObject('collection');
			await select(win, collection);
			var item = await createDataObject('item', { collections: [collection.id] });
			var promise = waitForDialog();
			await zp.deleteSelectedCollection(true);
			assert.isTrue(collection.deleted);
			assert.isTrue(Zotero.Items.exists(item.id));
			assert.isTrue(item.deleted);
		});
	});


	describe("#emptyTrash()", function () {
		it("should clear the undo/redo history", async function () {
			// Record an undo entry
			Zotero.UndoHistory.clear();
			var collection = await createDataObject('collection', { name: 'Original' });
			collection.name = 'Renamed';
			await collection.saveTx({ undoAction: 'undo-action-rename-collection' });
			assert.isTrue(Zotero.UndoHistory.canUndo());

			// Put something in the trash to empty
			await createDataObject('item', { deleted: true });

			await selectTrash(win);
			var promise = waitForDialog();
			await zp.emptyTrash();
			await promise;

			assert.isFalse(Zotero.UndoHistory.canUndo());
			assert.isFalse(Zotero.UndoHistory.canRedo());
		});
	});


	describe("#setVirtual()", function () {
		var cv;
		
		before(function* () {
			cv = zp.collectionsView;
		});
		beforeEach(function () {
			Zotero.Prefs.clear('duplicateLibraries');
			Zotero.Prefs.clear('unfiledLibraries');
			return selectLibrary(win);
		})
		
		it("should show a hidden virtual collection in My Library", async function () {
			// Create unfiled, duplicate items
			var title = Zotero.Utilities.randomString();
			var item1 = await createDataObject('item', { title });
			var item2 = await createDataObject('item', { title });
			
			// Start hidden (tested in collectionTreeViewTest)
			Zotero.Prefs.set('duplicateLibraries', `{"${userLibraryID}": false}`);
			Zotero.Prefs.set('unfiledLibraries', `{"${userLibraryID}": false}`);
			await cv.refresh();
			
			// Show Duplicate Items
			var id = "D" + userLibraryID;
			assert.isFalse(cv.getRowIndexByID(id));
			await zp.setVirtual(userLibraryID, 'duplicates', true, true);
			// Duplicate Items should be selected
			assert.equal(zp.getCollectionTreeRows()[0].id, id);
			// Should be missing from pref
			assert.isUndefined(JSON.parse(Zotero.Prefs.get('duplicateLibraries'))[userLibraryID])
			
			// Clicking should select both items
			var row = cv.getRowIndexByID(id);
			assert.ok(row);
			assert.equal(cv.selection.pivot, row);
			await waitForItemsLoad(win);
			var iv = zp.itemsView;
			row = iv.getRowIndexByID(item1.id);
			assert.isNumber(row);
			var promise = iv.waitForSelect();
			clickOnItemsRow(win, iv, row);
			assert.equal(iv.selection.count, 2);
			await promise;
			
			// Show Unfiled Items
			id = "U" + userLibraryID;
			assert.isFalse(cv.getRowIndexByID(id));
			await zp.setVirtual(userLibraryID, 'unfiled', true, true);
			// Unfiled Items should be selected
			assert.equal(zp.getCollectionTreeRows()[0].id, id);
			// Should be missing from pref
			assert.isUndefined(JSON.parse(Zotero.Prefs.get('unfiledLibraries'))[userLibraryID])
		});
		
		it("should expand library if collapsed when showing virtual collection", async function () {
			// Start hidden (tested in collectionTreeViewTest)
			Zotero.Prefs.set('duplicateLibraries', `{"${userLibraryID}": false}`);
			await cv.refresh();
			
			var libraryRow = cv.getRowIndexByID(Zotero.Libraries.userLibrary.treeViewID);
			if (cv.isContainerOpen(libraryRow)) {
				await cv.toggleOpenState(libraryRow);
				cv._saveOpenStates();
			}
			
			// Show Duplicate Items
			var id = "D" + userLibraryID;
			await zp.setVirtual(userLibraryID, 'duplicates', true, true);
			
			// Library should have been expanded and Duplicate Items selected
			assert.ok(cv.getRowIndexByID(id));
			assert.equal(zp.getCollectionTreeRows()[0].id, id);
		});
		
		it("should hide a virtual collection in My Library", async function () {
			await cv.refresh();
			
			// Hide Duplicate Items
			var id = "D" + userLibraryID;
			assert.ok(await cv.selectByID(id));
			await zp.setVirtual(userLibraryID, 'duplicates', false);
			assert.isFalse(cv.getRowIndexByID(id));
			assert.isFalse(JSON.parse(Zotero.Prefs.get('duplicateLibraries'))[userLibraryID])
			
			// Hide Unfiled Items
			id = "U" + userLibraryID;
			assert.ok(await cv.selectByID(id));
			await zp.setVirtual(userLibraryID, 'unfiled', false);
			assert.isFalse(cv.getRowIndexByID(id));
			assert.isFalse(JSON.parse(Zotero.Prefs.get('unfiledLibraries'))[userLibraryID])
		});
		
		it("should hide a virtual collection in a group", async function () {
			await cv.refresh();
			
			var group = await createGroup();
			var groupRow = cv.getRowIndexByID(group.treeViewID);
			var rowCount = cv._rows.length;
			
			// Make sure group is open
			if (!cv.isContainerOpen(groupRow)) {
				await cv.toggleOpenState(groupRow);
			}
			
			// Make sure Duplicate Items is showing
			var id = "D" + group.libraryID;
			assert.ok(cv.getRowIndexByID(id));
			
			// Hide Duplicate Items
			assert.ok(await cv.selectByID(id));
			await zp.setVirtual(group.libraryID, 'duplicates', false);
			// Row should have been removed
			assert.isFalse(cv.getRowIndexByID(id));
			// Pref should have been updated
			Zotero.debug(Zotero.Prefs.get('duplicateLibraries'));
			assert.isFalse(JSON.parse(Zotero.Prefs.get('duplicateLibraries'))[group.libraryID]);
			// Group row shouldn't have changed
			assert.equal(cv.getRowIndexByID(group.treeViewID), groupRow);
			// Group should remain open
			assert.isTrue(cv.isContainerOpen(groupRow));
			// Row count should be 1 less
			assert.equal(cv._rows.length, --rowCount);
			
			// Hide Unfiled Items
			id = "U" + group.libraryID;
			assert.ok(await cv.selectByID(id));
			// Hide Unfiled Items
			await zp.setVirtual(group.libraryID, 'unfiled', false);
			// Row should have been removed
			assert.isFalse(cv.getRowIndexByID(id));
			// Pref should have been updated
			assert.isFalse(JSON.parse(Zotero.Prefs.get('unfiledLibraries'))[group.libraryID]);
			// Group row shouldn't have changed
			assert.equal(cv.getRowIndexByID(group.treeViewID), groupRow);
			// Group should remain open
			assert.isTrue(cv.isContainerOpen(groupRow));
			// Row count should be 1 less
			assert.equal(cv._rows.length, --rowCount);
		});
	});
	
	describe("#editSelectedCollection()", function () {
		async function editSearchAddCondition(search) {
			await select(win, search);
			await zp.editSelectedCollection();
			
			var deck = doc.getElementById('zotero-advanced-search-pane-deck');
			assert.equal(deck.state, 'open');
			assert.equal(deck.selectedSearchType, 'saved');
			
			var pane = deck.pane;
			var searchBox = pane.querySelector('zoterosearch');
			var c = searchBox.search.getCondition(
				searchBox.search.addCondition("title", "contains", "foo")
			);
			searchBox.rootGroup.addCondition(c);
			await pane.save();
		}
		
		it("should edit a saved search", async function () {
			var search = await createDataObject('search');
			await editSearchAddCondition(search);
			var conditions = search.getConditions();
			assert.lengthOf(Object.keys(conditions), 3);
		});
		
		it("should edit a saved search in a group", async function () {
			var group = await getGroup();
			var search = await createDataObject('search', { libraryID: group.libraryID });
			await editSearchAddCondition(search);
			var conditions = search.getConditions();
			assert.lengthOf(Object.keys(conditions), 3);
		});
	});
	
	describe("#buildCollectionContextMenu()", function () {
		async function selectCollectionRows(ids) {
			let cv = zp.collectionsView;
			await cv.selectByID(ids[0]);
			await waitForItemsLoad(win);
			for (let id of ids.slice(1)) {
				cv.selection.toggleSelect(cv.getRowIndexByID(id));
			}
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();
		}

		afterEach(async function () {
			await selectLibrary(win);
		});

		it("should hide New Subcollection and Rename for a multiple-collection selection", async function () {
			let c1 = await createDataObject('collection');
			let c2 = await createDataObject('collection');

			// A single collection shows both single-target actions
			await selectCollectionRows(["C" + c1.id]);
			await zp.buildCollectionContextMenu();
			assert.isFalse(win.document.getElementById('newSubcollection').hidden);
			assert.isFalse(win.document.getElementById('editSelectedCollection').hidden);

			// Two collections hides them
			await selectCollectionRows(["C" + c1.id, "C" + c2.id]);
			await zp.buildCollectionContextMenu();
			assert.isTrue(win.document.getElementById('newSubcollection').hidden);
			assert.isTrue(win.document.getElementById('editSelectedCollection').hidden);
		});

		it("should disable the report for a cross-library collection selection", async function () {
			let group = await createGroup();
			let c1 = await createDataObject('collection');
			let c2 = await createDataObject('collection', { libraryID: group.libraryID });
			await createDataObject('item', { collections: [c1.id] });
			await createDataObject('item', { libraryID: group.libraryID, collections: [c2.id] });

			await zp.collectionsView.expandLibrary(group.libraryID);
			await selectCollectionRows(["C" + c1.id, "C" + c2.id]);
			await zp.buildCollectionContextMenu();
			assert.isTrue(win.document.getElementById('loadReport').disabled);

			await group.eraseTx();
		});

		it("should restore the Delete Collection label after the menu is built for a hideable row", async function () {
			let collection = await createDataObject('collection');

			await selectCollectionRows(["C" + collection.id]);
			await zp.buildCollectionContextMenu();
			let menuitem = win.document.getElementById('deleteCollection');
			await win.document.l10n.translateElements([menuitem]);
			let label = menuitem.label;

			await selectCollectionRows(["U" + Zotero.Libraries.userLibraryID]);
			await zp.buildCollectionContextMenu();
			assert.equal(menuitem.label, Zotero.getString('general.hide'));

			await selectCollectionRows(["C" + collection.id]);
			await zp.buildCollectionContextMenu();
			await win.document.l10n.translateElements([menuitem]);
			assert.equal(menuitem.label, label);
		});
	});

	describe("#buildAddItemToCollectionMenu()", function () {
		var popup;
		
		before(function () {
			popup = doc.getElementById('zotero-add-to-collection-popup');
		});
		
		beforeEach(async function () {
			// Leave the tree on the library root, so that a collection created later in a test
			// can't be recorded by the reselection that follows adding a row
			await selectLibrary(win);
		});
		
		after(async function () {
			// Don't leave a multiple selection behind for later tests
			await selectLibrary(win);
		});
		
		it("should record the selected collection as recently used", async function () {
			var collection = await createDataObject('collection');
			await zp.collectionsView.selectByID("C" + collection.id);
			await waitForItemsLoad(win);
			
			assert.equal(Zotero.Collections.getRecent()[0], collection);
		});
		
		it("should record the collection added to a multiple selection", async function () {
			var c1 = await createDataObject('collection', { name: 'AAA recent' });
			var c2 = await createDataObject('collection', { name: 'ZZZ recent' });
			var cv = zp.collectionsView;
			await cv.selectByID("C" + c1.id);
			await waitForItemsLoad(win);
			cv.selection.toggleSelect(cv.getRowIndexByID("C" + c2.id));
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();
			
			assert.equal(Zotero.Collections.getRecent()[0], c2);
		});
		
		it("should offer recently used collections above the full list", async function () {
			var parent = await createDataObject('collection', { name: 'Parent' });
			var child = await createDataObject('collection', { name: 'Child', parentID: parent.id });
			var item = await createDataObject('item', { collections: [parent.id] });
			
			Zotero.Collections.addToRecent(parent);
			Zotero.Collections.addToRecent(child);
			
			zp.buildAddItemToCollectionMenu({ target: popup, currentTarget: popup }, [item]);
			
			// Recent collections follow New Collection and a separator, by full path
			var nodes = [...popup.children];
			var recent = [];
			for (let node of nodes.slice(nodes.findIndex(n => n.tagName == 'menuseparator') + 1)) {
				if (node.tagName == 'menuseparator') break;
				recent.push(node.getAttribute('label'));
			}
			assert.include(recent, 'Parent \u203A Child');
			// The parent already contains the item, so it isn't offered
			assert.notInclude(recent, 'Parent');
		});
	});
	
	describe("#_itemMenu", function () {
		function commandStates(model) {
			let states = {};
			for (let group of model) {
				for (let item of group.items) {
					states[item.id] = item.disabled ? "disabled" : "enabled";
				}
			}
			return states;
		}

		function makeViewRow(overrides = {}) {
			let flags = Object.assign({
				editable: true,
				filesEditable: true,
				isTrash: false,
				isFeeds: false,
				isFeed: false,
				isDuplicates: false,
				isPublications: false,
				isRecentlyRead: false,
				isCollection: false,
				isSearch: false,
				isLibrary: false,
				isGroup: false,
				isShare: false,
				isBucket: false,
				isUnfiled: false,
				isRetracted: false,
			}, overrides);
			return {
				id: flags.id || "r42-view",
				editable: flags.editable,
				filesEditable: flags.filesEditable,
				isTrash: () => flags.isTrash,
				isFeeds: () => flags.isFeeds,
				isFeed: () => flags.isFeed,
				isFeedsOrFeed: () => flags.isFeeds || flags.isFeed,
				isDuplicates: () => flags.isDuplicates,
				isPublications: () => flags.isPublications,
				isRecentlyRead: () => flags.isRecentlyRead,
				isCollection: () => flags.isCollection,
				isSearch: () => flags.isSearch,
				isLibrary: () => flags.isLibrary,
				isGroup: () => flags.isGroup,
				isShare: () => flags.isShare,
				isBucket: () => flags.isBucket,
				isUnfiled: () => flags.isUnfiled,
				isRetracted: () => flags.isRetracted,
			};
		}

		async function resolveSelection(items) {
			await selectLibrary(win);
			await zp.selectItems(items.map(item => item.id));
			let ctx = await zp._itemMenu.buildContext();
			let model = await zp._itemMenu.resolve(ctx);
			return { ctx, model, states: commandStates(model) };
		}

		async function resolveContext(items, rows) {
			let ctx = await zp._itemMenu.buildContext({ items, rows });
			let model = await zp._itemMenu.resolve(ctx);
			return { ctx, model, states: commandStates(model) };
		}

		it("should derive regular-item facts and resolve one policy model", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			item.setField("DOI", "10.1234/r42");
			await item.saveTx();
			try {
				let { ctx, model, states } = await resolveSelection([item]);
				assert.equal(ctx.facts.count, 1);
				assert.isTrue(ctx.facts.allRegular);
				assert.isTrue(ctx.facts.itemFacts[0].isBook);
				assert.isTrue(ctx.facts.sameLibrary);
				assert.deepEqual(
					model.map(group => group.group),
					["open", "create", "locate", "organize", "output"]
				);
				assert.equal(states["item.addNote"], "enabled");
				assert.equal(states["item.addAttachments"], "enabled");
				assert.equal(states["item.findFile"], "enabled");
				assert.equal(states["item.showFile"], "disabled");
				assert.equal(states["item.duplicateAndConvert"], "enabled");
				assert.equal(states["item.duplicateItem"], "enabled");
				assert.equal(states["item.exportItems"], "enabled");
				assert.equal(states["item.createBib"], "enabled");
				assert.equal(states["item.loadReport"], "enabled");
				assert.isUndefined(states["item.openFile"]);
				assert.isUndefined(states["item.viewOnline"]);
				assert.isUndefined(states["item.viewInTab"]);
				assert.isUndefined(states["item.mergeItems"]);
				assert.isUndefined(states["item.recognizePDF"]);
			}
			finally {
				await item.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should resolve a child PDF and its parent as file targets", async function () {
			let parent = await createDataObject("item", { itemType: "book" });
			let attachment = await importFileAttachment("test.pdf", { parentID: parent.id });
			try {
				let parentResult = await resolveSelection([parent]);
				assert.equal(parentResult.states["item.openFile"], "enabled");
				assert.equal(parentResult.states["item.showFile"], "enabled");
				assert.equal(parentResult.states["item.findFile"], "disabled");
				assert.isUndefined(parentResult.states["item.viewOnline"]);
				assert.isUndefined(parentResult.states["item.viewInTab"]);

				let childResult = await resolveSelection([attachment]);
				assert.equal(childResult.states["item.openFile"], "enabled");
				assert.equal(childResult.states["item.showFile"], "enabled");
				assert.equal(childResult.states["item.recognizePDF"], "disabled");
				assert.equal(childResult.states["item.moveToTrash"], "enabled");
				assert.isUndefined(childResult.states["item.viewOnline"]);
				assert.isUndefined(childResult.states["item.findFile"]);
				assert.isUndefined(childResult.states["item.createParent"]);
				assert.isUndefined(childResult.states["item.exportItems"]);
				assert.isUndefined(childResult.states["item.createBib"]);
			}
			finally {
				await parent.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should resolve a linked URL as View Online but not Open File", async function () {
			let parent = await createDataObject("item", { itemType: "book" });
			let link = await Zotero.Attachments.linkFromURL({
				url: "https://example.com/r42",
				parentItemID: parent.id,
				title: "R42 link",
			});
			try {
				let { states } = await resolveSelection([link]);
				assert.equal(states["item.viewOnline"], "enabled");
				assert.equal(states["item.showFile"], "disabled");
				assert.isUndefined(states["item.openFile"]);
				assert.isUndefined(states["item.findFile"]);
				assert.isUndefined(states["item.exportItems"]);
				assert.isUndefined(states["item.createBib"]);
			}
			finally {
				await parent.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should reduce a non-item selection to no commands outside trash", async function () {
			let collection = new Zotero.Collection();
			let row = makeViewRow({ id: "r42-collection", isCollection: true });
			let { ctx, model } = await resolveContext([collection], [row]);
			assert.isTrue(ctx.facts.containsCollectionOrSearch);
			assert.lengthOf(model, 0);
		});

		it("should resolve an empty selection to no commands", async function () {
			let row = makeViewRow({ id: "r42-empty", isLibrary: true });
			let { ctx, model } = await resolveContext([], [row]);
			assert.equal(ctx.facts.count, 0);
			assert.lengthOf(model, 0);
		});

		it("should keep only feed commands in a feed view", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			try {
				let row = makeViewRow({
					id: "r42-feed",
					isFeed: true,
					editable: true,
					filesEditable: false,
				});
				let { states } = await resolveContext([item], [row]);
				assert.equal(states["item.toggleRead"], "enabled");
				assert.equal(states["item.showFile"], "disabled");
				assert.isUndefined(states["item.addNote"]);
				assert.isUndefined(states["item.addAttachments"]);
				assert.isUndefined(states["item.findFile"]);
				assert.isUndefined(states["item.addToCollection"]);
				assert.isUndefined(states["item.moveToTrash"]);
				assert.isUndefined(states["item.exportItems"]);
			}
			finally {
				await item.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should resolve multi-item commands without per-item duplication", async function () {
			let item1 = await createDataObject("item", { itemType: "book" });
			let item2 = await createDataObject("item", { itemType: "book" });
			try {
				let row = makeViewRow({ id: "r42-multi", isLibrary: true });
				let { ctx, states } = await resolveContext([item1, item2], [row]);
				assert.equal(ctx.facts.count, 2);
				assert.isTrue(ctx.facts.allRegular);
				assert.equal(states["item.mergeItems"], "enabled");
				assert.equal(states["item.relateItems"], "enabled");
				assert.equal(states["item.exportItems"], "enabled");
				assert.equal(states["item.createBib"], "enabled");
				assert.equal(states["item.loadReport"], "enabled");
				assert.equal(states["item.showFile"], "disabled");
				assert.isUndefined(states["item.addNote"]);
				assert.isUndefined(states["item.duplicateItem"]);
				assert.isUndefined(states["item.openFile"]);
			}
			finally {
				await item1.eraseTx();
				await item2.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should keep command ids and capability names consistent", function () {
			let menu = zp._itemMenu;
			let ids = menu.COMMANDS.map(command => command.id);
			assert.equal(new Set(ids).size, ids.length);
			for (let command of menu.COMMANDS) {
				assert.ok(command.group, command.id);
				assert.isFunction(command.applies, command.id);
				if (command.capability) {
					assert.include(menu.CAPABILITY_NAMES, command.capability, command.id);
				}
			}
		});

		it("should keep edit commands visible disabled in a read-only view", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			try {
				let row = makeViewRow({
					id: "r42-read-only",
					isCollection: true,
					editable: false,
					filesEditable: false,
				});
				let { ctx, states } = await resolveContext([item], [row]);
				assert.isFalse(ctx.view.editable);
				assert.equal(states["item.showInLibrary"], "enabled");
				assert.equal(states["item.addNote"], "disabled");
				assert.equal(states["item.addAttachments"], "disabled");
				assert.equal(states["item.findFile"], "disabled");
				assert.equal(states["item.addToCollection"], "disabled");
				assert.equal(states["item.removeItems"], "disabled");
				assert.equal(states["item.duplicateItem"], "disabled");
				assert.equal(states["item.duplicateAndConvert"], "disabled");
				assert.equal(states["item.moveToTrash"], "disabled");
				assert.equal(states["item.showFile"], "disabled");
				assert.equal(states["item.exportItems"], "enabled");
				assert.equal(states["item.createBib"], "enabled");
				assert.equal(states["item.loadReport"], "enabled");
				assert.isUndefined(states["item.openFile"]);
			}
			finally {
				await item.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should omit edit commands and resolve restore/delete in trash", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			item.deleted = true;
			await item.saveTx();
			try {
				let row = makeViewRow({
					id: "r42-trash",
					isTrash: true,
					editable: false,
					filesEditable: false,
				});
				let { states } = await resolveContext([item], [row]);
				assert.equal(states["item.restoreToLibrary"], "enabled");
				assert.equal(states["item.deleteFromLibrary"], "enabled");
				assert.isUndefined(states["item.moveToTrash"]);
				assert.isUndefined(states["item.addNote"]);
				assert.isUndefined(states["item.addAttachments"]);
				assert.isUndefined(states["item.findFile"]);
				assert.isUndefined(states["item.addToCollection"]);
				assert.isUndefined(states["item.duplicateItem"]);
				assert.isUndefined(states["item.showInLibrary"]);
			}
			finally {
				await item.eraseTx();
				await selectLibrary(win);
			}
		});
	});

	describe("#buildItemContextMenu()", function () {
		it("should preserve plugin items when rendering core commands", function () {
			let menu = doc.getElementById("zotero-itemmenu");
			let sentinel = doc.createXULElement("menuitem");
			sentinel.className = "zotero-custom-menu-item";
			sentinel.id = "r42-plugin-sentinel";
			menu.appendChild(sentinel);
			try {
				zp._itemMenuRenderer.renderCore(menu, []);
				assert.ok(menu.querySelector("#r42-plugin-sentinel"), "plugin item survives");
			}
			finally {
				sentinel.remove();
			}
		});

		it("should bind every registered command to one menu element", function () {
			let menu = doc.getElementById("zotero-itemmenu");
			let elements = [...menu.querySelectorAll("[data-item-command]")];
			let ids = elements.map(element => element.getAttribute("data-item-command"));
			assert.equal(new Set(ids).size, ids.length, "no duplicate command elements");
			for (let command of zp._itemMenu.COMMANDS) {
				assert.equal(
					ids.filter(id => id == command.id).length,
					1,
					`${command.id} has one element`
				);
			}
		});

		it("should keep Add Note and Add Attachment visible for a regular item", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			try {
				await zp.selectItems([item.id]);
				await zp.buildItemContextMenu();
				let menu = doc.getElementById("zotero-itemmenu");
				let addNote = menu.querySelector('[data-item-command="item.addNote"]');
				let addAttachments = menu.querySelector('[data-item-command="item.addAttachments"]');
				assert.isFalse(addNote.hidden, "Add Note must be visible");
				assert.isFalse(addNote.disabled, "Add Note must be enabled");
				assert.isFalse(addAttachments.hidden, "Add Attachment must be visible");
				assert.isFalse(addAttachments.disabled, "Add Attachment must be enabled");
			}
			finally {
				await item.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should place separators only between non-empty groups", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			item.setField("DOI", "10.1234/r42-separators");
			await item.saveTx();
			try {
				await zp.selectItems([item.id]);
				await zp.buildItemContextMenu();
				let menu = doc.getElementById("zotero-itemmenu");
				let visible = [...menu.children].filter(element => !element.hidden
					&& ["menuitem", "menu", "menuseparator"].includes(element.tagName));
				assert.isAbove(visible.length, 0);
				assert.notEqual(visible[0].tagName, "menuseparator", "no leading separator");
				assert.notEqual(visible[visible.length - 1].tagName, "menuseparator", "no trailing separator");
				for (let i = 1; i < visible.length; i++) {
					assert.isFalse(
						visible[i - 1].tagName == "menuseparator"
							&& visible[i].tagName == "menuseparator",
						"no adjacent separators"
					);
				}
				assert.lengthOf(
					visible.filter(element => element.tagName == "menuseparator"),
					4,
					"one separator between each of the five non-empty groups"
				);
				assert.deepEqual(
					visible
						.filter(element => element.hasAttribute("data-item-command"))
						.map(element => element.getAttribute("data-item-command")),
					[
						"item.showFile",
						"item.addNote",
						"item.addAttachments",
						"item.findFile",
						"item.addToCollection",
						"item.duplicateAndConvert",
						"item.duplicateItem",
						"item.moveToTrash",
						"item.exportItems",
						"item.createBib",
						"item.loadReport",
					]
				);
				for (let element of visible) {
					if (element.tagName == "menuseparator") {
						continue;
					}
					assert.ok(
						element.getAttribute("label") || element.getAttribute("data-l10n-id"),
						`${element.getAttribute("data-item-command")} has a label`
					);
				}
			}
			finally {
				await item.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should detect a selection change before rendering", async function () {
			let item1 = await createDataObject("item", { itemType: "book" });
			let item2 = await createDataObject("item", { itemType: "book" });
			try {
				await selectLibrary(win);
				await zp.selectItems([item1.id]);
				let ctx = await zp._itemMenu.buildContext();
				assert.isTrue(zp._itemMenu.isCurrent(ctx));
				await zp.selectItems([item2.id]);
				assert.isFalse(zp._itemMenu.isCurrent(ctx));
				await zp.selectItems([item1.id]);
				assert.isTrue(zp._itemMenu.isCurrent(ctx));
			}
			finally {
				await item1.eraseTx();
				await item2.eraseTx();
				await selectLibrary(win);
			}
		});

		it("should offer Open File for local attachments without View Online", async function () {
			for (let filename of ["test.pdf", "test.html", "test.png"]) {
				let attachment = await importFileAttachment(filename);
				try {
					attachment.setField("url", "https://example.com/source");
					await attachment.saveTx();
					await zp.selectItems([attachment.id]);
					await zp.buildItemContextMenu();
					let menu = doc.getElementById("zotero-itemmenu");
					assert.ok(
						menu.querySelector('menuitem[data-l10n-id="locate-open-file"]'),
						`${filename} must offer Open File`
					);
					assert.lengthOf(
						menu.querySelectorAll('[data-l10n-id="item-menu-viewAttachment"]'),
						0,
						`${filename} must not offer Open in New Tab/Window`
					);
					assert.isTrue(
						menu.querySelector(".zotero-menuitem-view-online").hidden,
						`${filename} must not substitute View Online`
					);
					let show = menu.querySelector(".zotero-menuitem-show-file");
					assert.isFalse(show.hidden, `${filename} must keep Show File visible`);
					assert.isFalse(show.disabled, `${filename} must enable Show File`);
				}
				finally {
					await attachment.eraseTx();
				}
			}
		});

		it("should offer Open File but not View Online on a regular parent item", async function () {
			let item = await createDataObject("item", { itemType: "book" });
			item.setField("DOI", "10.1234/example");
			item.setField("url", "https://example.com/source");
			await item.saveTx();
			let file = getTestDataDirectory();
			file.append("test.pdf");
			let attachment = await Zotero.Attachments.importFromFile({
				file,
				parentItemID: item.id,
			});
			try {
				attachment.setField("url", "https://example.com/source");
				await attachment.saveTx();
				await zp.selectItems([item.id]);
				await zp.buildItemContextMenu();
				let menu = doc.getElementById("zotero-itemmenu");
				assert.ok(
					menu.querySelector('menuitem[data-l10n-id="locate-open-file"]'),
					"a parent with a file child must offer Open File"
				);
				assert.isTrue(
					menu.querySelector(".zotero-menuitem-view-online").hidden,
					"a child attachment URL must not become the parent's View Online"
				);
				assert.lengthOf(
					menu.querySelectorAll('[data-l10n-id="item-menu-viewAttachment"]'),
					0,
					"there is no in-app reader command for a parent"
				);

				await zp.selectItems([attachment.id]);
				await zp.buildItemContextMenu();
				let recognize = menu.querySelector('[data-item-command="item.recognizePDF"]');
				assert.isFalse(recognize.hidden, "Retrieve Metadata stays visible for a child PDF");
				assert.isTrue(recognize.disabled, "Retrieve Metadata is disabled for a child PDF");
				let createParent = menu.querySelector('[data-item-command="item.createParent"]');
				assert.isTrue(createParent.hidden, "Create Parent Item is omitted for a child attachment");
			}
			finally {
				await item.eraseTx();
			}
		});

		it("should keep Find Full Text and Show File visible but disabled for a video item", async function () {
			let item = await createDataObject("item", { itemType: "videoRecording" });
			item.setField("url", "https://www.youtube.com/watch?v=xWApW5pSa4M");
			await item.saveTx();
			try {
				await zp.selectItems([item.id]);
				await zp.buildItemContextMenu();
				let menu = doc.getElementById("zotero-itemmenu");
				let find = menu.querySelector(".zotero-menuitem-find-file");
				let show = menu.querySelector(".zotero-menuitem-show-file");
				assert.isFalse(find.hidden, "Find Full Text must remain visible");
				assert.isTrue(find.disabled, "Find Full Text must be disabled for a video");
				assert.isFalse(show.hidden, "Show File must remain visible");
				assert.isTrue(show.disabled, "Show File must be disabled without a file");
			}
			finally {
				await item.eraseTx();
			}
		});

		it("shouldn't show export or bib options for multiple standalone file attachments without notes", async function () {
			var item1 = await importFileAttachment('test.png');
			var item2 = await importFileAttachment('test.png');
			
			await zp.selectItems([item1.id, item2.id]);
			await zp.buildItemContextMenu();
			
			var menu = win.document.getElementById('zotero-itemmenu');
			assert.isTrue(menu.querySelector('.zotero-menuitem-export').hidden);
			assert.isTrue(menu.querySelector('.zotero-menuitem-create-bibliography').hidden);
		});

		it("should disable the report when selected items span libraries", async function () {
			let group = await createGroup();
			let c1 = await createDataObject('collection');
			let c2 = await createDataObject('collection', { libraryID: group.libraryID });
			let item1 = await createDataObject('item', { collections: [c1.id] });
			let item2 = await createDataObject('item', { libraryID: group.libraryID, collections: [c2.id] });

			// Cross-library multiple-collection selection -> grouped items view
			await zp.collectionsView.expandLibrary(group.libraryID);
			let cv = zp.collectionsView;
			await cv.selectByID("C" + c1.id);
			await waitForItemsLoad(win);
			cv.selection.toggleSelect(cv.getRowIndexByID("C" + c2.id));
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();

			let menu = win.document.getElementById('zotero-itemmenu');
			let report = menu.querySelector('.zotero-menuitem-create-report');

			// Select within the current (grouped) view rather than ZoteroPane.selectItems(),
			// which would navigate the collection tree and drop the multi-selection

			// Items from a single library: report enabled
			await zp.itemsView.selectItems([item1.id]);
			await zp.buildItemContextMenu();
			assert.isFalse(report.disabled);

			// Items spanning libraries: report disabled
			await zp.itemsView.selectItems([item1.id, item2.id]);
			await zp.buildItemContextMenu();
			assert.isTrue(report.disabled);

			await selectLibrary(win);
			await group.eraseTx();
		});

		it("shouldn't offer Remove from Collection when a saved search is also selected", async function () {
			let collection = await createDataObject('collection');
			let search = await createDataObject('search');
			let item = await createDataObject('item', { collections: [collection.id] });

			let cv = zp.collectionsView;
			let menu = win.document.getElementById('zotero-itemmenu');
			let removeItems = menu.querySelector('.zotero-menuitem-remove-items');
			let moveToTrash = menu.querySelector('.zotero-menuitem-move-to-trash');

			await cv.selectByID("C" + collection.id);
			await waitForItemsLoad(win);
			await zp.itemsView.selectItems([item.id]);
			await zp.buildItemContextMenu();
			assert.isFalse(removeItems.hidden, "Offered for a collection on its own");

			// Items in the saved search needn't be in the collection, so removing
			// from the collection isn't meaningful
			cv.selection.toggleSelect(cv.getRowIndexByID("S" + search.id));
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();
			await zp.itemsView.selectItems([item.id]);
			await zp.buildItemContextMenu();
			assert.isTrue(removeItems.hidden, "Not offered alongside a saved search");
			assert.isFalse(moveToTrash.hidden, "Move to Trash is still offered");

			await selectLibrary(win);
		});

		it("should offer Remove from Collection when parent items are selected with their child items", async function () {
			let collection = await createDataObject('collection');
			let item = await createDataObject('item', { collections: [collection.id] });
			let note = await createDataObject('item', { itemType: 'note', parentID: item.id });

			let menu = win.document.getElementById('zotero-itemmenu');
			let removeItems = menu.querySelector('.zotero-menuitem-remove-items');

			await zp.collectionsView.selectByID("C" + collection.id);
			await waitForItemsLoad(win);

			await zp.itemsView.selectItems([note.id]);
			await zp.buildItemContextMenu();
			assert.isFalse(removeItems.hidden, "Kept visible for a child item on its own");
			assert.isTrue(removeItems.disabled, "Disabled for a child item on its own");

			await zp.itemsView.selectItems([item.id, note.id]);
			assert.equal(zp.itemsView.selection.count, 2);
			await zp.buildItemContextMenu();
			assert.isFalse(removeItems.hidden, "Offered for a parent item and its child");
			assert.isFalse(removeItems.disabled, "Enabled for a parent item and its child");

			await zp.itemsView.deleteSelection();
			assert.isFalse(item.inCollection(collection.id));
			assert.isFalse(note.deleted);
			assert.equal(note.parentItemID, item.id);

			await selectLibrary(win);
		});

		it("shouldn't open the item context menu on a library header row", async function () {
			let group = await createGroup();
			let c1 = await createDataObject('collection');
			let c2 = await createDataObject('collection', { libraryID: group.libraryID });
			await createDataObject('item', { collections: [c1.id] });
			await createDataObject('item', { libraryID: group.libraryID, collections: [c2.id] });

			// Cross-library multiple-collection selection -> grouped view with headers
			await zp.collectionsView.expandLibrary(group.libraryID);
			let cv = zp.collectionsView;
			await cv.selectByID("C" + c1.id);
			await waitForItemsLoad(win);
			cv.selection.toggleSelect(cv.getRowIndexByID("C" + c2.id));
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();

			let headerRow = zp.itemsView.getRowIndexByID("L" + Zotero.Libraries.userLibraryID);
			let headerNode = win.document.getElementById(`${zp.itemsView.id}-row-${headerRow}`);
			assert.isTrue(headerNode.classList.contains('library-header-row'));

			let spy = sinon.spy(zp, 'buildItemContextMenu');
			try {
				await zp.onItemsContextMenuOpen({ target: headerNode, screenX: 0, screenY: 0 });
				assert.isFalse(spy.called, "Context menu shouldn't be built for a header row");
			}
			finally {
				spy.restore();
			}

			await selectLibrary(win);
			await group.eraseTx();
		});

		it("shouldn't activate a library header row on double-click", async function () {
			let group = await createGroup();
			let c1 = await createDataObject('collection');
			let c2 = await createDataObject('collection', { libraryID: group.libraryID });
			await createDataObject('item', { collections: [c1.id] });
			await createDataObject('item', { libraryID: group.libraryID, collections: [c2.id] });

			// Cross-library multiple-collection selection -> grouped view with headers
			await zp.collectionsView.expandLibrary(group.libraryID);
			let cv = zp.collectionsView;
			await cv.selectByID("C" + c1.id);
			await waitForItemsLoad(win);
			cv.selection.toggleSelect(cv.getRowIndexByID("C" + c2.id));
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();

			let headerRow = zp.itemsView.getRowIndexByID("L" + Zotero.Libraries.userLibraryID);
			assert.equal(zp.itemsView.getRow(headerRow).type, 'library-header');

			let spy = sinon.spy(zp, 'onItemTreeActivate');
			try {
				zp.itemsView.handleActivate(new MouseEvent('dblclick'), [headerRow]);
				assert.isFalse(spy.called, "Header row shouldn't be activated");
			}
			finally {
				spy.restore();
			}

			await selectLibrary(win);
			await group.eraseTx();
		});

		it("should show “Export Note…” for standalone file attachment with note", async function () {
			var item1 = await importFileAttachment('test.png');
			item1.setNote('<p>Foo</p>');
			await item1.saveTx();
			var item2 = await importFileAttachment('test.png');
			
			await zp.selectItems([item1.id, item2.id]);
			await zp.buildItemContextMenu();
			
			var menu = win.document.getElementById('zotero-itemmenu');
			var exportMenuItem = menu.querySelector('.zotero-menuitem-export');
			assert.isFalse(exportMenuItem.hidden);
			assert.equal(
				exportMenuItem.getAttribute('label'),
				Zotero.getString('pane.items.menu.exportNote.multiple')
			);
		});

		it("should enable “Delete Item…” when selected item or an ancestor is in trash", async function () {
			var item1 = await createDataObject('item', { deleted: true });
			var attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);

			// Enable for attachment of item in trash
			await zp.selectItems([attachment1.id]);
			await zp.buildItemContextMenu();
			var menu = win.document.getElementById('zotero-itemmenu');
			var deleteMenuItem = menu.querySelector('.zotero-menuitem-delete-from-lib');
			assert.isFalse(deleteMenuItem.disabled);

			// Enable for parent and attachment
			await zp.selectItems([item1.id, attachment1.id]);
			await zp.buildItemContextMenu();
			assert.isFalse(deleteMenuItem.disabled);

			// Disable for non-trashed parent shown as container of trashed attachment
			item1.deleted = false;
			attachment1.deleted = true;
			await item1.saveTx();
			await attachment1.saveTx();
			await zp.selectItems([item1.id]);
			await zp.buildItemContextMenu();
			assert.isTrue(deleteMenuItem.disabled);
		});

		it("should enable “Restore to Library” when at least one selected item is in trash", async function () {
			var item1 = await createDataObject('item', { deleted: true });
			var attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			
			await zp.selectItems([item1.id]);
			await zp.buildItemContextMenu();
			var menu = win.document.getElementById('zotero-itemmenu');
			var restoreMenuItem = menu.querySelector('.zotero-menuitem-restore-to-library');
			assert.isFalse(restoreMenuItem.disabled);

			await zp.selectItems([item1.id, attachment1.id]);
			await zp.buildItemContextMenu();
			assert.isFalse(restoreMenuItem.disabled);
		});

		it("should disable “Restore to Library” when no selected items are in trash", async function () {
			var item1 = await createDataObject('item');
			var attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			
			await zp.selectItems([item1.id]);
			await zp.buildItemContextMenu();
			var menu = win.document.getElementById('zotero-itemmenu');
			var restoreMenuItem = menu.querySelector('.zotero-menuitem-restore-to-library');
			assert.isTrue(restoreMenuItem.disabled);
		});
	});

	describe("#restoreSelectedItems()", function () {
		it("should restore trashed parent and single trashed child when both are selected", async function () {
			let item1 = await createDataObject('item', { deleted: true });
			let attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			await zp.selectItems([item1.id, attachment1.id]);
			await zp.restoreSelectedItems();

			assert.isFalse(item1.deleted);
			assert.isFalse(attachment1.deleted);
		});

		it("should restore child when parent and trashed child are selected", async function () {
			let item1 = await createDataObject('item', { deleted: false });
			let attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			await zp.selectItems([item1.id, attachment1.id]);
			await zp.restoreSelectedItems();

			assert.isFalse(item1.deleted);
			assert.isFalse(attachment1.deleted);
		});

		it("should restore parent and selected children when parent and some trashed children are selected", async function () {
			let item1 = await createDataObject('item', { deleted: false });
			let attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment2 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();
			attachment2.deleted = true;
			await attachment2.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			await zp.selectItems([item1.id, attachment1.id]);
			await zp.restoreSelectedItems();

			assert.isFalse(item1.deleted);
			assert.isFalse(attachment1.deleted);
			assert.isTrue(attachment2.deleted);
		});

		it("should restore parent and all children when trashed parent and no children are selected", async function () {
			let item1 = await createDataObject('item', { deleted: true });
			let attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment2 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment3 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();
			attachment2.deleted = true;
			await attachment2.saveTx();
			attachment3.deleted = true;
			await attachment3.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			await zp.selectItems([item1.id]);
			await zp.restoreSelectedItems();

			assert.isFalse(item1.deleted);
			assert.isFalse(attachment1.deleted);
			assert.isFalse(attachment2.deleted);
			assert.isFalse(attachment3.deleted);
		});

		it("should restore parent and selected children when trashed parent and some trashed children are selected", async function () {
			let item1 = await createDataObject('item', { deleted: true });
			let attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment2 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment3 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();
			attachment2.deleted = true;
			await attachment2.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			await zp.selectItems([item1.id, attachment2.id, attachment3.id]);
			await zp.restoreSelectedItems();

			assert.isFalse(item1.deleted);
			assert.isTrue(attachment1.deleted);
			assert.isFalse(attachment2.deleted);
			assert.isFalse(attachment3.deleted);
		});

		it("should restore selected children when trashed children and untrashed children are selected", async function () {
			let item1 = await createDataObject('item', { deleted: false });
			let attachment1 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment2 = await importFileAttachment('test.png', { parentItemID: item1.id });
			let attachment3 = await importFileAttachment('test.png', { parentItemID: item1.id });
			attachment1.deleted = true;
			await attachment1.saveTx();
			attachment2.deleted = true;
			await attachment2.saveTx();

			var userLibraryID = Zotero.Libraries.userLibraryID;
			await zp.collectionsView.selectByID('T' + userLibraryID);
			await zp.selectItems([attachment1.id, attachment2.id, attachment3.id]);
			await zp.restoreSelectedItems();

			assert.isFalse(item1.deleted);
			assert.isFalse(attachment1.deleted);
			assert.isFalse(attachment2.deleted);
			assert.isFalse(attachment3.deleted);
		});
	});

	describe("#checkForLinkedFilesToRelink()", function () {
		let labdDir;

		this.beforeEach(async () => {
			labdDir = await getTempDirectory();
			Zotero.Prefs.set('baseAttachmentPath', labdDir);
			Zotero.Prefs.set('saveRelativeAttachmentPath', true);
		});

		it("should detect and relink a single attachment", async function () {
			let item = await createDataObject('item');
			let file = getTestDataDirectory();
			file.append('test.pdf');
			let outsideStorageDir = await getTempDirectory();
			let outsideFile = OS.Path.join(outsideStorageDir, 'test.pdf');

			let labdFile = OS.Path.join(labdDir, 'test.pdf');

			await OS.File.copy(file.path, outsideFile);

			let attachment = await Zotero.Attachments.linkFromFile({
				file: outsideFile,
				parentItemID: item.id
			});

			assert.isTrue(await attachment.fileExists());
			await OS.File.move(outsideFile, labdFile);
			assert.isFalse(await attachment.fileExists());

			let stub = sinon.stub(zp, 'showLinkedFileFoundAutomaticallyDialog')
				.returns('one');
			await zp.checkForLinkedFilesToRelink(attachment);
			assert.ok(stub.calledOnce);
			assert.ok(stub.calledWith(attachment, sinon.match.string, 0));

			assert.isTrue(await attachment.fileExists());
			assert.equal(attachment.getFilePath(), labdFile);
			assert.equal(attachment.attachmentPath, 'attachments:test.pdf');

			stub.restore();
		});

		it("should detect and relink multiple attachments when user chooses", async function () {
			for (let choice of ['one', 'all']) {
				let file1 = getTestDataDirectory();
				file1.append('test.pdf');
				let file2 = getTestDataDirectory();
				file2.append('empty.pdf');
				let outsideStorageDir = await getTempDirectory();
				let outsideFile1 = OS.Path.join(outsideStorageDir, 'test.pdf');
				let outsideFile2 = OS.Path.join(outsideStorageDir, 'empty.pdf');

				let labdFile1 = OS.Path.join(labdDir, 'test.pdf');
				let labdFile2 = OS.Path.join(labdDir, 'empty.pdf');

				await OS.File.copy(file1.path, outsideFile1);
				await OS.File.copy(file2.path, outsideFile2);

				let attachment1 = await Zotero.Attachments.linkFromFile({ file: outsideFile1 });
				let attachment2 = await Zotero.Attachments.linkFromFile({ file: outsideFile2 });

				assert.isTrue(await attachment1.fileExists());
				assert.isTrue(await attachment2.fileExists());
				await OS.File.move(outsideFile1, labdFile1);
				await OS.File.move(outsideFile2, labdFile2);
				assert.isFalse(await attachment1.fileExists());
				assert.isFalse(await attachment2.fileExists());

				let stub = sinon.stub(zp, 'showLinkedFileFoundAutomaticallyDialog')
					.returns(choice);
				await zp.checkForLinkedFilesToRelink(attachment1);
				assert.ok(stub.calledOnce);
				assert.ok(stub.calledWith(attachment1, sinon.match.string, 1));

				assert.isTrue(await attachment1.fileExists());
				assert.equal(await attachment2.fileExists(), choice === 'all');
				assert.equal(attachment1.getFilePath(), labdFile1);
				assert.equal(attachment1.attachmentPath, 'attachments:test.pdf');
				if (choice === 'all') {
					assert.equal(attachment2.getFilePath(), labdFile2);
					assert.equal(attachment2.attachmentPath, 'attachments:empty.pdf');
				}
				else {
					assert.equal(attachment2.getFilePath(), outsideFile2);
				}

				stub.restore();
			}
		});

		it("should use subdirectories of original path", async function () {
			let file = getTestDataDirectory();
			file.append('test.pdf');
			let outsideStorageDir = OS.Path.join(await getTempDirectory(), 'subdir');
			await OS.File.makeDir(outsideStorageDir);
			let outsideFile = OS.Path.join(outsideStorageDir, 'test.pdf');

			let labdSubdir = OS.Path.join(labdDir, 'subdir');
			await OS.File.makeDir(labdSubdir);
			let labdFile = OS.Path.join(labdSubdir, 'test.pdf');

			await OS.File.copy(file.path, outsideFile);

			let attachment = await Zotero.Attachments.linkFromFile({ file: outsideFile });

			assert.isTrue(await attachment.fileExists());
			await OS.File.move(outsideFile, labdFile);
			assert.isFalse(await attachment.fileExists());

			let dialogStub = sinon.stub(zp, 'showLinkedFileFoundAutomaticallyDialog')
				.returns('one');
			// No longer works with IOUtils
			//let existsSpy = sinon.spy(IOUtils, 'exists');
			await zp.checkForLinkedFilesToRelink(attachment);
			assert.ok(dialogStub.calledOnce);
			assert.ok(dialogStub.calledWith(attachment, sinon.match.string, 0));
			//Zotero.debug(existsSpy.calledWith(OS.Path.join(labdSubdir, 'test.pdf')));
			//assert.ok(existsSpy.calledWith(OS.Path.join(labdSubdir, 'test.pdf')));
			//assert.notOk(existsSpy.calledWith(OS.Path.join(labdDir, 'test.pdf'))); // Should never get there

			assert.isTrue(await attachment.fileExists());
			assert.equal(attachment.getFilePath(), labdFile);
			assert.equal(attachment.attachmentPath, 'attachments:subdir/test.pdf');

			dialogStub.restore();
			//existsSpy.restore();
		});

		it("should handle Windows paths", async function () {
			let filenames = [['test.pdf'], ['empty.pdf'], ['search', 'baz.pdf']];
			let labdFiles = [];
			let attachments = [];

			for (let parts of filenames) {
				let file = getTestDataDirectory();
				parts.forEach(part => file.append(part));

				await OS.File.makeDir(OS.Path.join(labdDir, ...parts.slice(0, -1)));
				let labdFile = OS.Path.join(labdDir, ...parts);
				await OS.File.copy(file.path, labdFile);
				labdFiles.push(labdFile);

				let attachment = await Zotero.Attachments.linkFromFile({ file });
				attachment.attachmentPath = `C:\\test\\${parts.join('\\')}`;
				await attachment.saveTx();
				attachments.push(attachment);

				assert.isFalse(await attachment.fileExists());
			}

			let stub = sinon.stub(zp, 'showLinkedFileFoundAutomaticallyDialog')
				.returns('all');
			await zp.checkForLinkedFilesToRelink(attachments[0]);
			assert.ok(stub.calledOnce);
			assert.ok(stub.calledWith(attachments[0], sinon.match.string, filenames.length - 1));

			for (let i = 0; i < filenames.length; i++) {
				let attachment = attachments[i];
				assert.isTrue(await attachment.fileExists());
				assert.equal(attachment.getFilePath(), labdFiles[i]);
				assert.equal(attachment.attachmentPath, 'attachments:' + OS.Path.join(...filenames[i]));
			}

			stub.restore();
		});
	});
	
	describe("menubar keyboard accessibility", function () {
		it("should use a native menubar toolbar and keep the Settings command visible", function () {
			let toolbar = doc.getElementById("toolbar-menubar");
			assert.equal(toolbar.localName, "toolbar");
			assert.equal(toolbar.getAttribute("type"), "menubar");
			assert.equal(toolbar.getAttribute("mode"), "text");

			let menubar = doc.getElementById("main-menubar");
			assert.equal(menubar.localName, "menubar");

			// Settings is a command in the menubar, not a menu. It must stay between Tools and
			// Help and must be laid out: a real toolbar hides toolbarbutton text in icons mode.
			let settings = doc.getElementById("menubar-settings");
			assert.equal(settings.localName, "menu");
			let visibleItems = [...menubar.children].filter(e => !e.hidden).map(e => e.id);
			let toolsIndex = visibleItems.indexOf("toolsMenu");
			let settingsIndex = visibleItems.indexOf("menubar-settings");
			let helpIndex = visibleItems.indexOf("helpMenu");
			assert.isAbove(toolsIndex, -1);
			assert.isAbove(settingsIndex, toolsIndex);
			assert.isAbove(helpIndex, settingsIndex);
			assert.notEqual(win.getComputedStyle(settings).display, "none");

			let label = settings.querySelector(".menu-text");
			assert.ok(label, "Settings has no menu text");
			assert.notEqual(win.getComputedStyle(label).display, "none");
			assert.isAbove(label.getBoundingClientRect().width, 0);
		});

		it("should give top-level menubar items unique access keys", function () {
			let keys = [...doc.getElementById("main-menubar").children]
				.filter(child => !child.hidden && child.localName == "menu")
				.map(child => child.getAttribute("accesskey"))
				.filter(Boolean)
				.map(key => key.toLowerCase());
			assert.equal(new Set(keys).size, keys.length, "duplicate top-level access key");
		});

		it("should expose a localized Settings access key", function () {
			let settings = doc.getElementById("menubar-settings");
			let accessKey = settings.getAttribute("accesskey");
			let label = settings.getAttribute("label");
			assert.ok(accessKey, "Settings has no access key");
			assert.ok(label, "Settings has no label");
			assert.include(label.toLowerCase(), accessKey.toLowerCase(),
				"the access key is not in the localized label");
		});

		it("should keep Settings a command menu with no popup", function () {
			let settings = doc.getElementById("menubar-settings");
			assert.isNull(settings.querySelector("menupopup"), "Settings must not open a dropdown");
			let stub = sinon.stub(Zotero.Utilities.Internal, "openPreferences");
			settings.dispatchEvent(new MouseEvent("click", { bubbles: true }));
			assert.isTrue(stub.calledOnce, "the Settings command did not run");
			stub.restore();
		});

		it("should bind the Settings access key to a global key element", function () {
			let settings = doc.getElementById("menubar-settings");
			let accessKey = settings.getAttribute("accesskey");
			let key = doc.getElementById("key_settingsAccess");
			assert.ok(key, "no Settings access-key element");
			assert.equal(key.getAttribute("key"), accessKey,
				"the key element does not match the localized access key");
		});

	});

	describe("keyboard context", function () {
		it("should keep app-chrome shortcuts out of browser content and open menus", async function () {
			assert.equal(zp.getKeyboardContext(), "app-chrome");

			let id = win.Zotero_BrowseTab.open();
			let browser = win.Zotero_BrowseTab.getBrowser(id);
			browser.focus();
			await Zotero.Promise.delay(50);
			assert.equal(zp.getKeyboardContext(), "browse-content");

			let stub = sinon.stub(Zotero.Utilities.Internal, "openPreferences");
			doc.dispatchEvent(new KeyboardEvent("keydown", {
				key: ",", ctrlKey: true, shiftKey: true, bubbles: true
			}));
			assert.isFalse(stub.called, "app shortcut fired in browser content");
			stub.restore();

			let help = doc.getElementById("helpMenu");
			help.open = true;
			await waitForCallback(() => zp.getKeyboardContext() == "menu-popup", 50, 20);
			stub = sinon.stub(Zotero.Utilities.Internal, "openPreferences");
			doc.dispatchEvent(new KeyboardEvent("keydown", {
				key: ",", ctrlKey: true, shiftKey: true, bubbles: true
			}));
			assert.isFalse(stub.called, "app shortcut fired while a menu was open");
			stub.restore();
			help.open = false;
			win.Zotero_Tabs.closeAll();
		});
	});

	describe("new record type groups", function () {
		const commonNames = [
			'book',
			'bookSection',
			'journalArticle',
			'newspaperArticle',
			'blogPost',
			'videoRecording',
			'webpage',
			'document',
		];
		const types = [
			...commonNames.map((name, index) => ({ id: index + 1, name })),
			{ id: 90, name: 'thesis' },
			{ id: 91, name: 'report' },
			{ id: 92, name: 'customType' },
			{ id: 93, name: 'hiddenType' },
		];
		const options = {
			hidden: new Set(['hiddenType']),
			localize: type => `T:${type.name}`,
			compare: (a, b) => a.localeCompare(b),
			warn: () => {},
		};

		it("should preserve common order and put every other visible type in more", function () {
			let groups = zp.getNewRecordTypeGroups(types, commonNames, options);
			assert.deepEqual(groups.common.map(type => type.name), commonNames);
			assert.deepEqual(groups.more.map(type => type.name), ['customType', 'report', 'thesis']);
			assert.notInclude(groups.more.map(type => type.name), 'hiddenType');
		});

		it("should dedupe repeated common names and never repeat a type", function () {
			let groups = zp.getNewRecordTypeGroups(
				types,
				['book', 'book', 'bookSection'],
				options
			);
			assert.deepEqual(groups.common.map(type => type.name), ['book', 'bookSection']);
			let names = [...groups.common, ...groups.more].map(type => type.name);
			assert.equal(new Set(names).size, names.length);
		});

		it("should add a new type to more without editing the common list", function () {
			let groups = zp.getNewRecordTypeGroups(
				[...types, { id: 94, name: 'dataset' }],
				commonNames,
				options
			);
			assert.include(groups.more.map(type => type.name), 'dataset');
			assert.deepEqual(groups.common.map(type => type.name), commonNames);
		});

		it("should skip an unknown common name and report it", function () {
			let warnings = [];
			let groups = zp.getNewRecordTypeGroups(
				types,
				['book', 'notAType'],
				{ ...options, warn: message => warnings.push(message) }
			);
			assert.deepEqual(groups.common.map(type => type.name), ['book']);
			assert.lengthOf(warnings, 1);
			assert.include(warnings[0], 'notAType');
		});

		it("should resolve every configured common type and include every visible type once", function () {
			let groups = zp.getNewRecordTypeGroups(Zotero.ItemTypes.getTypes());
			assert.deepEqual(
				groups.common.map(type => type.name),
				commonNames,
				"one or more COMMON_TYPE_NAMES entries no longer resolve"
			);
			let names = [...groups.common, ...groups.more].map(type => type.name);
			assert.equal(new Set(names).size, names.length, "a type appears twice");
			let visible = Zotero.ItemTypes.getTypes()
				.filter(type => !Zotero.ItemTypes.getHiddenTypes().includes(type.name))
				.map(type => type.name);
			assert.sameMembers(names, visible, "a visible type is missing from both groups");
		});
	});

	describe("toolbar creation menus", function () {
		it("should show one creation panel and keep Add to Record separate", function () {
			let newRecord = doc.getElementById("zotero-tb-add");
			let addToRecord = doc.getElementById("zotero-tb-add-to-record");
			let panel = doc.getElementById("zotero-new-record-panel");
			assert.ok(newRecord, "New Record button is missing");
			assert.ok(addToRecord, "Add to Record button is missing");
			assert.ok(panel, "New Record panel is missing");
			assert.equal(newRecord.getAttribute("type"), "button");
			assert.equal(newRecord.getAttribute("aria-haspopup"), "true");
			assert.equal(addToRecord.getAttribute("type"), "menu");
			assert.equal(newRecord.getAttribute("label"), "New Record");
			assert.equal(addToRecord.getAttribute("data-l10n-id"), "toolbar-add-to-record");
			assert.isNotEmpty(addToRecord.getAttribute("label"),
				"Add to Record has no localized label");
			assert.isNull(doc.getElementById("zotero-tb-lookup"),
				"the separate lookup toolbar button is still present");
			assert.isNull(doc.getElementById("zotero-tb-attachment-add"),
				"the old Add Attachment toolbar button is still present");
			assert.isNull(doc.getElementById("zotero-tb-note-add"),
				"the old New Note toolbar button is still present");
			for (let button of [newRecord, addToRecord]) {
				let label = button.querySelector(":scope > .toolbarbutton-text");
				let icon = button.querySelector(":scope > .toolbarbutton-icon");
				assert.ok(label, "toolbar button has no label element");
				assert.notEqual(win.getComputedStyle(label).display, "none",
					"toolbar button label is hidden");
				assert.isAbove(label.getBoundingClientRect().width, 0,
					"toolbar button label has no width");
				assert.equal(win.getComputedStyle(icon).display, "none",
					"toolbar button still shows its icon");
				assert.isAbove(button.getBoundingClientRect().width, 40,
					"toolbar button is still icon-sized");
			}
		});

		it("should render common and more types from the data source", function () {
			zp.renderNewRecordPanel();
			let common = [...doc.querySelectorAll("#zotero-new-record-common .new-record-type")];
			let more = [...doc.querySelectorAll("#zotero-new-record-more .new-record-type")];
			assert.deepEqual(
				common.map(button => button.dataset.type),
				["book", "bookSection", "journalArticle", "newspaperArticle",
					"blogPost", "videoRecording", "webpage", "document"]
			);
			assert.isAbove(more.length, 0, "More types is empty");
			assert.include(more.map(button => button.dataset.type), "conferencePaper");
			for (let button of common) {
				assert.notInclude(more.map(other => other.dataset.type), button.dataset.type,
					`${button.dataset.type} appears in both groups`);
			}
			let all = [...common, ...more].map(button => button.dataset.type);
			assert.equal(new Set(all).size, all.length, "a type appears twice");
			let actions = [...doc.querySelectorAll("#zotero-new-record-panel .new-record-action")];
			assert.lengthOf(actions, 3);
			for (let action of actions) {
				assert.isNotEmpty(action.textContent.trim(), "quick action has no label");
				assert.isNotEmpty(action.dataset.command, "quick action has no command");
			}
		});

		it("should paint an opaque panel surface with its own frame", function () {
			let content = doc.querySelector("#zotero-new-record-panel .new-record-panel");
			assert.ok(content, "New Record panel content is missing");
			let style = win.getComputedStyle(content);
			let background = style.backgroundColor;
			let alpha = background.startsWith("rgba")
				? Number(background.slice(background.lastIndexOf(",") + 1, -1))
				: 1;
			// A translucent surface takes its tone from the striped item list
			// behind it and stops reading as a panel (D78).
			assert.equal(alpha, 1,
				`panel surface is translucent (${background}) and would blend with the item list`);
			assert.equal(style.borderTopStyle, "solid", "panel has no frame");
			assert.notEqual(style.borderTopColor, "rgba(0, 0, 0, 0)",
				"panel frame is transparent");
		});

		it("should open at the identifier field and close with Escape", async function () {
			await zp.collectionsView.selectLibrary(userLibraryID);
			await waitForItemsLoad(win);
			await Zotero.Promise.delay(50);
			let button = doc.getElementById("zotero-tb-add");
			let panel = doc.getElementById("zotero-new-record-panel");
			assert.isFalse(button.disabled, "New Record button is disabled");
			if (panel.state == "open") {
				panel.hidePopup();
			}
			try {
				zp.showNewRecordPanel(button);
				await waitForCallback(
					() => doc.activeElement.id == "zotero-new-record-identifier",
					50,
					20
				);
				assert.equal(panel.state, "open");
				assert.equal(zp.getKeyboardContext(), "menu-popup");
				doc.getElementById("zotero-new-record-identifier").dispatchEvent(
					new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
				);
				await waitForCallback(() => panel.state != "open", 50, 20);
				assert.equal(doc.activeElement.id, "zotero-tb-add");
			}
			finally {
				if (panel.state == "open") {
					panel.hidePopup();
				}
			}
		});

		it("should fit inside the window and keep an adaptive type grid", async function () {
			await zp.collectionsView.selectLibrary(userLibraryID);
			await waitForItemsLoad(win);
			await Zotero.Promise.delay(50);
			let button = doc.getElementById("zotero-tb-add");
			let panel = doc.getElementById("zotero-new-record-panel");
			if (panel.state == "open") {
				panel.hidePopup();
			}
			try {
				zp.showNewRecordPanel(button);
				await waitForCallback(() => panel.state == "open", 50, 20);
				let rect = panel.getBoundingClientRect();
				assert.isAtMost(rect.width, win.innerWidth - 40,
					"the panel is wider than the window");
				assert.isAtMost(rect.height, win.innerHeight - 80,
					"the panel is taller than the window");
				let columns = win.getComputedStyle(
					doc.getElementById("zotero-new-record-common")
				).gridTemplateColumns.split(/\s+/).length;
				assert.isAtLeast(columns, 2);
				assert.isAtMost(columns, 4);
			}
			finally {
				if (panel.state == "open") {
					panel.hidePopup();
				}
			}
		});

		it("should add from the identifier field and close the panel", async function () {
			await zp.collectionsView.selectLibrary(userLibraryID);
			await waitForItemsLoad(win);
			await Zotero.Promise.delay(50);
			let button = doc.getElementById("zotero-tb-add");
			let panel = doc.getElementById("zotero-new-record-panel");
			let input = doc.getElementById("zotero-new-record-identifier");
			let stub = sinon.stub(win.Zotero_Lookup, "addItemsFromIdentifier").resolves([{}]);
			if (panel.state == "open") {
				panel.hidePopup();
			}
			try {
				zp.showNewRecordPanel(button);
				await waitForCallback(() => panel.state == "open", 50, 20);
				input.value = "10.1000/182";
				await zp.addFromNewRecordIdentifier();
				assert.equal(input.value, "");
				assert.notEqual(panel.state, "open");
				assert.isTrue(stub.calledOnce);
			}
			finally {
				stub.restore();
				if (panel.state == "open") {
					panel.hidePopup();
				}
			}
		});

		it("should keep only child actions in Add to Record", function () {
			let popup = doc.querySelector("#zotero-tb-add-to-record > menupopup");
			let ids = [...popup.querySelectorAll("menuitem[data-l10n-id]")]
				.map(element => element.getAttribute("data-l10n-id"));
			assert.sameMembers(ids, [
				"menu-new-item-note",
				"menu-add-child-file-attachment",
				"menu-add-child-linked-file-attachment",
				"menu-add-child-linked-url-attachment",
			]);
			assert.lengthOf(
				popup.querySelectorAll('[data-l10n-id^="menu-add-standalone-"]'),
				0,
				"standalone creation must stay under New Record"
			);
		});

		it("should disable Add to Record without one record or child target", async function () {
			let button = doc.getElementById("zotero-tb-add-to-record");
			let popup = doc.querySelector("#zotero-tb-add-to-record > menupopup");
			button.disabled = true;

			let item = await createDataObject("item");
			await zp.collectionsView.selectLibrary(userLibraryID);
			await waitForItemsLoad(win);
			await zp.selectItems([item.id]);
			await Zotero.Promise.delay(50);
			assert.isFalse(button.disabled, "Add to Record stayed disabled for a record");

			zp.updateAddToRecordMenu({ target: popup }, popup);
			for (let id of [
				"cmd_zotero_newChildNote",
				"cmd_zotero_newChildFileAttachment",
				"cmd_zotero_newChildLinkedFileAttachment",
				"cmd_zotero_newChildURLAttachment",
			]) {
				assert.isFalse(doc.getElementById(id).hasAttribute("disabled"),
					`${id} stayed disabled`);
			}

			let note = await createDataObject("item", { itemType: "note" });
			await zp.selectItems([note.id]);
			await Zotero.Promise.delay(50);
			assert.isTrue(button.disabled, "Add to Record enabled for a standalone note");
			zp.updateAddToRecordMenu({ target: popup }, popup);
			for (let id of [
				"cmd_zotero_newChildNote",
				"cmd_zotero_newChildFileAttachment",
				"cmd_zotero_newChildLinkedFileAttachment",
				"cmd_zotero_newChildURLAttachment",
			]) {
				assert.isTrue(doc.getElementById(id).hasAttribute("disabled"),
					`${id} enabled without a target`);
			}
		});
	});

	describe("#focus()", function () {
		var extraTabID;
		var focusItemID;
		before(async function () {
			var collection = new Zotero.Collection;
			collection.name = "Focus Test";
			await collection.saveTx();
			// Make sure there is a tag
			var item = new Zotero.Item('newspaperArticle');
			item.setCollections([collection.id]);
			await item.setTags(["Tag"]);
			await item.saveTx({
				skipSelect: true
			});
			focusItemID = item.id;
			// A second tab keeps the tabs menu focusable. D30: opening a PDF would hand it to
			// the host viewer and create no tab here, so use an empty tab instead.
			if (win.Zotero_Tabs.numTabs == 1) {
				extraTabID = win.Zotero_Tabs.add({
					type: 'zotero-pane',
					title: 'Focus Test Tab',
					data: {}
				}).id;
				win.Zotero_Tabs.select('zotero-pane');
			}
			await waitForItemsLoad(win);
			await zp.collectionsView.selectLibrary(userLibraryID);
		});
		
		after(function () {
			if (extraTabID) {
				win.Zotero_Tabs.close(extraTabID);
			}
		});

		var tab = new KeyboardEvent('keydown', {
			key: 'Tab',
			shiftKey: false,
			bubbles: true
		});

		var shiftTab = new KeyboardEvent('keydown', {
			key: 'Tab',
			shiftKey: true,
			bubbles: true
		});

		var rightArrow = new KeyboardEvent('keydown', {
			key: 'ArrowRight',
			bubbles: true
		});
		var leftArrow = new KeyboardEvent('keydown', {
			key: 'ArrowLeft',
			bubbles: true
		});

		// Focus sequence for Zotero Pane
		let sequence = [
			"zotero-tb-search-textbox",
			"zotero-tb-search-dropmarker",
			"zotero-tb-add",
			"tag-selector-actions",
			"search-input",
			"tag-selector-item",
			"collection-tree",
			"zotero-collections-search",
			"zotero-tb-collection-add",
			"zotero-tb-tabs-menu"
		];
		beforeEach(async function () {
			// The focus traversal relies on focus/blur events, which only fire when
			// the window is active. It's normally active, but can intermittently lose
			// activation in CI, so try to restore it if needed. (This may not work.)
			if (Services.focus.activeWindow !== win) {
				win.focus();
				await Zotero.Promise.delay(100);
			}

			// Reset collection search field state
			let collectionSearchField = doc.getElementById("zotero-collections-search");
			let collectionSearchButton = doc.getElementById("zotero-tb-collections-search");
			collectionSearchField.classList.remove("visible", "expanding");
			collectionSearchField.setAttribute("disabled", true);
			collectionSearchField.style.visibility = 'hidden';
			collectionSearchField.style.removeProperty('max-width');
			collectionSearchField.value = '';
			collectionSearchButton.style.display = '';
		});

		it("should shift-tab across the zotero pane", async function () {
			// Start from the Advanced Search button (the last focusable element in the
			// search field) so the first shift-tab exercises advanced button -> search field
			let advancedButton = doc.getElementById('zotero-tb-search-advanced-button');
			advancedButton.focus();

			for (let id of sequence) {
				// Set up focus listener before dispatching the event
				// to avoid racing against async focus from setTimeout.
				// Use "focusin" rather than "focus" because the target is a XUL
				// <search-textbox> whose real focus target is an anonymous inner
				// <input>; "focus" does not bubble, so a listener on the outer
				// element would never fire.
				let focusPromise;
				if (id === "zotero-collections-search") {
					focusPromise = waitForDOMEvent(doc.getElementById(id), "focusin");
				}
				// Set up hide observer before the shift-tab that blurs collection-search
				let hidePromise;
				if (id === "zotero-tb-collection-add") {
					let field = doc.getElementById("zotero-collections-search");
					if (field.style.visibility !== 'hidden') {
						hidePromise = waitForDOMAttributes(field, "style",
							() => field.style.visibility === 'hidden');
					}
				}
				doc.activeElement.dispatchEvent(shiftTab);
				if (focusPromise) {
					await focusPromise;
				}
				if (hidePromise) {
					await hidePromise;
				}
				// Some elements don't have id, so use classes to verify they're focused
				if (doc.activeElement.id) {
					assert.equal(doc.activeElement.id, id);
				}
				else {
					let clases = [...doc.activeElement.classList];
					assert.include(clases, id);
				}
			}
			doc.activeElement.dispatchEvent(shiftTab);
			assert.equal(doc.activeElement.className, "tab selected");

			doc.activeElement.dispatchEvent(shiftTab);
			// Toggle Item/Context Pane button
			assert.equal(doc.activeElement.dataset.action, "toggle-pane");
		});

		it("should not trap Tab on the toolbar when the item tree is hidden", async function () {
			await zp.setItemsPaneMessage("No items in this view");
			await Zotero.Promise.delay(50);

			let advanced = doc.getElementById("zotero-tb-search-advanced-button");
			advanced.focus();
			advanced.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));

			assert.isTrue(doc.activeElement.classList.contains("items-tree-message"),
				`Tab landed on ${doc.activeElement.id}/${doc.activeElement.className}`);
			assert.equal(doc.activeElement.tabIndex, 0);

			zp.clearItemsPaneMessage();
			await Zotero.Promise.delay(50);
		});

		it("should activate the empty-message Browse link from the keyboard", async function () {
			await zp.itemsView.setItemsPaneMessage(
				'<p><span class="text-link" data-action="open-browse" tabindex="0">Browse the web</span></p>'
			);
			await Zotero.Promise.delay(50);

			let link = doc.querySelector('.items-tree-message [data-action="open-browse"]');
			assert.ok(link, "no Browse link in the items-pane message");
			assert.equal(link.getAttribute("role"), null,
				"the test HTML only exercises the delegated handler");
			link.focus();

			let stub = sinon.stub(win.Zotero_BrowseTab, "open");
			link.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
			assert.isTrue(stub.calledOnce, "Enter did not open the Browse tab");
			stub.restore();

			zp.clearItemsPaneMessage();
			await Zotero.Promise.delay(50);
		});

		it("should mark a selected row when its virtualized table has focus", async function () {
			let tree = doc.getElementById("collection-tree");
			tree.focus();
			await Zotero.Promise.delay(50);

			let row = tree.querySelector(".row.selected");
			assert.ok(row, "no selected collection row");
			let style = win.getComputedStyle(row);
			assert.equal(style.outlineStyle, "dotted");
			assert.notEqual(style.outlineColor, "transparent");
			assert.notEqual(style.outlineWidth, "0px");
			// The ring uses the selected-row text color, which is the system
			// contrasting color in light, dark and high-contrast schemes.
			assert.equal(style.outlineColor, style.color);

			// Selection remains, but the focus marker goes away when focus leaves the table.
			doc.getElementById("zotero-tb-search-textbox").focus();
			await Zotero.Promise.delay(50);
			style = win.getComputedStyle(row);
			assert.equal(style.outlineStyle, "none");
		});

		it("should tab across the zotero pane", async function () {
			win.Zotero_Tabs.moveFocus("current");
			let reversed = [...sequence].reverse();
			for (let id of reversed) {
				// Set up focus listener before dispatching the event
				// to avoid racing against async focus from setTimeout.
				// See the shift-tab test above for why this listens on "focusin"
				// rather than "focus".
				let focusPromise;
				if (id === "zotero-collections-search") {
					focusPromise = waitForDOMEvent(doc.getElementById(id), "focusin");
				}
				doc.activeElement.dispatchEvent(tab);
				if (focusPromise) {
					await focusPromise;
				}
				// Some elements don't have id, so use classes to verify they're focused
				if (doc.activeElement.id) {
					assert.equal(doc.activeElement.id, id);
				}
				else {
					let clases = [...doc.activeElement.classList];
					assert.include(clases, id);
				}
			}
			// Tab from the search field to the Advanced Search button at the end of the field
			doc.activeElement.dispatchEvent(tab);
			assert.equal(doc.activeElement.id, "zotero-tb-search-advanced-button");
			let style = win.getComputedStyle(doc.activeElement);
			assert.notEqual(style.boxShadow, "none", "the focused control has no focus ring");
		});

		it("should navigate toolbarbuttons with arrows", async function () {
			await zp.selectItems([focusItemID]);
			await Zotero.Promise.delay(50);
			let addItem = doc.getElementById('zotero-tb-add');
			addItem.focus();
			
			doc.activeElement.dispatchEvent(rightArrow);
			assert.equal(doc.activeElement.id, "zotero-tb-add-to-record");

			doc.activeElement.dispatchEvent(leftArrow);
			assert.equal(doc.activeElement.id, "zotero-tb-add");
		});
	});
	
	describe("#addAttachmentFromDialog()", function () {
		it("should set an automatic title on the first file attachment of each supported type", async function () {
			let parentItem = await createDataObject('item');
			
			// Add a link attachment, which won't affect renaming
			await Zotero.Attachments.linkFromURL({
				url: 'https://example.com/',
				parentItemID: parentItem.id,
			});
			
			// Add a PDF attachment, which will get a default title
			let file = getTestDataDirectory();
			file.append('test.pdf');
			let [pdfAttachment1] = await zp.addAttachmentFromDialog(false, parentItem.id, [file.path]);
			assert.equal(parentItem.getAttachments().length, 2);
			assert.equal(pdfAttachment1.getField('title'), Zotero.getString('file-type-pdf'));
			
			// Add a second, which will get a title based on its filename
			let [pdfAttachment2] = await zp.addAttachmentFromDialog(false, parentItem.id, [file.path]);
			assert.equal(parentItem.getAttachments().length, 3);
			assert.equal(pdfAttachment2.getField('title'), 'test');
			
			// Add an EPUB attachment, which will get a default title
			file = getTestDataDirectory();
			file.append('stub.epub');
			let [epubAttachment] = await zp.addAttachmentFromDialog(false, parentItem.id, [file.path]);
			assert.equal(parentItem.getAttachments().length, 4);
			assert.equal(epubAttachment.getField('title'), Zotero.getString('file-type-ebook'));
		});
		
		it("shouldn't set type-based titles when multiple attachments of the same type are added at once", async function () {
			let parentItem = await createDataObject('item');

			// Add two PDF attachments at once, which will get titles based on their filenames
			let file = getTestDataDirectory();
			file.append('test.pdf');
			let [pdfAttachment1, pdfAttachment2] = await zp.addAttachmentFromDialog(false, parentItem.id, [file.path, file.path]);
			assert.equal(parentItem.getAttachments().length, 2);
			assert.equal(pdfAttachment1.getField('title'), 'test');
			assert.equal(pdfAttachment2.getField('title'), 'test');

			// Add an EPUB attachment, which will get a default title
			file = getTestDataDirectory();
			file.append('stub.epub');
			let [epubAttachment] = await zp.addAttachmentFromDialog(false, parentItem.id, [file.path]);
			assert.equal(parentItem.getAttachments().length, 3);
			assert.equal(epubAttachment.getField('title'), Zotero.getString('file-type-ebook'));
		});
		
		it("should select added file attachment", async function () {
			let parentItem = await createDataObject('item');
			
			let file = getTestDataDirectory();
			file.append('test.pdf');
			let [pdfAttachment1] = await zp.addAttachmentFromDialog(false, parentItem.id, [file.path]);

			let parentItemIndex = zp.itemsView.getRowIndexByID(parentItem.id);
			assert.equal(zp.itemsView.selection.focused, parentItemIndex + 1);
			let selected = zp.itemsView.getSelectedItems()[0];
			assert.equal(selected.id, pdfAttachment1.id);
		});

		describe("Linked file renaming", function () {
			before(() => {
				Zotero.Prefs.set('autoRenameFiles.linked', true);
			});

			after(() => {
				Zotero.Prefs.clear('autoRenameFiles.linked');
			});

			it("should only rename and change the title of the first PDF attachment", async function () {
				let testFile = getTestDataDirectory();
				testFile.append('test.pdf');

				let tempDir = await getTempDirectory();
				let copy1 = PathUtils.join(tempDir, 'copy1.pdf');
				let copy2 = PathUtils.join(tempDir, 'copy2.pdf');

				await IOUtils.copy(testFile.path, copy1);
				await IOUtils.copy(testFile.path, copy2);

				let parentItem = await createDataObject('item', { title: 'Foo' });

				let [attachment1] = await zp.addAttachmentFromDialog(false, parentItem.id, [copy1]);
				assert.equal(attachment1.getField('title'), Zotero.getString('file-type-pdf'));
				assert.equal(attachment1.attachmentFilename, 'Foo.pdf');

				let [attachment2] = await zp.addAttachmentFromDialog(false, parentItem.id, [copy2]);
				assert.equal(attachment2.getField('title'), 'copy2');
				assert.equal(attachment2.attachmentFilename, 'copy2.pdf');
			});
		});
	});

	describe("#createParentItemsFromSelected()", function () {
		async function createParent() {
			let parent;
			let dialogPromise = waitForDialog(async (win) => {
				parent = await createDataObject('item', { title: 'Book Title' });
				win.arguments[0].dataOut = { parent };
				win.close();
			}, false, 'chrome://zotero/content/createParentDialog.xhtml');
			let createParentPromise = zp.createParentItemsFromSelected();
			await dialogPromise;
			await createParentPromise;
			return parent;
		}
		
		it("should rename the attachment and set an automatic title", async function () {
			let attachment = await importPDFAttachment({
				title: 'Attachment title',
			});
			assert.equal(attachment.attachmentFilename, 'test.pdf');
			
			let parent = await createParent();
			assert.equal(attachment.parentItem, parent);
			assert.equal(attachment.attachmentFilename, 'Book Title.pdf');
			assert.equal(attachment.getField('title'), Zotero.getString('file-type-pdf'));
		});

		it("shouldn't rename or change the title of an attachment with a disabled type", async function () {
			Zotero.Prefs.set('autoRenameFiles.fileTypes', 'x-nonexistent/type');

			let file = getTestDataDirectory();
			file.append('test.pdf');
			let attachment = await Zotero.Attachments.linkFromFile({
				file,
				title: 'Attachment title'
			});
			assert.equal(attachment.attachmentFilename, 'test.pdf');

			let parent = await createParent();
			assert.equal(attachment.parentItem, parent);
			assert.equal(attachment.attachmentFilename, 'test.pdf');
			assert.equal(attachment.getField('title'), 'Attachment title');

			Zotero.Prefs.clear('autoRenameFiles.fileTypes');
		});

		it("shouldn't rename a linked attachment or set an automatic title when linked file renaming disabled", async function () {
			Zotero.Prefs.set('autoRenameFiles.linked', false);
			
			let file = getTestDataDirectory();
			file.append('test.pdf');
			let attachment = await Zotero.Attachments.linkFromFile({
				file,
				title: 'Attachment title'
			});
			assert.equal(attachment.attachmentFilename, 'test.pdf');

			let parent = await createParent();
			assert.equal(attachment.parentItem, parent);
			assert.equal(attachment.attachmentFilename, 'test.pdf');
			assert.equal(attachment.getField('title'), 'Attachment title');
			
			Zotero.Prefs.clear('autoRenameFiles.linked');
		});
	});
	describe("#changeParentItem", function () {
		it("should update the parent of selected items", async function () {
			// One item has 2 children and the other one - none
			let oldParent = await createDataObject('item');
			let newParent = await createDataObject('item');
			var attachment = await importPDFAttachment(oldParent);
			var note = await createDataObject('item', { itemType: 'note', parentID: oldParent.id });
			// Select child items
			await zp.selectItems([attachment.id, note.id]);
			// Open the dialog to select new parent and wait for it to load
			waitForWindow('chrome://zotero/content/selectItemsDialog.xhtml', async (selectWin) => {
				do {
					await Zotero.Promise.delay(50);
				}
				while (!selectWin.loaded);
				console.log(selectWin);
				await selectWin.itemsView.waitForLoad();
				// select item and accept the dialog
				await selectWin.itemsView.selectItem(newParent.id);
				selectWin.document.querySelector('dialog').acceptDialog();
			});
			let modified = waitForItemEvent('modify');
			zp.changeParentItem();

			await modified;
			// Make sure the new parent now has the note and attachment
			assert.include(newParent.getNotes(), note.id);
			assert.include(newParent.getAttachments(), attachment.id);
			// And the old parent does not
			assert.notInclude(oldParent.getNotes(), note.id);
			assert.notInclude(oldParent.getAttachments(), attachment.id);
		});

		it("should allow converting attachments to standalone when applicable", async function () {
			let collection = await createDataObject('collection');
			let parent = await createDataObject('item', { collections: [collection.id] });
			var attachment = await importPDFAttachment(parent);
			// Select child item
			await zp.selectItems([attachment.id]);
			// Open the dialog to select new parent and wait for it to load
			waitForWindow('chrome://zotero/content/selectItemsDialog.xhtml', async (selectWin) => {
				do {
					await Zotero.Promise.delay(50);
				}
				while (!selectWin.loaded);
				await selectWin.itemsView.waitForLoad();
				// Button to make attachment standalone should be visible
				let moveToStandaloneBtn = selectWin.document.querySelector("dialog button[dlgtype=extra1]");
				assert.isFalse(moveToStandaloneBtn.hidden);
				moveToStandaloneBtn.click();
			});
			let modified = waitForItemEvent('modify');
			zp.changeParentItem();

			await modified;

			// The attachment should have no parent item
			assert.isFalse(attachment.parentID);
			// Attachment should belong to the same collection as parent item
			assert.equal(attachment.getCollections()[0], collection.id);
		});
	});

	describe("#copyCollection", function () {
		it("should copy collection within the same library", async function () {
			let collectionParent = await createDataObject('collection');
			let collectionChild = await createDataObject('collection', { parentID: collectionParent.id });
			let collectionDestination = await createDataObject('collection');

			let itemOne = await createDataObject('item', { collections: [collectionParent.id] });
			let itemTwo = await createDataObject('item', { collections: [collectionChild.id] });

			await zp.collectionsView.selectByID("C" + collectionParent.id);

			await zp.copyCollection(collectionDestination);
			await waitForNotifierEvent("add", "collection");

			// Newly created collections have the same names as the original ones
			let collectionNames = collectionDestination.getDescendents(false, 'collection').map(col => col.name);
			assert.sameMembers(collectionNames, [collectionParent.name, collectionChild.name]);

			// Newly created collections contain the same items
			let items = collectionDestination.getDescendents(false, 'item').map(item => item.id);
			assert.sameMembers(items, [itemOne.id, itemTwo.id]);
		});

		it("should duplicate top-level collection", async function () {
			let collection = await createDataObject('collection');
			let mylibrary = Zotero.Libraries.get(collection.libraryID);

			let itemOne = await createDataObject('item', { collections: [collection.id] });

			await zp.collectionsView.selectByID("C" + collection.id);

			await zp.copyCollection(mylibrary);
			await waitForNotifierEvent("add", "collection");

			// Find the duplicated collection and make sure it exists
			let topLevelCollections = Zotero.Collections.getByLibrary(mylibrary.id);
			let newCollection = topLevelCollections.find(col => col.name == collection.name && collection.id !== col.id);
			assert.exists(newCollection);

			// Newly created collection contain the same item
			let items = newCollection.getDescendents(false, 'item').map(item => item.id);
			assert.sameMembers(items, [itemOne.id]);
		});

		it("should copy collection between libraries", async function () {
			let groupDestination = await createGroup();
			let groupCollection = await createDataObject('collection', { libraryID: groupDestination.libraryID });

			let collectionParent = await createDataObject('collection');
			let collectionChild = await createDataObject('collection', { parentID: collectionParent.id });

			let itemOne = await createDataObject('item', { collections: [collectionParent.id] });
			let itemTwo = await createDataObject('item', { collections: [collectionChild.id] });

			await zp.collectionsView.selectByID("C" + collectionParent.id);

			await zp.copyCollection(groupCollection);

			await waitForNotifierEvent("add", "collection");

			// Newly created collections have the same names as the original ones
			let collectionNames = groupCollection.getDescendents(false, 'collection').map(col => col.name);
			assert.sameMembers(collectionNames, [collectionParent.name, collectionChild.name]);

			// Newly created collections also have copies of items
			let items = groupCollection.getDescendents(false, 'item').map(item => Zotero.Items.get(item.id).getDisplayTitle());
			assert.sameMembers(items, [itemOne.getDisplayTitle(), itemTwo.getDisplayTitle()]);
		});

		it("should not allow copying between libraries if there is a linked collection", async function () {
			let groupDestination = await createGroup();
			let groupCollection = await createDataObject('collection', { libraryID: groupDestination.libraryID });

			let collection = await createDataObject('collection');
			let collectionChild = await createDataObject('collection', { parentID: collection.id });

			await zp.collectionsView.selectByID("C" + collectionChild.id);

			await zp.copyCollection(groupCollection);

			await waitForNotifierEvent("add", "collection");

			// Collection has been copies
			let groupCollections = groupCollection.getDescendents(false, 'collection');
			let newCollectionID = groupCollections.find(col => col.name == collectionChild.name).id;
			let newCollection = Zotero.Collections.get(newCollectionID);
			assert.exists(newCollection);

			// Right click on the selected collection
			await zp.collectionsView.selectByID("C" + collectionChild.id);
			zp.buildCopyCollectionMenu({});

			// Delay for menus to get disabled
			await Zotero.Promise.delay();
			let groupMenu = doc.querySelector(`#zotero-copy-collection-popup menu[value="L${groupDestination.libraryID}"]`);
			// Menu of the library with linked collection should be disabled
			assert.equal(groupMenu.disabled, true);

			// Right click on the parent of the copies collection
			await zp.collectionsView.selectByID("C" + collection.id);
			zp.buildCopyCollectionMenu({});
			// Delay for menus to get disabled
			await Zotero.Promise.delay();
			groupMenu = doc.querySelector(`#zotero-copy-collection-popup menu[value="L${groupDestination.libraryID}"]`);
			// Menu of the library with linked sub-collection should be disabled
			assert.equal(groupMenu.disabled, true);
		});

		it("should copy subcollection to library root", async function () {
			let collectionParent = await createDataObject('collection');
			let collectionChild = await createDataObject('collection', { parentID: collectionParent.id });
			let libraryDestination = Zotero.Libraries.get(collectionChild.libraryID);

			let item = await createDataObject('item', { collections: [collectionChild.id] });

			await zp.collectionsView.selectByID("C" + collectionChild.id);

			await zp.copyCollection(libraryDestination);
			let data = await waitForNotifierEvent("add", "collection");
			let collectionID = data.ids[0];
			let newCollection = Zotero.Collections.get(collectionID);

			// Copied collection has the same name as the original
			assert.equal(newCollection.name, collectionChild.name);
			// Copied collections contain the same item
			let items = newCollection.getDescendents(false, 'item').map(item => item.id);
			assert.sameMembers(items, [item.id]);
			// Copied collection is a top-level collection
			assert.notOk(newCollection.parentID);
		});
	});
	describe("#moveCollection", function () {
		it("should move collection into another collection of the same library", async function () {
			let collection = await createDataObject('collection');
			let collectionDestination = await createDataObject('collection');

			await zp.collectionsView.selectByID("C" + collection.id);

			let promise = waitForNotifierEvent("modify", "collection");
			await zp.moveCollection(collectionDestination);
			await promise;

			// Collection was moved into destination collection
			let collectionChildIDs = collectionDestination.getDescendents(false, 'collection').map(col => col.id);
			assert.sameMembers(collectionChildIDs, [collection.id]);
		});
		it("should make collection a top-level collection", async function () {
			let collectionParent = await createDataObject('collection');
			let collectionChild = await createDataObject('collection', { parentID: collectionParent.id });
			let library = Zotero.Libraries.get(collectionChild.libraryID);

			await zp.collectionsView.selectByID("C" + collectionChild.id);

			let promise = waitForNotifierEvent("modify", "collection");
			await zp.moveCollection(library);
			await promise;

			// Child collection was pulled from under its parent to become a top-level collection
			let topLevelCollections = Zotero.Collections.getByLibrary(library.id);
			assert.includeMembers(topLevelCollections, [collectionChild]);
		});
	});


	describe("Multi-Collection Selection", function () {
		afterEach(async function () {
			Zotero.Prefs.clear('recursiveCollections');
			await selectLibrary(win);
		});

		async function selectMultipleCollections(collections) {
			let cv = zp.collectionsView;
			// Select the first collection
			await cv.selectByID("C" + collections[0].id);
			await waitForItemsLoad(win);
			// Toggle-select additional collections
			for (let i = 1; i < collections.length; i++) {
				let row = cv.getRowIndexByID("C" + collections[i].id);
				cv.selection.toggleSelect(row);
			}
			// Wait for the items view to reload with the combined set. The
			// selection-triggered call is queued ahead of this one in Zotero.serial,
			// and this one no-ops once the view matches the selection.
			await zp.onCollectionSelected();
			await zp.itemsView.waitForLoad();
		}

		describe("Uncombinable selections", function () {
			it("should keep only the focused row when Recently Read and a collection are selected together", async function () {
				let collection = await createDataObject('collection');
				let cv = zp.collectionsView;
				// Show and select Recently Read
				await zp.setVirtual(Zotero.Libraries.userLibraryID, 'recentlyRead', true, true);
				await waitForItemsLoad(win);
				// Toggle-select the collection, forming an uncombinable two-row selection
				cv.selection.toggleSelect(cv.getRowIndexByID("C" + collection.id));
				await zp.onCollectionSelected();

				// The selection should have been reduced to the focused (collection) row
				assert.equal(cv.selection.count, 1);
				let rows = zp.getCollectionTreeRows();
				assert.lengthOf(rows, 1);
				assert.isTrue(rows[0].isCollection());

				await zp.setVirtual(Zotero.Libraries.userLibraryID, 'recentlyRead', false);
			});

			it("should keep only the focused row when a library and a collection are selected together", async function () {
				let collection = await createDataObject('collection');
				let cv = zp.collectionsView;
				// Select the library root, then toggle-select a collection within it
				await cv.selectByID("L" + Zotero.Libraries.userLibraryID);
				await waitForItemsLoad(win);
				cv.selection.toggleSelect(cv.getRowIndexByID("C" + collection.id));
				await zp.onCollectionSelected();

				// The selection should have been reduced to the focused (collection) row
				assert.equal(cv.selection.count, 1);
				let rows = zp.getCollectionTreeRows();
				assert.lengthOf(rows, 1);
				assert.isTrue(rows[0].isCollection());
			});
		});

		describe("Combinable special views", function () {
			it("should combine Recently Read across libraries without reducing the selection", async function () {
				let userLibraryID = Zotero.Libraries.userLibraryID;
				let groupLibraryID = (await createGroup()).libraryID;
				let cv = zp.collectionsView;

				// Seed a recently-read item in each library
				let userItem = await createDataObject('item', { libraryID: userLibraryID });
				let userAttachment = await importPDFAttachment(userItem);
				userAttachment.attachmentLastRead = Math.round(Date.now() / 1000);
				await userAttachment.saveTx();
				let groupItem = await createDataObject('item', { libraryID: groupLibraryID });
				let groupAttachment = await importPDFAttachment(groupItem);
				groupAttachment.attachmentLastRead = Math.round(Date.now() / 1000);
				await groupAttachment.saveTx();

				// Show Recently Read in both libraries, then select both rows
				await zp.setVirtual(userLibraryID, 'recentlyRead', true, false);
				await zp.setVirtual(groupLibraryID, 'recentlyRead', true, false);
				await cv.selectByID('Y' + userLibraryID);
				await waitForItemsLoad(win);
				cv.selection.toggleSelect(cv.getRowIndexByID('Y' + groupLibraryID));
				await zp.onCollectionSelected();
				await zp.itemsView.waitForLoad();

				// Both Recently Read rows should remain selected
				assert.equal(cv.selection.count, 2);
				let rows = zp.getCollectionTreeRows();
				assert.lengthOf(rows, 2);
				assert.isTrue(rows.every(r => r.isRecentlyRead()));

				// The items list should show the recently-read item from each library
				assert.isNumber(zp.itemsView.getRowIndexByID(userItem.id));
				assert.isNumber(zp.itemsView.getRowIndexByID(groupItem.id));

				await zp.setVirtual(userLibraryID, 'recentlyRead', false);
				await zp.setVirtual(groupLibraryID, 'recentlyRead', false);
				Zotero.Items._lastReadCutoffs.clear();
			});
		});

		describe("Select All (Cmd/Ctrl-A)", function () {
			// Cmd/Ctrl-A is wired to _handleSelectAll() in the tree's keydown handler;
			// the tests call it directly so they can await its (sometimes async) work.

			it("should select all library roots when a library is selected", async function () {
				let group = await createGroup();
				let cv = zp.collectionsView;
				await cv.selectByID("L" + Zotero.Libraries.userLibraryID);
				await waitForItemsLoad(win);

				await cv._handleSelectAll();
				await zp.onCollectionSelected();
				await zp.itemsView.waitForLoad();

				let rows = zp.getCollectionTreeRows();
				assert.isAbove(rows.length, 1, "More than one row should be selected");
				assert.isTrue(rows.every(r => r.isLibrary(true)), "Every selected row should be a library root");
				let libraryIDs = rows.map(r => r.ref.libraryID);
				assert.include(libraryIDs, Zotero.Libraries.userLibraryID);
				assert.include(libraryIDs, group.libraryID);

				await group.eraseTx();
			});

			it("should select collections sharing a parent with any selected collection", async function () {
				let cv = zp.collectionsView;
				// Two parents with their own children. Selecting one child from each
				// should expand to all children of both parents -- but not deeper
				// (a subcollection) and not other libraries.
				let parentA = await createDataObject('collection');
				let a1 = await createDataObject('collection', { parentID: parentA.id });
				let a2 = await createDataObject('collection', { parentID: parentA.id });
				let parentB = await createDataObject('collection');
				let b1 = await createDataObject('collection', { parentID: parentB.id });
				let b2 = await createDataObject('collection', { parentID: parentB.id });
				let sub = await createDataObject('collection', { parentID: a1.id });
				let group = await createGroup();
				let other = await createDataObject('collection', { libraryID: group.libraryID });

				// Make the subcollection and the other library's collection visible rows
				// so their exclusion is actually exercised, not just an absence of rows
				await cv.expandToCollection(sub.id);
				await cv.expandToCollection(b1.id);
				await cv.expandLibrary(group.libraryID);
				await cv.selectByID("C" + a1.id);
				await waitForItemsLoad(win);
				cv.selection.toggleSelect(cv.getRowIndexByID("C" + b1.id));
				await zp.onCollectionSelected();

				await cv._handleSelectAll();
				await zp.onCollectionSelected();
				await zp.itemsView.waitForLoad();

				let rows = zp.getCollectionTreeRows();
				assert.isTrue(rows.every(r => r.isCollection()), "Every selected row should be a collection");
				assert.sameMembers(rows.map(r => r.ref), [a1, a2, b1, b2]);

				await group.eraseTx();
			});

			it("should select Recently Read in all libraries", async function () {
				let userLibraryID = Zotero.Libraries.userLibraryID;
				let groupLibraryID = (await createGroup()).libraryID;
				let cv = zp.collectionsView;

				await zp.setVirtual(userLibraryID, 'recentlyRead', true, false);
				await zp.setVirtual(groupLibraryID, 'recentlyRead', true, false);
				// Collapse the group so its Recently Read row isn't in the tree -- Select
				// All must expand it to reach Recently Read in every library. Do this
				// before selecting, since collapseLibrary() selects the collapsed library.
				cv.collapseLibrary(groupLibraryID);
				assert.isFalse(cv.getRowIndexByID('Y' + groupLibraryID),
					"Group Recently Read should be hidden before Select All");
				await cv.selectByID('Y' + userLibraryID);
				await waitForItemsLoad(win);

				await cv._handleSelectAll();
				await zp.onCollectionSelected();
				await zp.itemsView.waitForLoad();

				let rows = zp.getCollectionTreeRows();
				assert.isTrue(rows.every(r => r.isRecentlyRead()), "Every selected row should be Recently Read");
				let libraryIDs = rows.map(r => r.ref.libraryID);
				assert.include(libraryIDs, userLibraryID);
				assert.include(libraryIDs, groupLibraryID);

				await zp.setVirtual(userLibraryID, 'recentlyRead', false);
				await zp.setVirtual(groupLibraryID, 'recentlyRead', false);
			});

			it("should leave a saved-search selection untouched", async function () {
				let cv = zp.collectionsView;
				// Saved searches combine fine, so this is a valid manual multi-selection,
				// but Select All has no useful expansion for them and must not change it
				let s1 = await createDataObject('search');
				let s2 = await createDataObject('search');
				let s3 = await createDataObject('search');
				await createDataObject('search');
				await cv.selectByID("S" + s1.id);
				await waitForItemsLoad(win);
				cv.selection.toggleSelect(cv.getRowIndexByID("S" + s2.id));
				cv.selection.toggleSelect(cv.getRowIndexByID("S" + s3.id));
				await zp.onCollectionSelected();
				assert.equal(cv.selection.count, 3);

				await cv._handleSelectAll();
				await zp.onCollectionSelected();

				assert.equal(cv.selection.count, 3, "Select All should not add the fourth search");
				let rows = zp.getCollectionTreeRows();
				assert.sameMembers(rows.map(r => r.ref), [s1, s2, s3]);
			});
		});

		describe("Items display", function () {
			it("should show items from multiple selected collections", async function () {
				let collection1 = await createDataObject('collection');
				let collection2 = await createDataObject('collection');
				let item1 = await createDataObject('item', { collections: [collection1.id] });
				let item2 = await createDataObject('item', { collections: [collection2.id] });

				await selectMultipleCollections([collection1, collection2]);

				let itemsView = zp.itemsView;
				assert.ok(itemsView.getRowIndexByID(item1.id) !== false, "Item from first collection should be shown");
				assert.ok(itemsView.getRowIndexByID(item2.id) !== false, "Item from second collection should be shown");
			});

			it("should show items from subcollections with recursiveCollections", async function () {
				Zotero.Prefs.set('recursiveCollections', true);

				let collection1 = await createDataObject('collection');
				let subCollection1 = await createDataObject('collection', { parentID: collection1.id });
				let collection2 = await createDataObject('collection');
				let subCollection2 = await createDataObject('collection', { parentID: collection2.id });

				let item1 = await createDataObject('item', { collections: [subCollection1.id] });
				let item2 = await createDataObject('item', { collections: [subCollection2.id] });
				let item3 = await createDataObject('item', { collections: [collection1.id] });

				await selectMultipleCollections([collection1, collection2]);

				let itemsView = zp.itemsView;
				assert.ok(itemsView.getRowIndexByID(item1.id) !== false,
					"Item from subcollection of first collection should be shown");
				assert.ok(itemsView.getRowIndexByID(item2.id) !== false,
					"Item from subcollection of second collection should be shown");
				assert.ok(itemsView.getRowIndexByID(item3.id) !== false,
					"Item directly in first collection should be shown");
			});

			it("should not duplicate items that exist in both selected collections", async function () {
				let collection1 = await createDataObject('collection');
				let collection2 = await createDataObject('collection');
				let item = await createDataObject('item', { collections: [collection1.id, collection2.id] });

				await selectMultipleCollections([collection1, collection2]);

				let itemsView = zp.itemsView;
				// Count how many times the item appears. Compare the row's ref object
				// rather than its id: a section header's ref is the library, whose id can
				// collide with an item id in a fresh database.
				let count = 0;
				for (let i = 0; i < itemsView.rowCount; i++) {
					if (itemsView.getRow(i).ref === item) {
						count++;
					}
				}
				assert.equal(count, 1, "Item in both collections should appear only once");
			});
			
			it("should group items by library for a cross-library selection", async function () {
				let group = await createGroup();
				let collection1 = await createDataObject('collection');
				let collection2 = await createDataObject('collection', { libraryID: group.libraryID });
				await createDataObject('item', { collections: [collection1.id] });
				await createDataObject('item', { libraryID: group.libraryID, collections: [collection2.id] });

				await zp.collectionsView.expandLibrary(group.libraryID);
				await selectMultipleCollections([collection1, collection2]);

				// The detailed grouping behavior (ordering, header heights, gating) is
				// covered in collectionViewItemTreeTest; here just confirm that a
				// cross-library selection produces a library-grouped view
				assert.isNumber(zp.itemsView.getRowIndexByID("L" + Zotero.Libraries.userLibraryID),
					"Cross-library selection should show a library header");

				await selectLibrary(win);
				await group.eraseTx();
			});
		});

		describe("#newItem()", function () {
			it("should add a new item to all selected collections", async function () {
				let collection1 = await createDataObject('collection');
				let collection2 = await createDataObject('collection');

				await selectMultipleCollections([collection1, collection2]);

				let item = await zp.newItem(Zotero.ItemTypes.getID('book'), {}, null, true);

				assert.isTrue(item.inCollection(collection1.id),
					"New item should be in first selected collection");
				assert.isTrue(item.inCollection(collection2.id),
					"New item should be in second selected collection");
			});
		});

		describe("#duplicateSelectedItem()", function () {
			it("should add duplicate to the subset of selected collections the original belongs to", async function () {
				let collection1 = await createDataObject('collection');
				let collection2 = await createDataObject('collection');
				let collection3 = await createDataObject('collection');
				// Item is in collections 1 and 3, not 2
				let item = await createDataObject('item', { collections: [collection1.id, collection3.id] });

				// Select collection1, which contains the item
				await select(win, collection1);
				await zp.itemsView.selectItem(item.id);

				// Temporarily override getCollectionTreeRows to simulate multi-collection selection
				let cv = zp.collectionsView;
				let origGetRows = zp.getCollectionTreeRows;
				let row1 = cv.getRowIndexByID("C" + collection1.id);
				let row2 = cv.getRowIndexByID("C" + collection2.id);
				let row3 = cv.getRowIndexByID("C" + collection3.id);
				zp.getCollectionTreeRows = function () {
					return [row1, row2, row3].map(index => cv.getRow(index));
				};

				try {
					let duplicate = await zp.duplicateSelectedItem();

					// Duplicate should be in collections 1 and 3 (selected + original is there)
					// but not in collection 2 (selected but original isn't there)
					assert.isTrue(duplicate.inCollection(collection1.id),
						"Duplicate should be in collection 1 (selected and original exists)");
					assert.isFalse(duplicate.inCollection(collection2.id),
						"Duplicate should not be in collection 2 (selected but original doesn't exist)");
					assert.isTrue(duplicate.inCollection(collection3.id),
						"Duplicate should be in collection 3 (selected and original exists)");
				}
				finally {
					zp.getCollectionTreeRows = origGetRows;
				}
			});
		});

		describe("#deleteSelectedCollection()", function () {
			it("should move all selected collections to trash", async function () {
				let collection1 = await createDataObject('collection');
				let collection2 = await createDataObject('collection');

				await selectMultipleCollections([collection1, collection2]);

				let promise = waitForDialog();
				await zp.deleteSelectedCollection();
				await promise;

				assert.isTrue(collection1.deleted,
					"First collection should be in trash");
				assert.isTrue(collection2.deleted,
					"Second collection should be in trash");
			});
		});
	});

	describe("Quick search", function () {
		var origWidth, origHeight;

		before(function () {
			origWidth = win.outerWidth;
			origHeight = win.outerHeight;
		});

		after(function () {
			win.resizeTo(origWidth, origHeight);
		});

		it("should keep the Advanced Search button within the items pane when the items pane is squeezed", async function () {
			await selectLibrary(win);
			// Narrow enough that the items pane (and its toolbar) is squeezed, but still wide
			// enough to stay in standard (non-stacked) layout. With the collections pane and a
			// wide item pane, this leaves the search field too narrow to reach its full width.
			win.resizeTo(1000, 800);
			await waitForCallback(() => win.innerWidth <= 1010, 10, 20);

			let container = doc.getElementById('zotero-items-pane-container');
			let search = doc.getElementById('zotero-tb-search');
			let advButton = search.querySelector('#zotero-tb-search-advanced-button');
			assert.ok(advButton, "Advanced Search button exists");

			// Precondition: the field is squeezed below its max width, so the wrapper would
			// overflow and push the trailing button out if it weren't allowed to shrink
			assert.isBelow(search.getBoundingClientRect().width, 300,
				"search field is squeezed below its full width");
			// The button must stay within the items pane rather than overflowing under the item pane
			assert.isAtMost(advButton.getBoundingClientRect().right, container.getBoundingClientRect().right,
				"Advanced Search button's right edge is within the items pane");
		});
	});
	describe("Locate menu", function () {
		it("should offer PubMed and PubMed Central only in the toolbar menu", async function () {
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			item.setField('PMID', '12345678');
			item.setField('PMCID', '7654321');
			await item.saveTx();
			await importFileAttachment('test.pdf', { parentID: item.id });
			await zp.selectItem(item.id);
			await Zotero.Promise.delay(200);

			let toolbarMenu = doc.createElement('menupopup');
			doc.documentElement.append(toolbarMenu);
			let contextMenu = doc.createElement('menupopup');
			doc.documentElement.append(contextMenu);

			try {
				await win.Zotero_LocateMenu.buildLocateMenu(toolbarMenu, {});
				let entries = [...toolbarMenu.querySelectorAll(
					'menuitem[data-l10n-id="locate-view-on-service"]'
				)];
				assert.lengthOf(entries, 2);
				assert.sameMembers(
					entries.map(entry => entry.getAttribute('label')),
					["View on PubMed", "View on PubMed Central"]
				);

				let urls = [];
				let loadURI = sinon.stub(win.ZoteroPane_Local, 'loadURI').callsFake(uris => {
					urls.push(...uris);
				});
				try {
					for (let entry of entries) {
						entry.dispatchEvent(new win.Event('command'));
					}
				}
				finally {
					loadURI.restore();
				}
				assert.sameMembers(urls, [
					"https://pubmed.ncbi.nlm.nih.gov/12345678/",
					"https://pmc.ncbi.nlm.nih.gov/articles/PMC7654321/",
				]);

				await win.Zotero_LocateMenu.buildContextMenu(contextMenu, true);
				assert.lengthOf(
					contextMenu.querySelectorAll(
						'menuitem[data-l10n-id="locate-view-on-service"]'
					),
					0,
					"PubMed entries must stay out of the context menu"
				);
			}
			finally {
				toolbarMenu.remove();
				contextMenu.remove();
				try {
					await item.eraseTx();
				}
				catch (e) {
					// The test item may already be detached by the menu fixture.
				}
			}
		});
		it("should render toolbar locate commands from stable rows", async function () {
			let item = await createDataObject('item', { itemType: 'journalArticle' });
			item.setField('DOI', '10.1234/locate');
			item.setField('url', 'https://example.com/locate');
			item.setField('PMID', '12345678');
			item.setField('PMCID', '7654321');
			await item.saveTx();
			await zp.selectItem(item.id);
			await Zotero.Promise.delay(200);

			let menu = doc.createElement('menupopup');
			doc.documentElement.append(menu);
			try {
				await win.Zotero_LocateMenu.buildLocateMenu(menu);
				let commands = [...menu.querySelectorAll('[data-locate-command]')]
					.map(entry => entry.getAttribute('data-locate-command'));
				assert.deepEqual(commands, [
					"locate.openFile",
					"locate.viewOnline",
					"locate.pubmed",
					"locate.pmc",
					"locate.libraryLookup",
				]);
				assert.lengthOf(
					menu.querySelectorAll('[data-l10n-id="item-menu-viewAttachment"]'),
					0,
					"the retired in-app view command is absent"
				);

				let online = menu.querySelector('[data-locate-command="locate.viewOnline"]');
				assert.equal(online.getAttribute('label'), Zotero.getString("locate.online.label"));

				let urls = [];
				let loadURI = sinon.stub(win.ZoteroPane_Local, 'loadURI').callsFake(uris => {
					urls.push(...uris);
				});
				try {
					online.dispatchEvent(new win.Event('command'));
				}
				finally {
					loadURI.restore();
				}
				assert.sameMembers(urls, ['https://example.com/locate']);
			}
			finally {
				menu.remove();
				await item.eraseTx();
			}
		});
	});

	describe("Menu stability", function () {
		let globalMenuIDs = [
			"menu_newItem", "menu_addByIdentifier", "menu_attachmentAdd", "menu_noteAdd",
			"menu_newCollection", "menu_groupAdd", "menu_feedAddMenu", "menu_import",
			"menu_importFromClipboard", "menu_exportLibrary", "menu_find", "menu_close",
			"column-picker-submenu", "sort-submenu", "manage-attachments-menu",
		];

		function switchMenuType(type) {
			win.eval(`ZoteroStandalone.switchMenuType(${JSON.stringify(type)})`);
		}

		afterEach(function () {
			switchMenuType("library");
		});

		it("should keep global commands visible and disable them outside the library", function () {
			for (let type of ["note", "settings", "browse"]) {
				switchMenuType(type);
				for (let id of globalMenuIDs) {
					let elem = doc.getElementById(id);
					assert.ok(elem, id);
					assert.isFalse(elem.hidden, `${id} hidden in ${type}`);
					assert.isTrue(elem.disabled, `${id} enabled in ${type}`);
				}
			}

			switchMenuType("library");
			for (let id of globalMenuIDs) {
				let elem = doc.getElementById(id);
				assert.isFalse(elem.hidden, `${id} hidden in library`);
				assert.isFalse(elem.disabled, `${id} disabled in library`);
			}
		});

		it("should leave reader and dynamic menu state alone", function () {
			let readerItem = doc.getElementById("menu_rotateLeft");
			let dynamicItem = doc.getElementById("menu_copyCitation");
			let readerHidden = readerItem.hidden;
			let dynamicHidden = dynamicItem.hidden;
			let dynamicDisabled = dynamicItem.disabled;

			switchMenuType("settings");

			assert.equal(readerItem.hidden, readerHidden);
			assert.equal(dynamicItem.hidden, dynamicHidden);
			assert.equal(dynamicItem.disabled, dynamicDisabled);
		});
	});

})
