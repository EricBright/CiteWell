/*
    ***** BEGIN LICENSE BLOCK *****
    
    Copyright © 2009 Center for History and New Media
                     George Mason University, Fairfax, Virginia, USA
                     http://zotero.org
    
    This file is part of Zotero.
    
    Zotero is free software: you can redistribute it and/or modify
    it under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.
    
    Zotero is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU Affero General Public License for more details.
    
    You should have received a copy of the GNU Affero General Public License
    along with Zotero.  If not, see <http://www.gnu.org/licenses/>.
    
    ***** END LICENSE BLOCK *****
*/

const { ZOTERO_CONFIG } = ChromeUtils.importESModule('resource://zotero/config.mjs');
var { FilePicker } = ChromeUtils.importESModule('chrome://zotero/content/modules/filePicker.mjs');

/*
 * This object contains the various functions for the interface
 */
var ZoteroPane = new function () {
	var _unserialized = false;
	this.collectionsView = false;
	this.itemsView = false;
	this.itemPane = false;
	this.progressWindow = false;
	this._listeners = {};
	this.__defineGetter__('loaded', function () { return _loaded; });
	var _lastSelectedItems = [];
	this.lastKeyPress = null;
	
	//Privileged methods
	this.destroy = destroy;
	this.isFullScreen = isFullScreen;
	this.handleKeyDown = handleKeyDown;
	this.captureKeyDown = captureKeyDown;
	this.handleKeyUp = handleKeyUp;
	this.handleKeyPress = handleKeyPress;
	this.getKeyboardContext = getKeyboardContext;
	this.getNewRecordTypeGroups = getNewRecordTypeGroups;
	this.getSelectedSavedSearch = getSelectedSavedSearch;
	this.getSortField = getSortField;
	this.getSortDirection = getSortDirection;
	this.setItemsPaneMessage = setItemsPaneMessage;
	this.clearItemsPaneMessage = clearItemsPaneMessage;
	this.viewSelectedAttachment = viewSelectedAttachment;
	this.reportErrors = reportErrors;
	
	this.document = document;

	const modifierIsNotShift = ev => ev.getModifierState("Meta") || ev.getModifierState("Alt")
	|| ev.getModifierState("Control") || ev.getModifierState("OS");
	
	const TAB_NUMBER_CODE_RE = /^(?:Numpad|Digit)([0-9])$/;
	
	const RECENT_COLLECTIONS_SHOWN = 5;

	var self = this,
		_loaded = false, _madeVisible = false,
		observerService,
		_reloadFunctions = [], _beforeReloadFunctions = [];
	
	/**
	 * Called when the window containing Zotero pane is open
	 */
	this.init = function () {
		Zotero.debug("Initializing Zotero pane");
		
		// Set key down handler
		document.addEventListener('keydown', ZoteroPane_Local.handleKeyDown);
		// Keydown handling that captures events. E.g. tab navigation
		document.addEventListener('keydown', ZoteroPane.captureKeyDown, true);
		// focusout, unlike blur, bubbles up to document level
		// so handleBlur gets triggered when any field, not just the document, looses focus
		document.addEventListener('focusout', ZoteroPane.handleBlur);
		setTimeout(() => {
			let settings = document.getElementById('menubar-settings');
			let accessKey = settings?.getAttribute('accesskey');
			let key = document.getElementById('key_settingsAccess');
			if (accessKey && key) {
				key.setAttribute('key', accessKey);
			}
		}, 0);
		
		// Init toolbar buttons for all progress queues
		let progressQueueButtons = document.getElementById('zotero-pq-buttons');
		let progressQueues = Zotero.ProgressQueues.getAll();
		for (let progressQueue of progressQueues) {
			let button = document.createXULElement('toolbarbutton');
			button.id = 'zotero-tb-pq-' + progressQueue.getID();
			button.hidden = progressQueue.getTotal() < 1;
			button.addEventListener('command', function () {
				Zotero.ProgressQueues.get(progressQueue.getID()).getDialog().open();
			}, false);
			
			progressQueue.addListener('empty', function () {
				button.hidden = true;
			});
			
			progressQueue.addListener('nonempty', function () {
				button.hidden = false;
			});
			
			progressQueueButtons.appendChild(button);
		}
		
		_loaded = true;

		// Register a window controller for global undo/redo. Appending (rather
		// than inserting at 0) ensures text-editing controllers take priority.
		window.controllers.appendController(Zotero.UndoHistory.getController(document));

		var zp = document.getElementById('zotero-pane');
		Zotero.UIProperties.registerRoot(zp);
		zp.addEventListener('UIPropertiesChanged', () => {
			this.collectionsView?.updateFontSize();
			this.itemsView?.updateFontSize();
		});
		Zotero.UIProperties.registerRoot(document.getElementById('zotero-context-pane'));
		this.itemPane = document.querySelector("#zotero-item-pane");
		ZoteroPane_Local.updateLayout();
		this.updateWindow();
		window.addEventListener("resize", () => {
			this.updateWindow();
			let tabsDeck = document.querySelector('#tabs-deck')
			if (!tabsDeck || tabsDeck.getAttribute('selectedIndex') == 0) {
				this.updateLayoutConstraints();
			}
		});
		window.setTimeout(this.updateLayoutConstraints.bind(this), 0);
		
		Zotero.updateQuickSearchBox(document);
		
		if (Zotero.isMac) {
			document.getElementById('zotero-pane-stack').setAttribute('platform', 'mac');
			Zotero.getOSVersion().then((osVersion) => {
				let [_, version] = osVersion.split(' ');
				if (Services.vc.compare(version, '26.0') >= 0) {
					document.documentElement.setAttribute('macos-tahoe', 'true');
				}
			});
		} else if(Zotero.isWin) {
			document.getElementById('zotero-pane-stack').setAttribute('platform', 'win');
		}
		
		// register an observer for Zotero reload
		observerService = Components.classes["@mozilla.org/observer-service;1"]
					.getService(Components.interfaces.nsIObserverService);
		observerService.addObserver(_reloadObserver, "zotero-reloaded", false);
		observerService.addObserver(_reloadObserver, "zotero-before-reload", false);
		this.addReloadListener(_loadPane);
		
		// continue loading pane
		_loadPane();
		setUpKeyboardNavigation();
	};

	function setUpKeyboardNavigation() {
		let collectionTreeToolbar = document.getElementById("zotero-toolbar-collection-tree");
		let itemTreeToolbar = document.getElementById("zotero-toolbar-item-tree");
		let titleBar = document.getElementById("zotero-title-bar");
		let itemTree = document.getElementById("zotero-items-tree");
		let collectionsTree = document.getElementById("zotero-collections-tree");
		let tagSelector = document.getElementById("zotero-tag-selector");
		let tagContainer = document.getElementById('zotero-tag-selector-container');
		let collectionsPane = document.getElementById("zotero-collections-pane");

		// function to handle actual focusing based on a given event
		// and a mapping of event targets + keys to the focus destinations
		let moveFocus = function (actionsMap, event, verticalArrowIsTab = false) {
			var key = event.key;
			if (key === 'Tab' && modifierIsNotShift(event)) return;

			if (event.shiftKey) {
				key = 'Shift' + key;
			}
			// ArrowUp or ArrowDown act the same way as as
			// shift-tab/tab unless it is on a menu, in which case
			// it'll open the menu popup
			let isMenu = event.target.getAttribute('type') === 'menu'
						|| event.originalTarget?.getAttribute('type') === 'menu';
			if (isMenu && ['ArrowUp', 'ArrowDown'].includes(key)) {
				return;
			}
			let onInput = event.originalTarget.tagName.toLowerCase() == "input";
			if (verticalArrowIsTab && key == 'ArrowUp' && !onInput) {
				key = 'ShiftTab';
			}
			else if (verticalArrowIsTab && key == 'ArrowDown' && !onInput) {
				key = 'Tab';
			}
			if (key == Zotero.arrowPreviousKey) {
				key = 'ArrowPrevious';
			}
			else if (key == Zotero.arrowNextKey) {
				key = 'ArrowNext';
			}
			// Fetch the focusFunction by target id
			let focusFunction = actionsMap[event.target.id]?.[key];
			// If no function found by target id, try to search by class names
			if (focusFunction === undefined) {
				for (let className of event.target.classList) {
					focusFunction = actionsMap[className]?.[key];
					if (focusFunction) break;
				}
			}
			// If the focusFunction is undefined, nothing was found
			// for this combination of keys, so do nothing
			if (focusFunction === undefined) {
				return;
			}
			// Otherwise, fetch the target to focus on
			let target = focusFunction(event);
			// If returned target is false, focusing was not handled,
			// so fallback to default focus target
			if (target === false) {
				return;
			}
			// If target is undefined, the actionsMap's function
			// handled focus by itself (e.g. by calling .click)
			if (target) {
				// If desired target is hidden/disabled, create a fake event
				// and dispatch it on the hidden target to rerun moveFocus
				// and place focus on the next non-hidden node
				if (target.disabled || target.hidden || target.parentNode.hidden
						|| getComputedStyle(target).display === 'none') {
					event.target = target;
					let fakeEventCopy = new KeyboardEvent('keydown', {
						key: event.key,
						shiftKey: event.shiftKey,
						bubbles: true
					});
					target.dispatchEvent(fakeEventCopy);
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				target.focus();
			}
			event.preventDefault();
			event.stopPropagation();
		};

		titleBar.addEventListener("keydown", (event) => {
			let cmdOrCtrlOnly = e => (Zotero.isMac ? (e.metaKey && !e.ctrlKey) : e.ctrlKey) && !e.shiftKey && !e.altKey;

			// Mapping of target ids and possible key presses to desired focus outcomes
			let actionsMap = {
				'zotero-tb-tabs-menu': {
					ArrowNext: () => null,
					ArrowPrevious: () => null,
					Tab: () => {
						Zotero_Tabs.focusFirst();
						return null;
					},
					ShiftTab: () => {
						Zotero_Tabs.moveFocus("current");
					},
				},
				tab: {
					// keyboard navigation for tabs. 'tab' is the class, not the id
					Tab: () => document.getElementById('zotero-tb-tabs-menu'),
					ShiftTab: Zotero_Tabs.focusWrapAround,
					ArrowNext: (e) => {
						if (cmdOrCtrlOnly(e)) {
							Zotero_Tabs.moveFocus("next");
						}
						else {
							Zotero_Tabs.selectNext({ keepTabFocused: true });
						}
					},
					ArrowPrevious: (e) => {
						if (cmdOrCtrlOnly(e)) {
							Zotero_Tabs.moveFocus("previous");
						}
						else {
							Zotero_Tabs.selectPrev({ keepTabFocused: true });
						}
					},
					Enter: (e) => {
						Zotero_Tabs.select(e.target.getAttribute('data-id'), false, { keepTabFocused: false });
					},
					' ': (e) => {
						Zotero_Tabs.select(e.target.getAttribute('data-id'), false, { keepTabFocused: false });
					}
				}
			};
			moveFocus(actionsMap, event, true);
		});

		let collectionsSearchField = document.getElementById("zotero-collections-search");
		let clearCollectionSearch = () => {
			// If empty filter - just focus the collectionTree
			if (collectionsSearchField.value.length == 0) {
				return document.getElementById("collection-tree");
			}
			// Clear the search field and focus collection tree
			if (collectionsSearchField.value.length) {
				collectionsSearchField.value = '';
				ZoteroPane.collectionsView.setFilter("", true);
			}
			ZoteroPane.hideCollectionSearch();
			return null;
		};
		let focusCollectionTree = () => {
			// Prevent Enter/Tab pressed before the filtering ran from doing anything
			if (!ZoteroPane.collectionsView.filterEquals(collectionsSearchField.value)) {
				return null;
			}
			// If the current row passes the filter, make sure it is visible and focus collectionTree
			if (ZoteroPane.collectionsView.focusedRowMatchesFilter()) {
				ZoteroPane.collectionsView.ensureRowIsVisible(ZoteroPane.collectionsView.selection.focused);
				return document.getElementById('collection-tree');
			}
			// Otherwise, focus the first row passing the filter
			ZoteroPane.collectionsView.focusFirstMatchingRow(false);
			return null;
		};
		collectionTreeToolbar.addEventListener("keydown", (event) => {
			let actionsMap = {
				'zotero-tb-collection-add': {
					ArrowNext: () => null,
					ArrowPrevious: () => null,
					Tab: () => document.getElementById('zotero-tb-collections-search').click(),
					ShiftTab: () => document.getElementById('zotero-tb-tabs-menu')
				},
				'zotero-collections-search': {
					Tab: focusCollectionTree,
					ShiftTab: () => document.getElementById('zotero-tb-collection-add'),
					Enter: focusCollectionTree,
					Escape: clearCollectionSearch
				},
			};
			moveFocus(actionsMap, event, true);
		});

		itemTreeToolbar.addEventListener("keydown", (event) => {
			let actionsMap = {
				'zotero-tb-add': {
					ArrowNext: () => document.getElementById("zotero-tb-add-to-record"),
					ArrowPrevious: () => null,
					Tab: () => document.getElementById("zotero-tb-search").focus(),
					ShiftTab: () => {
						if (collectionsPane.hasAttribute("collapsed")) {
							return document.getElementById('zotero-tb-tabs-menu');
						}
						if (tagContainer.hasAttribute('collapsed')) {
							return focusCollectionTree();
						}
						return document.querySelector("#zotero-tag-selector button");
					}
				},
				'zotero-tb-add-to-record': {
					ArrowNext: () => null,
					ArrowPrevious: () => document.getElementById("zotero-tb-add"),
					Tab: () => document.getElementById("zotero-tb-search").focus(),
					ShiftTab: () => document.getElementById('zotero-tb-collections-search').click()
				},
				'zotero-tb-search-dropmarker': {
					ArrowNext: () => null,
					ArrowPrevious: () => null,
					Tab: () => document.getElementById("zotero-tb-search-textbox"),
					ShiftTab: () => document.getElementById('zotero-tb-add')
				},
				'advanced-collapse-button': {
					ShiftTab: () => document.getElementById('zotero-tb-add')
				},
				'zotero-tb-search-textbox': {
					Tab: () => document.getElementById("zotero-tb-search-advanced-button"),
					ShiftTab: () => document.getElementById("zotero-tb-search").focus()
				},
				'zotero-tb-search-advanced-button': {
					Tab: () => document.getElementById("zotero-tb-toggle-item-pane-stacked"),
					ShiftTab: () => document.getElementById("zotero-tb-search-textbox")
				},
				'zotero-tb-toggle-item-pane-stacked': {
					Tab: () => {
						// The virtualized table is hidden while an items-pane message is shown,
						// such as the welcome text in an empty library. Fall through to that
						// message so Tab cannot get stuck on the Advanced Search button.
						let table = itemTree.querySelector(".virtualized-table");
						if (table && !table.hidden && getComputedStyle(table).display != "none") {
							return table;
						}
						return itemTree.querySelector(".items-tree-message");
					},
					ShiftTab: () => document.getElementById("zotero-tb-search-advanced-button")
				},
			};
			moveFocus(actionsMap, event, true);
		});

		collectionsTree.addEventListener("keydown", (event) => {
			let actionsMap = {
				'collection-tree': {
					ShiftTab: () => document.getElementById('zotero-tb-collections-search').click(),
					Tab: () => {
						if (tagContainer.hasAttribute('collapsed')) {
							return document.getElementById('zotero-tb-add');
						}
						// If tag selector is collapsed, go to "New item" button, otherwise focus tag selector
						if (ZoteroPane.tagSelector.isTagListEmpty()) {
							return tagSelector.querySelector(".search-input");
						}
						ZoteroPane.tagSelector.focusTagList();
						return null;
					},
					Escape: clearCollectionSearch
				}
			};
			moveFocus(actionsMap, event);
		});

		itemTree.addEventListener("keydown", (event) => {
			let actionsMap = {
				// The item tree's DOM id has a view-specific suffix, so key on the current view's id
				[ZoteroPane.itemsView?.id]: {
					ShiftTab: () => {
						let advancedSearchDeck = document.getElementById('zotero-advanced-search-pane-deck');
						// Advanced Search open - focus the last focusable element of the deck
						if (advancedSearchDeck?.state === 'open') {
							Services.focus.moveFocus(
								window,
								document.getElementById('zotero-items-pane'),
								Services.focus.MOVEFOCUS_BACKWARD,
								0
							);
							return null;
						}
						// Advanced Search collapsed - focus the close button
						if (advancedSearchDeck?.state === 'collapsed') {
							return document.querySelector('#zotero-tb-search .advanced-close-button');
						}
						return document.getElementById('zotero-tb-toggle-item-pane-stacked');
					}
				}
			};
			moveFocus(actionsMap, event);
		});

		tagSelector.addEventListener("keydown", (e) => {
			let actionsMap = {
				'search-input': {
					Tab: () => tagSelector.querySelector('.tag-selector-actions'),
					ShiftTab: () => {
						if (ZoteroPane.tagSelector.isTagListEmpty()) {
							return document.getElementById("collection-tree");
						}
						ZoteroPane.tagSelector.focusTagList();
						return null;
					},
				},
				'tag-selector-item': {
					Tab: () => tagSelector.querySelector(".search-input"),
					ShiftTab: () => document.getElementById("collection-tree"),
				},
				'tag-selector-actions': {
					Tab: () => document.getElementById('zotero-tb-add'),
					ShiftTab: () => tagSelector.querySelector(".search-input")
				},
				'tag-selector-list': {
					Tab: () => tagSelector.querySelector(".search-input"),
					ShiftTab: () => document.getElementById("collection-tree"),
				}
			};
			moveFocus(actionsMap, e);
		});
	}

	function addFocusHandlers() {
		// When the item type menupopup from itemBoxshows,
		// hide the focus ring around the currently focused element
		document.addEventListener("popupshowing", (e) => {
			if (e.target.tagName == "menupopup" && e.target.parentNode.id == "item-type-menu") {
				document.activeElement.style.setProperty('--width-focus-border', '0');
				document.activeElement.classList.add("hidden-focus");
			}
		});

		// When a panel popup hides, refocus the previous element
		// When a menupopup hides, stop hiding the focus-ring
		document.addEventListener("popuphiding", (e) => {
			if (ZoteroPane.lastFocusedElement
					&& !Components.utils.isDeadWrapper(ZoteroPane.lastFocusedElement)
					&& e.target.tagName == "panel"
					&& document.activeElement && e.target.contains(document.activeElement)) {
				ZoteroPane.lastFocusedElement.focus();
			}
			let noFocus = [...document.querySelectorAll(".hidden-focus")];
			for (let node of noFocus) {
				node.style.removeProperty('--width-focus-border');
				node.classList.remove("hidden-focus");
			}
		});
	}

	/**
	 * Called on window load or when pane has been reloaded after switching into or out of connector
	 * mode
	 */
	async function _loadPane() {
		if (!Zotero || !Zotero.initialized) return;
		
		// Set flags for hi-res displays
		Zotero.hiDPI = window.devicePixelRatio > 1;
		Zotero.hiDPISuffix = Zotero.hiDPI ? "@2x" : "";
		
		// Show warning in toolbar for 'dev' channel builds and troubleshooting mode
		try {
			let afterElement = 'zotero-tb-tabs-menu';
			let isDevBuild = Zotero.isDevBuild;
			let isSafeMode = Services.appinfo.inSafeMode;
			// Uncomment to test
			//isDevBuild = true;
			//isSafeMode = true;
			if (isDevBuild || isSafeMode) {
				let label = document.createElement('div');
				label.className = "toolbar-mode-warning";
				let msg = '';
				if (isDevBuild) {
					label.onclick = function () {
						Zotero.launchURL('https://github.com/EricBright/CiteWell');
					};
					msg = 'TEST BUILD — DO NOT USE';
				}
				else if (isSafeMode) {
					label.classList.add('safe-mode');
					label.onclick = function () {
						Zotero.Utilities.Internal.quit(true);
					};
					msg = 'Troubleshooting Mode';
				}
				label.textContent = msg;
				document.getElementById(afterElement).after(label);
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
			
		Zotero_Tabs.init();
		ZoteroContextPane.init();
		// The items tree has to be initialized first, since the collections tree selects a
		// row as soon as it's initialized, which loads items into the items tree
		await ZoteroPane.initItemsTree();
		await ZoteroPane.initCollectionsTree();
		ZoteroPane.initCollectionTreeSearch();
		
		// Add a default progress window
		ZoteroPane.progressWindow = new Zotero.ProgressWindow({ window });
		
		ZoteroPane.setItemsPaneMessage(Zotero.getString('pane.items.loading'));
		
		Zotero.Keys.windowInit(document);
		
		// Clear the first-run markers once, so an old profile does not keep them
		if (Zotero.Prefs.get('firstRun2')) {
			Zotero.Prefs.set('firstRun2', false);
			try {
				Zotero.Prefs.clear('firstRun');
			}
			catch {}
		}
		
		if (Zotero.openPane) {
			Zotero.openPane = false;
			setTimeout(function () {
				ZoteroPane_Local.show();
			}, 0);
		}
		
		setTimeout(function () {
			ZoteroPane.setBannerZIndexes();
			ZoteroPane.showRetractionBanner();
			ZoteroPane.showArchitectureWarning();
			ZoteroPane.showFileRenamingBanner();
		});
		
		// TEMP: Clean up extra files from Mendeley imports <5.0.51
		setTimeout(async function () {
			var needsCleanup = await Zotero.DB.valueQueryAsync(
				"SELECT COUNT(*) FROM settings WHERE setting='mImport' AND key='cleanup'"
			)
			if (!needsCleanup) return;
			
			var { Zotero_Import_Mendeley } = ChromeUtils.importESModule(
				"chrome://zotero/content/import/mendeley/mendeleyImport.mjs"
			);
			var importer = new Zotero_Import_Mendeley();
			importer.deleteNonPrimaryFiles();
		}, 10000)
		
		// Restore pane state
		try {
			let state = Zotero.Session.state.windows.find(x => x.type == 'pane');
			if (state) {
				Zotero_Tabs.restoreState(state.tabs);
			}
		}
		catch (e) {
			Zotero.logError(e);
		}
		addFocusHandlers();
	}
	
	
	this.initContainers = function () {
		this.initTagSelector();
	};
	
	
	this.uninitContainers = function () {
		if (this.tagSelector) this.tagSelector.uninit();
	};
	
	
	// The New Record panel's common types, in display order. Moving a type is
	// one line here; a new type appears in "More types" automatically.
	const COMMON_TYPE_NAMES = Object.freeze([
		'book',
		'bookSection',
		'journalArticle',
		'newspaperArticle',
		'blogPost',
		'videoRecording',
		'webpage',
		'document',
	]);

	/**
	 * Group visible item types for the New Record panel.
	 *
	 * The helper is deliberately injectable: `types`, `commonNames`,
	 * `hidden`, `localize`, `compare` and `warn` can all be supplied by tests.
	 *
	 * @param {Array<{id: number, name: string}>} types
	 * @param {string[]} [commonNames]
	 * @param {Object} [options]
	 * @returns {{common: Array, more: Array}}
	 */
	function getNewRecordTypeGroups(types, commonNames = COMMON_TYPE_NAMES, options = {}) {
		const hidden = options.hidden ?? new Set(Zotero.ItemTypes.getHiddenTypes());
		const localize = options.localize
			?? (type => Zotero.ItemTypes.getLocalizedString(type.id));
		const compare = options.compare
			?? ((a, b) => Zotero.getLocaleCollation().compareString(1, a, b));
		const warn = options.warn ?? (message => Zotero.debug(message, 1));

		const byName = new Map();
		for (const type of types) {
			if (!type || !type.name || hidden.has(type.name) || byName.has(type.name)) {
				continue;
			}
			byName.set(type.name, type);
		}

		const descriptor = type => ({
			id: type.id,
			name: type.name,
			localized: localize(type),
		});

		const common = [];
		const seen = new Set();
		for (const name of commonNames) {
			if (seen.has(name)) {
				continue;
			}
			const type = byName.get(name);
			if (!type) {
				warn(`New Record: unknown or hidden common type "${name}"`);
				continue;
			}
			seen.add(name);
			common.push(descriptor(type));
		}

		const more = [...byName.values()]
			.filter(type => !seen.has(type.name))
			.map(descriptor)
			.sort((a, b) => compare(a.localized, b.localized));

		return { common, more };
	}

	this.showNewRecordPanel = function (button) {
		var panel = document.getElementById('zotero-new-record-panel');
		if (!panel || (button && button.disabled)) {
			return;
		}
		if (panel.state == 'open' || panel.state == 'showing') {
			panel.hidePopup();
			return;
		}
		renderNewRecordPanel();
		panel.openPopup(button || document.getElementById('zotero-tb-add'), 'after_start', 0, 0, false, false);
	};

	this.renderNewRecordPanel = renderNewRecordPanel;

	function renderNewRecordPanel() {
		var commonEl = document.getElementById('zotero-new-record-common');
		var moreEl = document.getElementById('zotero-new-record-more');
		var addButton = document.getElementById('zotero-tb-add');
		if (!commonEl || !moreEl) {
			return;
		}

		commonEl.replaceChildren();
		moreEl.replaceChildren();
		var groups = getNewRecordTypeGroups(Zotero.ItemTypes.getTypes());
		for (let [container, types] of [[commonEl, groups.common], [moreEl, groups.more]]) {
			for (let type of types) {
				let button = document.createElement('button');
				button.type = 'button';
				button.className = 'new-record-type';
				button.dataset.type = type.name;
				button.textContent = type.localized;
				button.disabled = !!(addButton && addButton.disabled);
				button.addEventListener('click', () => {
					var panel = document.getElementById('zotero-new-record-panel');
					if (panel) panel.hidePopup();
					ZoteroPane.newItem(type.id, {}, null, true);
				});
				container.appendChild(button);
			}
		}

		for (let button of document.querySelectorAll('#zotero-new-record-panel .new-record-action')) {
			let command = document.getElementById(button.getAttribute('data-command'));
			button.disabled = !command || command.disabled;
		}
	}

	this.runNewRecordCommand = function (commandID) {
		var command = document.getElementById(commandID);
		if (!command || command.disabled) {
			return;
		}
		var panel = document.getElementById('zotero-new-record-panel');
		if (panel) panel.hidePopup();
		command.doCommand();
	};

	this.addFromNewRecordIdentifier = async function () {
		var panel = document.getElementById('zotero-new-record-panel');
		var input = document.getElementById('zotero-new-record-identifier');
		var add = document.getElementById('zotero-new-record-add');
		var progress = document.getElementById('zotero-new-record-progress');
		if (!input || !add || !progress) {
			return;
		}
		if (!input.value.trim()) {
			input.focus();
			return;
		}

		var newItems;
		add.disabled = true;
		progress.hidden = false;
		try {
			newItems = await Zotero_Lookup.addItemsFromIdentifier(
				input,
				false,
				on => {
					progress.hidden = !on;
					add.disabled = on;
				}
			);
		}
		catch (e) {
			Zotero.logError(e);
		}
		finally {
			progress.hidden = true;
			add.disabled = false;
		}

		if (Array.isArray(newItems) && newItems.length) {
			input.value = '';
			if (panel) panel.hidePopup();
			// The popup restores focus to its opener when it hides; move to the
			// list after that has settled.
			await Zotero.Promise.delay(50);
			ZoteroPane.lastFocusedElement = null;
			ZoteroPane.itemsView.focus();
		}
		else {
			input.focus();
		}
	};

	this.onNewRecordPanelShown = function (event) {
		if (event.originalTarget.id != 'zotero-new-record-panel') {
			return;
		}
		var button = document.getElementById('zotero-tb-add');
		if (button) button.setAttribute('aria-expanded', 'true');
		var input = document.getElementById('zotero-new-record-identifier');
		if (input) input.focus();
	};

	this.onNewRecordPanelHidden = function (event) {
		if (event.originalTarget.id != 'zotero-new-record-panel') {
			return;
		}
		var button = document.getElementById('zotero-tb-add');
		if (button) button.setAttribute('aria-expanded', 'false');
		var input = document.getElementById('zotero-new-record-identifier');
		if (input) input.value = '';
		var progress = document.getElementById('zotero-new-record-progress');
		if (progress) progress.hidden = true;
		var add = document.getElementById('zotero-new-record-add');
		if (add) add.disabled = false;
	};

	this.onNewRecordIdentifierKeyDown = function (event) {
		if (event.key == 'Enter' && !event.shiftKey) {
			event.preventDefault();
			this.addFromNewRecordIdentifier();
		}
	};

	this.onNewRecordPanelKeyDown = function (event) {
		if (event.key == 'Escape') {
			event.preventDefault();
			var panel = document.getElementById('zotero-new-record-panel');
			if (panel) panel.hidePopup();
			var button = document.getElementById('zotero-tb-add');
			if (button) button.focus();
		}
	};

	/*
	 * Called when the window closes
	 */
	function destroy()
	{
		if (!Zotero || !Zotero.initialized || !_loaded) {
			return;
		}
		
		this.serializePersist();

		if(this.collectionsView) this.collectionsView.unregister();
		if(this.itemsView) this.itemsView.unregister();
		this.uninitContainers();
		
		observerService.removeObserver(_reloadObserver, "zotero-reloaded");
		
		ZoteroContextPane.destroy();
		Zotero_Tabs.destroy();

		if (!Zotero.getZoteroPanes().length) {
			Zotero.Session.setLastClosedZoteroPaneState(this.getState());
		}

		Zotero_Tabs.closeAll();
	}
	
	/**
	 * Called before Zotero pane is to be made visible
	 * @return {Boolean} True if Zotero pane should be loaded, false otherwise (if an error
	 * 		occurred)
	 */
	this.makeVisible = async function () {
		if (Zotero.locked) {
			Zotero.showZoteroPaneProgressMeter();
		}
		
		await Zotero.unlockPromise;
		
		// The items pane is hidden initially to avoid showing column lines
		Zotero.hideZoteroPaneOverlays();
		
		// If pane not loaded, load it or display an error message
		if (!ZoteroPane_Local.loaded) {
			ZoteroPane_Local.init();
		}
		
		// If Zotero could not be initialized, display an error message and return
		if (!Zotero || Zotero.skipLoading || Zotero.crashed) {
			this.displayStartupError();
			return false;
		}
		
		_madeVisible = true;

		this.unserializePersist();
		this.updateLayout();
		this.initContainers();
		
		// Focus the quicksearch on pane open
		var searchBar = document.getElementById('zotero-tb-search');
		setTimeout(function () {
			searchBar.searchTextbox.select();
		}, 1);
		
		return true;
	};
	
	
	function isFullScreen() {
		return document.getElementById('zotero-pane-stack').getAttribute('fullscreenmode') == 'true';
	}
	
	/**
	 * The runtime owner of a key press. Browser content and open menus keep their
	 * own keys; app-chrome shortcuts are only handled in the remaining context.
	 */
	function getKeyboardContext() {
		for (let panel of document.querySelectorAll('panel')) {
			if (panel.state == 'open' || panel.state == 'showing') {
				return 'menu-popup';
			}
		}
		for (let popup of document.querySelectorAll('menupopup')) {
			if (popup.state == 'open' || popup.state == 'showing') {
				return 'menu-popup';
			}
		}
		let active = document.activeElement;
		if (active && (active.localName == 'browser' || active.closest?.('browser'))) {
			return 'browse-content';
		}
		return 'app-chrome';
	}

	/**
	 * Capturing listener to handle shortcut-related keypresses when we need
	 * to be sure that the events are not handled by any other lower-level component.
	 * E.g. tab navigation hotkeys should work regardless of which component is focused.
	 */
	function captureKeyDown(event) {
		ZoteroPane.lastKeyPress = (event.shiftKey ? "Shift" : "") + event.key;
		if (getKeyboardContext() != 'app-chrome') {
			return;
		}
		const cmdOrCtrlOnly = Zotero.isMac
			? (event.metaKey && !event.shiftKey && !event.ctrlKey && !event.altKey)
			: (event.ctrlKey && !event.shiftKey && !event.altKey);
		const accel = Zotero.isMac ? event.metaKey : event.ctrlKey;

		// Settings: KDE uses Ctrl+Shift+Comma. Use the physical key so the
		// combination does not depend on the shifted character.
		if (accel && event.shiftKey && !event.altKey
				&& (event.code === 'Comma' || event.key === '<' || event.key === ',')) {
			Zotero.Utilities.Internal.openPreferences();
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		
		// Close current tab
		if (event.key == 'w') {
			if (cmdOrCtrlOnly) {
				if (Zotero_Tabs.selectedIndex > 0) {
					Zotero_Tabs.close();
					event.preventDefault();
					event.stopPropagation();
				}
				return;
			}
		}

		// Undo closed tabs
		if ((Zotero.isMac && event.metaKey || !Zotero.isMac && event.ctrlKey)
				&& event.shiftKey && !event.altKey && event.key.toLowerCase() == 't') {
			Zotero_Tabs.undoClose();
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		
		// Tab navigation: Ctrl-PageUp / PageDown
		// TODO: Select across tabs without selecting with Ctrl-Shift, as in Firefox?
		if (event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
			if (event.key == 'PageUp') {
				Zotero_Tabs.selectPrev();
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			else if (event.key == 'PageDown') {
				Zotero_Tabs.selectNext();
				event.preventDefault();
				event.stopPropagation();
				return;
			}
		}
		
		// Tab navigation: Cmd-Shift-[ / ]
		// Common shortcut on macOS, but typically only supported on that platform to match OS
		// conventions users expect from other macOS apps.
		if (Zotero.isMac) {
			if (event.metaKey && event.shiftKey && !event.altKey && !event.ctrlKey) {
				if (event.key == '[') {
					Zotero_Tabs.selectPrev();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				else if (event.key == ']') {
					Zotero_Tabs.selectNext();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
			}
			else if (event.metaKey && event.altKey) {
				if (event.key == Zotero.arrowPreviousKey) {
					Zotero_Tabs.selectPrev();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				else if (event.key == Zotero.arrowNextKey) {
					Zotero_Tabs.selectNext();
					event.preventDefault();
					event.stopPropagation();
					return;
				}
			}
		}
		
		// Tab navigation: Ctrl-Tab / Ctrl-Shift-Tab
		if (event.ctrlKey && !event.altKey && !event.metaKey && event.key == 'Tab') {
			if (event.shiftKey) {
				Zotero_Tabs.selectPrev();
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			else {
				Zotero_Tabs.selectNext();
				event.preventDefault();
				event.stopPropagation();
				return;
			}
		}
		
		// Tab navigation: CmdOrCtrl-1 through 9
		// Jump to tab N (or to the last tab if there are less than N tabs)
		// CmdOrCtrl-9 is specially defined to jump to the last tab no matter how many there are.
		if (cmdOrCtrlOnly) {
			let tabNumberMatch = event.code.match(TAB_NUMBER_CODE_RE);
			if (tabNumberMatch) {
				let tabNumber = tabNumberMatch[1];
				switch (tabNumber) {
					case '1':
					case '2':
					case '3':
					case '4':
					case '5':
					case '6':
					case '7':
					case '8':
						Zotero_Tabs.jump(parseInt(tabNumber) - 1);
						event.preventDefault();
						event.stopPropagation();
						return;
					case '9':
						Zotero_Tabs.selectLast();
						event.preventDefault();
						event.stopPropagation();
						return;
				}
			}
		}

	}
	
	/*
	 * Bubbling listener for navigation or shortcuts keydown events that should be
	 * handled only if no lower-level element overrode it by stopping event propagation.
	 * E.g. Escape when reader is opened refocuses the scrollable area of the reader. This should
	 * not happen if Escape was pressed when a menupopup is opened - just let menupopup handle the
	 * Escape and close the popup.
	 */
	function handleKeyDown(event, from) {
		if (Zotero_Tabs.selectedIndex > 0) {
			// Escape from outside of the reader will focus reader's scrollable area
			if (event.key === 'Escape') {
				if (!document.activeElement.classList.contains('reader')) {
					let reader = Zotero.Reader.getByTabID(Zotero_Tabs.selectedID);
					if (reader) {
						reader.focus();
					}
				}
			}
			// Tab into the reader from outside of it (e.g. from the contextPane)
			// will focus the scrollable area
			else if (event.key === 'Tab') {
				if (!document.activeElement.classList.contains('reader')) {
					setTimeout(() => {
						if (document.activeElement.classList.contains('reader')) {
							let reader = Zotero.Reader.getByTabID(Zotero_Tabs.selectedID);
							if (reader) {
								reader.focus();
							}
						}
					});
				}
			}
		}
		
		let tgt = event.target;
		if ([" ", "Enter"].includes(event.key)
			&& (["button", "toolbarbutton"].includes(tgt.tagName)
				|| tgt.classList.contains("keyboard-clickable"))) {
			event.target.click();
			// Some menus have a history of not opening on programmatic click
			// If event.target.click above worked, this will be a noop.
			if (event.target.menupopup) {
				event.target.open = true;
			}
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		try {
			// Ignore keystrokes outside of Zotero pane
			if (!(event.originalTarget.ownerDocument instanceof HTMLDocument)) {
				return;
			}
		}
		catch (e) {
			Zotero.debug(e);
		}
		
		if (Zotero.locked) {
			event.preventDefault();
			return;
		}

		if (from == 'zotero-pane') {
			// Highlight collections containing selected items
			//
			// We use Control (17) on Windows and Linux because Alt triggers the menubar;
			// On Mac, we use Option (18)
			let enableHighlight = false;
			if (Zotero.isMac) {
				enableHighlight = !event.shiftKey && !event.metaKey && event.key == "Alt" && !event.ctrlKey;
			}
			else {
				enableHighlight = !event.shiftKey && !event.metaKey && event.key == "Control" && !event.altKey;
			}
			// The item tree's DOM id has a view-specific suffix (e.g. "item-tree-main-default",
			// "item-tree-main-recentlyRead"), so match on the prefix to cover all views
			let isItemTreeFocused = document.activeElement.id.startsWith("item-tree-main");
			// Only highlight collections when itemTree is focused to try to avoid
			// conflicts with other shortcuts
			if (enableHighlight && isItemTreeFocused) {
				// On windows, the event is re-triggered multiple times
				// for as long as Control is held.
				// To account for that, stop if a highlight timer already exists.
				if (this.highlightTimer) {
					return;
				}
				this.highlightTimer = Components.classes["@mozilla.org/timer;1"].
					createInstance(Components.interfaces.nsITimer);
				// {} implements nsITimerCallback
				this.highlightTimer.initWithCallback({
					notify: () => this._setHighlightedRowsCallback()
				}, 225, Components.interfaces.nsITimer.TYPE_ONE_SHOT);
			}
			// If anything but Ctlr/Options was pressed, most likely a different shortcut using Ctlr/Options
			// is being used (e.g. Ctrl-Shift-A on windows). In that case, stop highlighting
			else if ((Zotero.isMac && event.altKey) || (!Zotero.isMac && event.ctrlKey)) {
				if (this.highlightTimer) {
					this.highlightTimer.cancel();
					this.highlightTimer = null;
				}
				ZoteroPane.collectionsView.setHighlightedRows();
			}
		}
	}
	
	this.handleBlur = (event) => {
		// If one tabs through the item/context pane all the way to the end and
		// the focus leaves the pane, wrap it around to refocus the selected tab
		let itemPane = document.getElementById("zotero-item-pane");
		let contextPane = document.getElementById("zotero-context-pane");
		let loosingFocus = event.target;
		let receivingFocus = event.relatedTarget;
		let itemPaneLostFocus = itemPane.contains(loosingFocus) && !itemPane.contains(receivingFocus);
		let contextPaneLostFocus = contextPane.contains(loosingFocus) && !contextPane.contains(receivingFocus);
		// Do not do anything if the window lost focus or if the last
		// keypress was anything but a Tab. That way, it won't interfere with other navigation such as
		// Shift-tab from the header into the itemsView.
		if (Services.focus.activeWindow === window && this.lastKeyPress === "Tab"
			&& (itemPaneLostFocus || contextPaneLostFocus)) {
			// event.relatedTarget is null when moving focus in or out of <iframe> or <browser>
			// so make sure to not refocus tabs when focusing inside of note-editor or reader
			if (receivingFocus) {
				Zotero_Tabs.moveFocus("current");
			}
			this.lastKeyPress = null;
		}
		// When focus shifts, unless we are inside of a panel, save
		// the last focused element to be able to return focus to it when the panel closes
		if (!event.target.closest("panel")) {
			this.lastFocusedElement = event.target;
			// Special treatment to focus on quick-search dropmarker inside of the shadow DOM
			if (this.lastFocusedElement.id == "zotero-tb-search-dropmarker") {
				this.lastFocusedElement = document.getElementById("zotero-tb-search")._searchModePopup.parentElement;
			}
		}
		if (this.highlightTimer) {
			this.highlightTimer.cancel();
			this.highlightTimer = null;
		}
		ZoteroPane_Local.collectionsView.setHighlightedRows();
	}

	this.hideCollectionSearch = function () {
		let collectionSearchField = document.getElementById("zotero-collections-search");
		let collectionSearchButton = document.getElementById("zotero-tb-collections-search");
		if (!collectionSearchField.value.length && collectionSearchField.classList.contains("visible")) {
			collectionSearchField.classList.remove("visible");
			collectionSearchField.setAttribute("disabled", true);
			setTimeout(() => {
				collectionSearchButton.style.display = '';
				collectionSearchField.style.visibility = 'hidden';
				collectionSearchField.style.removeProperty('max-width');
			}, 50);
		}
	}

	this.initCollectionTreeSearch = function () {
		let collectionSearchField = document.getElementById("zotero-collections-search");
		let collectionSearchButton = document.getElementById("zotero-tb-collections-search");
		collectionSearchField.style.visibility = 'hidden';
		collectionSearchField.addEventListener("blur", ZoteroPane.hideCollectionSearch);
		collectionSearchButton.addEventListener("click", () => {
			if (!collectionSearchField.classList.contains("visible")) {
				collectionSearchButton.style.display = 'none';
				// If the collectionPane is narrow, set smaller max-width
				let maxWidth = collectionSearchField.getAttribute("data-expanded-width");
				if (maxWidth) {
					collectionSearchField.style.maxWidth = `${maxWidth}px`;
				}
				collectionSearchField.style.visibility = 'visible';
				collectionSearchField.classList.add("visible", "expanding");
				// Enable and focus the field only after it was revealed to prevent the cursor
				// from changing between 'text' and 'pointer' back and forth as the input field expands
				setTimeout(() => {
					collectionSearchField.removeAttribute("disabled");
					collectionSearchField.classList.remove("expanding");
					collectionSearchField.focus();
				}, 250);
				return;
			}
			collectionSearchField.focus();
		});
	};

	
	function handleKeyUp(event) {
		// When Option/Control is released, clear collection highlighting
		if ((Zotero.isMac && event.key == "Alt")
				|| (!Zotero.isMac && event.key == "Control")) {
			if (this.highlightTimer) {
				this.highlightTimer.cancel();
				this.highlightTimer = null;
			}
			ZoteroPane_Local.collectionsView.setHighlightedRows();
			return;
		}
	}
	
	
	this.handleClose = function () {
		// Don't close the window from the first tab if other tabs are open
		if (Zotero_Tabs.numTabs > 1) {
			return;
		}
		window.close();
	};
	
	
	/*
	 * Highlights collections containing selected items on Ctrl (Win) or
	 * Option/Alt (Mac/Linux) press
	 */
	this._setHighlightedRowsCallback = async function () {
		var objects = this.getSelectedObjects();
		
		// If no items or an unreasonable number, don't try
		if (!objects.length || objects.length > 100) return;
		
		var collections = objects.filter(o => o instanceof Zotero.Collection);
		var items = objects.filter(o => o instanceof Zotero.Item);
		
		// Get parent collections of collections
		var toHighlight = [];
		for (let collection of collections) {
			if (collection.parentID) {
				toHighlight.push(collection.parentID);
			}
		}
		// Get collections containing items
		toHighlight.push(...(await Zotero.Collections.getCollectionsContainingItems(
			items.map(x => x.id),
			true
		)));
		var treeViewIDs = toHighlight.map(id => 'C' + id);
		var userLibraryID = Zotero.Libraries.userLibraryID;
		// If no collections selected and every item is in My Publications, highlight that
		var allInPublications = !collections.length && items.every((item) => {
			return item.libraryID == userLibraryID && item.inPublications;
		});
		if (allInPublications) {
			treeViewIDs.push("P" + Zotero.Libraries.userLibraryID);
		}
		if (treeViewIDs.length) {
			await this.collectionsView.setHighlightedRows(treeViewIDs);
		}
	};
	
	
	function handleKeyPress(event) {
		var from = event.originalTarget.id;
		
		if (Zotero.locked) {
			event.preventDefault();
			return;
		}

		if (this.itemsView && from == this.itemsView.id) {
			// Focus TinyMCE explicitly on tab key, since the normal focusing doesn't work right
			if (!event.shiftKey && event.keyCode == event.DOM_VK_TAB) {
				if (ZoteroPane.itemPane.mode == "note") {
					document.getElementById('zotero-note-editor').focus();
					event.preventDefault();
					return;
				}
			}
			else if ((event.keyCode == event.DOM_VK_BACK_SPACE && Zotero.isMac) ||
					event.keyCode == event.DOM_VK_DELETE) {
				// If Cmd/Shift delete, use forced mode, which does different
				// things depending on the context
				var force = event.metaKey || (!Zotero.isMac && event.shiftKey);
				ZoteroPane_Local.deleteSelectedItems(force);
				event.preventDefault();
				return;
			}
		}
		
		var command = Zotero.Keys.getCommandForEvent(event);
		if (!command) {
			return;
		}

		Zotero.debug('Keyboard shortcut: ' + command);
		
		// Errors don't seem to make it out otherwise
		try {
			switch (command) {
				case 'library':
					document.getElementById(ZoteroPane.collectionsView.id).focus();
					break;
				case 'quicksearch':
					document.getElementById('zotero-tb-search-textbox').select();
					break;
				case 'newCollection':
					ZoteroPane_Local.newCollection(ZoteroPane_Local.getSelectedCollections()[0]?.key);
					break;
				case 'newItem':
					(async function () {
						// Default to most recent item type from here or the New Type menu,
						// or fall back to 'book'
						var mru = Zotero.Prefs.get('newItemTypeMRU');
						var type = mru ? mru.split(',')[0] : 'book';
						await ZoteroPane.newItem(Zotero.ItemTypes.getID(type));
						let itemBox = document.getElementById('zotero-editpane-info-box');
						// Ensure itemBox is opened
						itemBox.open = true;
						var menu = itemBox.itemTypeMenu;
						// If the new item's type is changed immediately, update the MRU
						var handleTypeChange = function () {
							this.addItemTypeToNewItemTypeMRU(Zotero.ItemTypes.getName(menu.getAttribute('value')));
							itemBox.removeHandler('itemtypechange', handleTypeChange);
						}.bind(this);
						// Don't update the MRU on subsequent opens of the item type menu
						var removeTypeChangeHandler = function () {
							itemBox.removeHandler('itemtypechange', handleTypeChange);
							itemBox.itemTypeMenu.firstChild.removeEventListener('popuphiding', removeTypeChangeHandler);
						};
						itemBox.addHandler('itemtypechange', handleTypeChange);
						itemBox.itemTypeMenu.firstChild.addEventListener('popuphiding', removeTypeChangeHandler);
						
						Services.focus.setFocus(menu, Services.focus.FLAG_SHOWRING);
						itemBox.itemTypeMenu.menupopup.openPopup(menu, "before_start", 0, 0);
					}.bind(this)());
					break;
				case 'newNote':
					// If a regular item is selected, use that as the parent.
					// If a child item is selected, use its parent as the parent.
					// Otherwise create a standalone note.
					var parentKey = false;
					var items = ZoteroPane_Local.getSelectedItems();
					if (items.length == 1) {
						if (items[0].isRegularItem()) {
							parentKey = items[0].key;
						}
						else {
							parentKey = items[0].parentItemKey;
						}
					}
					// Use key that's not the modifier as the popup toggle
					ZoteroPane_Local.newNote(event.altKey, parentKey);
					break;
				case 'saveToZotero':
					var collectionTreeRows = this.getCollectionTreeRows();
					if (collectionTreeRows[0].isFeedsOrFeed()) {
						this.itemPane.translateSelectedItems();
					} else {
						Zotero.debug(command + ' does not do anything in non-feed views')
					}
					break;
				case 'toggleAllRead':
					var collectionTreeRows = this.getCollectionTreeRows();
					if (collectionTreeRows[0].isFeed()) {
						this.markFeedRead();
					}
					break;
				case 'toggleRead': {
					// Toggle read/unread
					let rows = this.getCollectionTreeRows();
					if (!rows.some(row => row.isFeedsOrFeed())) return;
					this.toggleSelectedItemsRead();
					if (itemReadTimeout) {
						clearTimeout(itemReadTimeout);
						itemReadTimeout = null;
					}
					break;
				}
				
				// Handled by <key>s in standalone.js, pointing to <command>s in zoteroPane.xul,
				// which are enabled or disabled by this.updateQuickCopyCommands(), called by
				// this.itemSelected()
				case 'copySelectedItemCitationsToClipboard':
				case 'copySelectedItemsToClipboard':
					return;
				
				default:
					throw new Error('Command "' + command + '" not found in ZoteroPane_Local.handleKeyPress()');
			}
		}
		catch (e) {
			Zotero.debug(e, 1);
			Components.utils.reportError(e);
		}
		
		event.preventDefault();
	}
	
	
	/*
	 * Create a new item
	 *
	 * _data_ is an optional object with field:value for itemData
	 */
	this.newItem = async function (typeID, data, row, manual) {
		// Shouldn't be reachable with multiple libraries selected (toolbar is disabled),
		// but just in case
		let rows = this.getCollectionTreeRows();
		if (new Set(rows.map(r => r.ref.libraryID)).size > 1) {
			return;
		}

		if ((row === undefined || row === null) && rows.length) {
			row = this.collectionsView.selection.focused;
			
			// Make sure currently selected view is editable
			if (!this.canEdit(row)) {
				this.displayCannotEditLibraryMessage();
				return;
			}
		}
		
		await this.itemPane.handleBlur();
		
		if (row !== undefined && row !== null) {
			var collectionTreeRow = this.collectionsView.getRow(row);
			var libraryID = collectionTreeRow.ref.libraryID;
		}
		else {
			var libraryID = Zotero.Libraries.userLibraryID;
			var collectionTreeRow = null;
		}
		
		let selectedCollectionTreeRows = rows.filter(r => r.isCollection());

		let itemID;
		await Zotero.DB.executeTransaction(async function () {
			var item = new Zotero.Item(typeID);
			item.libraryID = libraryID;
			for (var i in data) {
				item.setField(i, data[i]);
			}
			itemID = await item.save();
			
			for (let r of selectedCollectionTreeRows) {
				await r.ref.addItem(itemID);
			}
		});
		
		// Expand the item pane if it's closed
		if (this.itemPane.hasAttribute("collapsed")) {
			this.itemPane.removeAttribute("collapsed");
		}
		
		//set to Info tab
		document.getElementById('zotero-view-item').selectedIndex = 0;
		
		// Ensure item is visible
		await this.selectItem(itemID);

		if (manual) {
			// Update most-recently-used list for New Item menu
			this.addItemTypeToNewItemTypeMRU(Zotero.ItemTypes.getName(typeID));
			let itemBox = ZoteroPane.itemPane.querySelector("info-box");
			// Make sure the item box is opened
			itemBox.open = true;
			// Let the pane render before focusing the now-live title field
			await Zotero.Promise.delay(0);
			itemBox.getTitleField().focus();
		}
		
		return Zotero.Items.getAsync(itemID);
	};
	
	
	this.addItemTypeToNewItemTypeMRU = function (itemType) {
		if (!itemType) {
			throw new Error(`Item type not provided`);
		}
		var mru = Zotero.Prefs.get('newItemTypeMRU');
		if (mru) {
			var mru = mru.split(',');
			var pos = mru.indexOf(itemType);
			if (pos != -1) {
				mru.splice(pos, 1);
			}
			mru.unshift(itemType);
		}
		else {
			var mru = [itemType];
		}
		Zotero.Prefs.set('newItemTypeMRU', mru.slice(0, 5).join(','));
	}
	
	
	this.newCollection = async function (parentKey = null) {
		if (!this.canEditLibrary()) {
			this.displayCannotEditLibraryMessage();
			return null;
		}
		
		var libraryID = this.getSelectedLibraryIDs()[0];
		
		// Get a unique "Untitled" name for this level in the collection hierarchy
		var collections;
		var parentCollectionID = null;
		if (parentKey) {
			let parent = Zotero.Collections.getIDFromLibraryAndKey(libraryID, parentKey);
			collections = Zotero.Collections.getByParent(parent);
			parentCollectionID = parent;
		}
		else {
			collections = Zotero.Collections.getByLibrary(libraryID);
		}
		var prefix = Zotero.getString('pane.collections.untitled');
		var name = Zotero.Utilities.Internal.getNextName(
			prefix,
			collections.map(c => c.name).filter(n => n.startsWith(prefix))
		);
		
		var io = { name, libraryID, parentCollectionID };
		window.openDialog("chrome://zotero/content/newCollectionDialog.xhtml",
			"_blank", "chrome,modal,centerscreen,resizable=no", io);
		var dataOut = io.dataOut;
		if (!dataOut) {
			return null;
		}
		
		if (!dataOut.name) {
			dataOut.name = name;
		}
		
		var collection = new Zotero.Collection();
		collection.libraryID = dataOut.libraryID;
		collection.name = dataOut.name;
		collection.parentID = dataOut.parentCollectionID;
		return collection.saveTx();
	};
	
	this.importFeedsFromOPML = async function () {
		while (true) {
			let fp = new FilePicker();
			fp.init(window, Zotero.getString('fileInterface.importOPML'), fp.modeOpen);
			fp.appendFilter(Zotero.getString('fileInterface.OPMLFeedFilter'), '*.opml; *.xml');
			fp.appendFilters(fp.filterAll);
			if ((await fp.show()) == fp.returnOK) {
				var contents = await Zotero.File.getContentsAsync(fp.file);
				var success = await Zotero.Feeds.importFromOPML(contents);
				if (success) {
					return true;
				}
				// Try again
				Zotero.alert(window, Zotero.getString('general.error'), Zotero.getString('fileInterface.unsupportedFormat'));
			} else {
				return false;
			}
		}
	};
	
	
	this.newFeedFromURL = async function () {
		let data = {};
		window.openDialog('chrome://zotero/content/feedSettings.xhtml',
			null, 'centerscreen, modal', data);
		if (!data.cancelled) {
			let feed = new Zotero.Feed();
			feed.url = data.url;
			feed.name = data.title;
			feed.refreshInterval = data.ttl;
			feed.cleanupReadAfter = data.cleanupReadAfter;
			feed.cleanupUnreadAfter = data.cleanupUnreadAfter;
			await feed.saveTx();
			await feed.updateFeed();
		}
	};
	
	this.newGroup = function () {
		this.loadURI(Zotero.Groups.addGroupURL);
	}
	
	this.setVirtual = function (libraryID, type, show, select) {
		return this.collectionsView.toggleVirtualCollection(libraryID, type, show, select);
	};

	this.initItemsTree = async function () {
		try {
			const CollectionViewItemTree = require('zotero/collectionViewItemTree');
			var itemsTree = document.getElementById('zotero-items-tree');
			ZoteroPane.itemsView = await CollectionViewItemTree.init(itemsTree, {
				id: "main",
				dragAndDrop: true,
				columnPicker: true,
				onSelectionChange: selection => ZoteroPane.itemSelected(selection),
				onContextMenu: (...args) => ZoteroPane.onItemsContextMenuOpen(...args),
				onActivate: (event, items) => ZoteroPane.onItemTreeActivate(event, items),
				emptyMessage: Zotero.getString('pane.items.loading')
			});
			ZoteroPane.itemsView.onRefresh.addListener(() => ZoteroPane.setTagScope());
			// Update the item pane on every refresh, so the "items in this view" count stays in
			// sync when the result set changes without a selection change (e.g., quick search,
			// tag filter, or sort with nothing selected)
			ZoteroPane.itemsView.onRefresh.addListener(async () => {
				await ZoteroPane.itemSelected();
			});
			ZoteroPane.itemsView.waitForLoad().then(() => Zotero.uiIsReady());

			ItemTreeMenuBar.setItemTreeSortKeys(ZoteroPane.itemsView);
		}
		catch (e) {
			Zotero.logError(e);
			Zotero.debug(e, 1);
		}
	}

	this.initCollectionsTree = async function () {
		try {
			const CollectionTree = require('zotero/collectionTree');
			var collectionsTree = document.getElementById('zotero-collections-tree');
			ZoteroPane.collectionsView = await CollectionTree.init(collectionsTree, {
				onSelectionChange: prevSelection => ZoteroPane.onCollectionSelected(prevSelection),
				onContextMenu: (...args) => ZoteroPane.onCollectionsContextMenuOpen(...args),
				dragAndDrop: true,
				multiSelect: true
			});
			collectionsTree.firstChild.addEventListener("focus", ZoteroPane.collectionsView.recordCollectionTreeFocus);
		}
		catch (e) {
			Zotero.logError(e);
			Zotero.debug(e, 1);
		}
	};

	this.initTagSelector = async function () {
		try {
			var container = document.getElementById('zotero-tag-selector-container');
			if (!container.hasAttribute('collapsed')) {
				this.tagSelector = await Zotero.TagSelector.init(
					document.getElementById('zotero-tag-selector'),
					{
						container: 'zotero-tag-selector-container',
						onSelection: this.updateTagFilter.bind(this),
					}
				);
				// Occasionally, when the app is first opened, the scrollable tag list doesn't
				// occupy the full height of the tag selector. This ensures that it occupies all
				// available space.
				setTimeout(() => {
					this.tagSelector.handleResize();
				}, 100);
			}
		}
		catch (e) {
			Zotero.logError(e);
			Zotero.debug(e, 1);
		}
	};
	
	
	this.handleTagSelectorResize = Zotero.Utilities.debounce(async function () {
		if (this.tagSelectorShown()) {
			// Initialize if dragging open after startup
			if (!this.tagSelector) {
				await this.setTagScope();
			}
			this.tagSelector.handleResize();
		}
	}, 100);
	
	
	/*
	 * Sets the tag filter on the items view
	 */
	this.updateTagFilter = async function () {
		if (this.itemsView) {
			await this.itemsView.setFilter('tags', ZoteroPane_Local.tagSelector.getTagSelection());
		}
	};
	
	
	// Keep in sync with ZoteroStandalone.updateViewOption()
	this.toggleTagSelector = async function () {
		var container = document.getElementById('zotero-tag-selector-container');
		var showing = container.hasAttribute('collapsed');
		container.toggleAttribute('collapsed', !showing);
		
		// If showing, set scope to items in current view
		// and focus filter textbox
		if (showing) {
			await this.setTagScope();
			ZoteroPane.tagSelector.focusTextbox();
		}
		// If hiding, clear selection
		else {
			ZoteroPane.tagSelector.uninit();
			ZoteroPane.tagSelector = null;
		}
	};
	
	
	this.tagSelectorShown = function () {
		var collectionTreeRows = this.getCollectionTreeRows();
		if (!collectionTreeRows.length) return;
		var tagSelector = document.getElementById('zotero-tag-selector-container');
		return !tagSelector.hasAttribute('collapsed');
	};


	this.updateTagSelectorViewSettingsMenu = async function () {
		document.getElementById('show-automatic').toggleAttribute('checked', ZoteroPane.tagSelector.showAutomatic);
		document.getElementById('display-all-tags').toggleAttribute('checked', ZoteroPane.tagSelector.displayAllTags);
		document.getElementById('num-selected').label = ZoteroPane.tagSelector.label;
		var libraryID = ZoteroPane.tagSelector.libraryID;
		var library = Zotero.Libraries.get(libraryID);
		// 'Delete Automatic Tags in This Library' is per-library, so disable it when the
		// selection spans multiple libraries
		var enabled = !ZoteroPane.tagSelector.multiLibrary
			&& library.editable
			&& (await Zotero.Tags.getAutomaticInLibrary(libraryID)).length > 0;
		document.getElementById('delete-automatic-tags').disabled = !enabled;
	};
	
	
	/*
	 * Set the tags scope to the items in the current view
	 *
	 * Passed to the items tree to trigger on changes
	 */
	this.setTagScope = async function () {
		var collectionTreeRows = this.getCollectionTreeRows();
		if (self.tagSelectorShown()) {
			if (!ZoteroPane.tagSelector) {
				await this.initTagSelector();
			}
			if (collectionTreeRows.every(o => o.editable)) {
				ZoteroPane_Local.tagSelector.setMode('edit');
			}
			else {
				ZoteroPane_Local.tagSelector.setMode('view');
			}
			ZoteroPane_Local.tagSelector.onItemViewChanged({
				libraryID: collectionTreeRows[0].ref && collectionTreeRows[0].ref.libraryID,
				collectionTreeRows
			});
		}
	};
	
	this.onCollectionSelected = Zotero.serial(async function () {
		var collectionTreeRows = this.getCollectionTreeRows();
		if (!collectionTreeRows.length) {
			Zotero.debug('ZoteroPane.onCollectionSelected: No selected collection found');
			return;
		}

		// Only certain combinations of rows can be shown together in one items view.
		// Collections, saved searches, and library roots can be mixed freely, within or
		// across libraries, except that a library root can't be combined with a collection
		// or saved search -- a library already shows all of its items, so pairing it with
		// one of its own child collections/searches has no use case. Recently Read can be
		// combined only with other Recently Read rows (across libraries). All other special
		// views (Trash, Duplicates, etc.) can't be shown alongside anything else. The
		// visibility-group check enforces both the Recently Read restriction and the
		// feed/non-feed split: Recently Read and feeds are each their own group, so pairing
		// one with a collection (or with each other) spans two groups, which can't share an
		// items view. When the selected rows can't be shown together, drop everything except
		// the focused row and show just that. Selections spanning multiple libraries are
		// shown grouped by library in the items list.
		if (collectionTreeRows.length > 1) {
			let combinable = collectionTreeRows.every(
				row => row.isCollection() || row.isSearch() || row.isLibrary(true)
					|| row.isFeeds() || row.isRecentlyRead()
			);
			let mixesVisibilityGroups = new Set(
				collectionTreeRows.map(row => row.visibilityGroup)
			).size > 1;
			// A library root already shows all of its items, so don't combine it with a
			// collection or saved search (which share its visibility group)
			let mixesLibraryAndCollection = collectionTreeRows.some(row => row.isLibrary(true))
				&& collectionTreeRows.some(row => row.isCollection() || row.isSearch());
			if (!combinable || mixesVisibilityGroups || mixesLibraryAndCollection) {
				Zotero.debug("ZoteroPane.onCollectionSelected: Selected rows can't be shown "
					+ "together -- keeping only the focused row");
				// Drop all but the focused row. Don't await selectByID() here: it awaits
				// waitForSelect(), whose 'select' event can't fire until this handler
				// returns, so it would deadlock. Reducing the selection directly
				// re-triggers onCollectionSelected() with the single row.
				this.collectionsView.selection.select(this.collectionsView.selection.focused);
				return;
			}
		}

		if (this.itemsView?.collectionTreeRows
				&& Zotero.Utilities.arrayEquals(
					collectionTreeRows.map(r => r.id).sort(),
					this.itemsView.collectionTreeRows.map(r => r.id).sort()
				)) {
			Zotero.debug("ZoteroPane.onCollectionSelected: Collection selection hasn't changed");

			// Update enabled actions, in case editability has changed
			this._updateEnabledActionsForCollectionTreeRows(collectionTreeRows);
			return;
		}
		
		let advancedSearchDeck = document.getElementById('zotero-advanced-search-pane-deck');
		if (this.itemsView.collectionTreeRows[0]?.isSearch()
				&& advancedSearchDeck.state === 'open'
				&& advancedSearchDeck.selectedSearchType === 'saved'
				&& !(await this._confirmCloseSavedSearchEditor())) {
			// Revert the selection to just the search being edited, suppressing the
			// selection event so that this handler doesn't re-run and re-prompt
			this.collectionsView.selection.selectEventsSuppressed = true;
			try {
				let index = this.collectionsView.getRowIndexByID(this.itemsView.collectionTreeRows[0].id);
				if (index !== false) {
					this.collectionsView.selection.select(index);
				}
			}
			finally {
				this.collectionsView.selection.selectEventsSuppressed = false;
			}
			return;
		}
		
		// Rename tab
		let tabName = collectionTreeRows.length == 1
			? collectionTreeRows[0].getName()
			: Zotero.getString('tab-title-multiple-collections');
		Zotero_Tabs.rename('zotero-pane', tabName);
		
		// Clear quick search and tag selector when switching views
		document.getElementById('zotero-tb-search').onCollectionSelected();
		if (ZoteroPane.tagSelector) {
			ZoteroPane.tagSelector.clearTagSelection();
		}
		
		this._refreshAdvancedSearchPane(collectionTreeRows);
		this._updateEnabledActionsForCollectionTreeRows(collectionTreeRows);
		
		for (let collectionTreeRow of collectionTreeRows) {
			collectionTreeRow.setSearch('');
			if (ZoteroPane.tagSelector) {
				collectionTreeRow.setTags(ZoteroPane.tagSelector.getTagSelection());
			}

			// If item data not yet loaded for library, load it now.
			// Other data types are loaded at startup
			if (collectionTreeRow.isFeeds()) {
				var feedsToLoad = Zotero.Feeds.getAll().filter(feed => !feed.getDataLoaded('item'));
				if (feedsToLoad.length) {
					Zotero.debug("Waiting for items to load for feeds " + feedsToLoad.map(feed => feed.libraryID));
					ZoteroPane_Local.setItemsPaneMessage(Zotero.getString('pane.items.loading'));
					for (let feed of feedsToLoad) {
						await feed.waitForDataLoad('item');
					}
				}
			}
			else {
				var library = Zotero.Libraries.get(collectionTreeRow.ref.libraryID);
				if (!library.getDataLoaded('item')) {
					Zotero.debug("Waiting for items to load for library " + library.libraryID);
					ZoteroPane_Local.setItemsPaneMessage(Zotero.getString('pane.items.loading'));
					await library.waitForDataLoad('item');
				}
			}
		}
		
		await this.itemsView.changeCollectionTreeRows(collectionTreeRows);
		
		Zotero.Prefs.set('lastViewedFolder', collectionTreeRows[0].id);
		// The focused row is the one just clicked, whereas collectionTreeRows is in tree order
		let focusedRow = this.collectionsView.selectedTreeRow;
		if (focusedRow && focusedRow.isCollection()) {
			Zotero.Collections.addToRecent(focusedRow.ref);
		}
	});


	/**
	 * @param {Zotero.CollectionTreeRow[]} [collectionTreeRows] - During collection selection,
	 *     the newly selected rows, which aren't in the items view yet
	 */
	this._refreshAdvancedSearchPane = function (collectionTreeRows) {
		let deck = document.getElementById('zotero-advanced-search-pane-deck');

		deck.pane.refresh();

		let search = deck.state === 'closed' || deck.selectedSearchType !== 'temporary' || !deck.pane.active
			? null
			: deck.pane.search;
		if (collectionTreeRows) {
			for (let collectionTreeRow of collectionTreeRows) {
				collectionTreeRow.setAdvancedSearch(search);
			}
			return undefined;
		}
		// Apply via the items view, whose rows can be different objects from the
		// collection tree's current rows
		return this.itemsView.setFilter('advanced-search', search);
	};


	/**
	 * Prompt to save changes in the open saved-search editor and close it
	 *
	 * If the editor has no changes to save, or if the search being edited was deleted or
	 * trashed, leaving nothing to save the changes to, the editor is closed without a prompt.
	 *
	 * @return {Promise<Boolean>} - False if the user chose Cancel, leaving the editor open
	 */
	this._confirmCloseSavedSearchEditor = async function () {
		let deck = document.getElementById('zotero-advanced-search-pane-deck');
		let editedSearch = Zotero.Searches.get(deck.pane.editedSearchID);
		if (!editedSearch || editedSearch.deleted || !deck.pane.hasChanges) {
			await deck.pane.cancel();
			return true;
		}
		let result = Zotero.Prompt.confirm({
			window,
			title: Zotero.getString('saved-search-close-confirmation-title'),
			text: Zotero.getString('saved-search-close-confirmation-body'),
			button0: Zotero.Prompt.BUTTON_TITLE_SAVE,
			button1: Zotero.Prompt.BUTTON_TITLE_CANCEL,
			button2: Zotero.Prompt.BUTTON_TITLE_DONT_SAVE
		});
		switch (result) {
			case 0:
				await deck.pane.save();
				return true;
			case 1:
				return false;
			default:
				await deck.pane.cancel();
				return true;
		}
	};
	
	
	/**
	 * @param {'open' | 'collapsed' | 'closed'} state
	 * @param {Boolean} [skipRefresh=false] - Don't refresh the items view
	 */
	this.setAdvancedSearchState = async function (state, { skipRefresh = false } = {}) {
		let deck = document.getElementById('zotero-advanced-search-pane-deck');
		// Replacing or closing the saved-search editor discards its working copy, so
		// prompt to save changes first, as when switching collections
		if (deck.state === 'open' && deck.selectedSearchType === 'saved') {
			if (!(await this._confirmCloseSavedSearchEditor())) {
				return;
			}
			// The editor is now closed, which is all a close or collapse needs; only
			// opening the temporary pane continues
			if (state !== 'open') {
				return;
			}
		}
		let oldState = deck.state;
		deck.selectedSearchType = 'temporary';
		deck.state = state;
		
		let advancedSearchPane = deck.pane;

		document.getElementById('zotero-tb-search').updateMode();
		let refreshPromise;
		if (!skipRefresh && !(state === 'open' && oldState === 'collapsed'
				|| state === 'collapsed' && oldState === 'open')) {
			// State change changes displayed items - refresh the tree
			refreshPromise = this._refreshAdvancedSearchPane();
		}
		
		// Update the pane state synchronously, so that a state change initiated
		// while the refresh below is pending doesn't see a stale search
		if (state === 'closed') {
			advancedSearchPane.search = null;
		}
		else if (state === 'open') {
			Zotero_Tabs.select('zotero-pane');
			advancedSearchPane.focus();
		}
		
		await refreshPromise;
	};
	
	
	/**
	 * @param {'open' | 'collapsed' | 'closed'} state
	 */
	this.toggleAdvancedSearchState = async function (state) {
		let deck = document.getElementById('zotero-advanced-search-pane-deck');
		if (state === deck.state && deck.selectedSearchType !== 'saved') {
			// If we're trying to open the pane, and it's already open but not focused,
			// focus it
			if (state === 'open' && !deck.pane.matches(':focus-within')) {
				deck.pane.focus();
				return;
			}
			
			// Flip the state
			switch (state) {
				case 'open':
					state = 'closed';
					break;
				case 'collapsed':
				case 'closed':
					state = 'open';
					break;
			}
		}
		await this.setAdvancedSearchState(state);
	};


	/**
	 * Open the Advanced Search pane seeded from the quick search text, reproducing
	 * the current quick search mode as editable conditions.
	 *
	 * The quick search field is cleared, since its text now lives in the Advanced
	 * Search. Closing the Advanced Search resets to an unfiltered view rather than
	 * restoring the quick search.
	 *
	 * @param {String} searchText
	 * @param {String} [mode='fields'] - The quick search mode to reproduce
	 */
	this.openAdvancedSearchFromQuickSearch = async function (searchText, mode = 'fields') {
		// Split into words (keeping quoted phrases intact), as the quick search does
		let parts = Zotero.SearchConditions.parseSearchString(searchText);
		if (!parts.length) {
			await this.toggleAdvancedSearchState('open');
			return;
		}

		let deck = document.getElementById('zotero-advanced-search-pane-deck');
		let search = new Zotero.Search();
		let libraryID = this.getSelectedLibraryIDs()[0];
		if (libraryID) {
			search.libraryID = libraryID;
		}

		// Reproduce the quick search mode as editable conditions, one per word joined
		// with "all": Title/Creator/Year and All Fields & Tags each map to a single
		// condition, Everything to an "any" group of Any Field plus full-text.
		// Title/Creator/Year matches only top-level items, so set the result level to item.
		if (mode === 'titleCreatorYear') {
			search.addCondition('resultLevel', 'item');
		}
		for (let part of parts) {
			if (mode === 'everything') {
				search.addCondition('groupStart', 'true', '');
				search.addCondition('joinMode', 'any');
				search.addCondition('anyField', 'contains', part.text);
				search.addCondition('fulltextContent', 'contains', part.text);
				search.addCondition('groupEnd', 'true', '');
			}
			else if (mode === 'titleCreatorYear') {
				search.addCondition('titleCreatorYear', 'contains', part.text);
			}
			else {
				search.addCondition('anyField', 'contains', part.text);
			}
		}

		// Show the Advanced Search and seed it, without yet touching the items list,
		// so that the quick search results stay visible until they're replaced below
		deck.selectedSearchType = 'temporary';
		deck.state = 'open';
		deck.pane.search = search;
		deck.pane.refresh();

		// Clear the quick search text and every selected row's filter (without their own
		// refresh), so the field doesn't flash empty and closing Advanced Search returns
		// to an unfiltered view. The submit() below replaces the results in place.
		let searchBox = document.getElementById('zotero-tb-search');
		searchBox.updateMode();
		searchBox.value = '';
		for (let collectionTreeRow of this.itemsView.collectionTreeRows) {
			collectionTreeRow.setSearch('');
		}

		Zotero_Tabs.select('zotero-pane');
		await deck.pane.submit();
		// Focus the first condition so the user can refine the seeded search
		deck.pane.focus();
	};


	/**
	 * @param {'open' | 'closed'} state
	 */
	this.setSavedSearchEditorState = async function (state) {
		let collectionTreeRow = this.getCollectionTreeRows()[0];
		if (state === 'open' && !collectionTreeRow.isSearch()) {
			throw new Error('Cannot show saved search editor outside search row');
		}
		
		let deck = document.getElementById('zotero-advanced-search-pane-deck');
		deck.selectedSearchType = 'saved';
		deck.state = state;
		
		if (state === 'open') {
			deck.pane.search = collectionTreeRow.ref;
		}

		document.getElementById('zotero-tb-search').updateMode();
		let refreshPromise = this._refreshAdvancedSearchPane();
		if (state === 'open') {
			deck.pane.focus();
		}
		await refreshPromise;
	};


	this.openAdvancedSearchWindow = function () {
		Zotero.debug(`ZoteroPane.openAdvancedSearchWindow() is deprecated -- use ZoteroPane.toggleAdvancedSearchState() instead`);
		this.toggleAdvancedSearchState('open');
	};
	
	
	/**
	 * Enable or disable toolbar icons, menu options, and commands as necessary
	 */
	this._updateEnabledActionsForCollectionTreeRows = function (collectionTreeRows) {
		const disableIfNoEdit = [
			"menu_newItem",
			"cmd_zotero_addByIdentifier",
			"menu_attachmentAdd",
			"menu_noteAdd",
			
			"cmd_zotero_newCollection",
			"cmd_zotero_import",
			"cmd_zotero_importFromClipboard",
			
			"cmd_zotero_newStandaloneFileAttachment",
			"cmd_zotero_newStandaloneLinkedFileAttachment",
			"cmd_zotero_newChildFileAttachment",
			"cmd_zotero_newChildLinkedFileAttachment",
			"cmd_zotero_newChildURLAttachment",
			"cmd_zotero_newStandaloneNote",
			"cmd_zotero_newChildNote",
			
			"zotero-tb-add",
			"zotero-tb-add-to-record",
		];
		// Disable item/collection creation when selected rows span multiple libraries
		let multipleLibraries = new Set(
			collectionTreeRows.map(o => (o.isFeeds() ? -1 : o.ref.libraryID))
		).size > 1;

		for (let i = 0; i < disableIfNoEdit.length; i++) {
			let command = disableIfNoEdit[i];
			let el = document.getElementById(command);
			if (!el) continue;
			
			// If a trash is selected, new collection depends on the
			// editability of the library
			if (collectionTreeRows[0].isTrash() && command == 'cmd_zotero_newCollection') {
				var overrideEditable = Zotero.Libraries.get(collectionTreeRows[0].ref.libraryID).editable;
			}
			else {
				var overrideEditable = false;
			}
			
			// Don't allow normal buttons in My Publications, because things need to
			// be dragged and go through the wizard
			let forceDisable = collectionTreeRows[0].isPublications()
				&& command != 'cmd_zotero_newCollection'
				&& command != 'zotero-tb-add-to-record';
			
			if ((collectionTreeRows.every(o => o.editable) || overrideEditable)
					&& !forceDisable && !multipleLibraries) {
				if(el.hasAttribute("disabled")) el.removeAttribute("disabled");
			} else {
				el.setAttribute("disabled", "true");
			}
		}
	};
	
	
	this.getCollectionTreeRow = function () {
		if (!this.collectionsView) {
			return false;
		}
		this.collectionsView._requireSingleSelection("ZoteroPane.getCollectionTreeRow()",
			"ZoteroPane.getCollectionTreeRows()");
		return this.getCollectionTreeRows()[0] || false;
	}
	
	
	/**
	 * return {CollectionTreeRow[]}
	 */
	this.getCollectionTreeRows = function () {
		if (!this.collectionsView) {
			return [];
		}
		// selection.selected is in click order -- return rows in collections-list order
		return [...this.collectionsView.selection.selected]
			.sort((a, b) => a - b)
			.map(index => this.collectionsView.getRow(index));
	}
	
	
	/**
	 * @return {Promise<Boolean>} - Promise that resolves to true if an item was selected,
	 *                              or false if not (used for tests, though there could possibly
	 *                              be a better test for whether the item pane changed)
	 */
	this.itemSelected = function () {
		return async function () {
			if (!this.itemsView || !this.itemsView.selection) {
				Zotero.debug("Items view not available in itemSelected", 2);
				return false;
			}
			let collectionTreeRows = this.getCollectionTreeRows();
			// I don't think this happens in normal usage, but it can happen during tests
			if (!collectionTreeRows.length) {
				return false;
			}
			
			var selectedItems = this.itemsView.getSelectedObjects();
			
			// The Add to Record menu only applies to one record (or one child
			// with a parent), independent of whether its commands are enabled.
			this.updateAddToRecordButton();

			// Display buttons at top of item pane depending on context. This needs to run even if the
			// selection hasn't changed, because the selected items might have been modified.
			this.itemPane.data = selectedItems;
			this.itemPane.collectionTreeRows = collectionTreeRows;
			this.itemPane.itemsView = this.itemsView;
			this.itemPane.editable = this.collectionsView.editable;
			this.itemPane.updateItemPaneButtons(selectedItems);
			
			// Tab selection observer in standalone.js makes sure that
			// updateQuickCopyCommands is called
			if (Zotero_Tabs.selectedType == 'library') {
				this.updateQuickCopyCommands(selectedItems);
			}
			
			// Check if selection has actually changed. The onselect event that calls this
			// can be called in various situations where the selection didn't actually change,
			// such as whenever selectEventsSuppressed is set to false.
			var ids = selectedItems.map(item => item.treeViewID);
			ids.sort();
			if (ids.length && Zotero.Utilities.arrayEquals(_lastSelectedItems, ids)) {
				return false;
			}
			_lastSelectedItems = ids;
			
			return this.itemPane.render();
		}.bind(this)()
		.catch((e) => {
			Zotero.logError(e);
			Zotero.crash();
			throw e;
		});
	}
	
	this.updateAddToRecordButton = function () {
		let button = document.getElementById('zotero-tb-add-to-record');
		if (!button) {
			return;
		}
		let items = this.getSelectedItems();
		let item = items.length == 1 ? items[0] : null;
		let applicable = this.canEdit()
			&& item
			&& (item.isRegularItem() || !item.isTopLevelItem());
		button.toggleAttribute('disabled', !applicable);
	};

	this.updateAddToRecordMenu = function (event, popup) {
		if (event.target !== popup) {
			return;
		}
		let items = this.getSelectedItems();
		let item = items.length == 1 ? items[0] : null;
		let canEdit = this.canEdit();
		let canAddNote = canEdit
			&& item
			&& (item.isRegularItem() || !item.isTopLevelItem());
		let canAttach = canEdit && item && item.isRegularItem();
		let canEditFiles = this.canEditFiles();
		let commandsEnabled = [
			['cmd_zotero_newChildNote', canAddNote],
			['cmd_zotero_newChildFileAttachment', canAttach && canEditFiles],
			['cmd_zotero_newChildLinkedFileAttachment', canAttach && canEditFiles],
			['cmd_zotero_newChildURLAttachment', canAttach],
		];
		for (let [command, enabled] of commandsEnabled) {
			let element = document.getElementById(command);
			if (element) {
				element.toggleAttribute('disabled', !enabled);
			}
		}
	};

	this.updateAddAttachmentMenu = function (event, popup) {
		if (event.target !== popup) {
			return;
		}
		if (!this.canEdit()) {
			for (let node of popup.childNodes) {
				if (node.tagName == 'menuitem') {
					node.disabled = true;
				}
			}
			return;
		}
		
		var items = ZoteroPane.getSelectedItems();
		var oneItemSelected = items.length == 1 && items[0].isRegularItem();
		var canEditFiles = this.canEditFiles();
		var commandsEnabled = [
			['cmd_zotero_newStandaloneFileAttachment', canEditFiles],
			['cmd_zotero_newStandaloneLinkedFileAttachment', canEditFiles],
			['cmd_zotero_newChildFileAttachment', oneItemSelected && canEditFiles],
			['cmd_zotero_newChildLinkedFileAttachment', oneItemSelected && canEditFiles],
			['cmd_zotero_newChildURLAttachment', oneItemSelected],
		];
		for (let command of commandsEnabled) {
			document.getElementById(command[0]).toggleAttribute('disabled', !command[1]);
		}

		Zotero.MenuManager.updateMenuPopup(
			popup,
			"main/library/addAttachment",
			{
				event,
				getContext: () => ({
					items,
					tabType: "library",
					tabSubType: undefined,
					tabID: "zotero-pane",
				})
			}
		);
	};
	
	/**
	 * @return {Promise}
	 */
	this.updateNewNoteMenu = function (event, popup) {
		if (event.target !== popup) {
			return;
		}
		var items = ZoteroPane_Local.getSelectedItems();
		var cmd = document.getElementById('cmd_zotero_newChildNote');
		cmd.setAttribute("disabled", !this.canEdit() ||
			!(items.length == 1 && (items[0].isRegularItem() || !items[0].isTopLevelItem())));
		
		Zotero.MenuManager.updateMenuPopup(
			popup,
			"main/library/addNote",
			{
				event,
				getContext: () => ({
					items,
					tabType: "library",
					tabSubType: undefined,
					tabID: "zotero-pane",
				})
			}
		);
	};
	
	/**
	 * Update the <command> elements that control the shortcut keys and the enabled state of the
	 * "Copy Citation"/"Copy Bibliography"/"Copy as"/"Copy Note" menu options. When disabled, the shortcuts are
	 * still caught in handleKeyPress so that we can show an alert about not having references selected.
	 */
	this.updateQuickCopyCommands = function (selectedItems) {
		let canCopy = false;
		// If all items are notes/attachments and at least one note is not empty
		if (selectedItems.every(item => item.isNote() || item.isAttachment())) {
			if (selectedItems.some(item => item.note)) {
				canCopy = true;
			}
		}
		else {
			let format = Zotero.QuickCopy.getFormatFromURL(Zotero.QuickCopy.lastActiveURL);
			format = Zotero.QuickCopy.unserializeSetting(format);
			if (format.mode == 'bibliography') {
				canCopy = selectedItems.some(item => item.isRegularItem() || item.isAnnotation());
			}
			else {
				canCopy = true;
			}
		}
		
		document.getElementById('cmd_zotero_copyCitation').toggleAttribute('disabled', !canCopy);
		document.getElementById('cmd_zotero_copyBibliography').toggleAttribute('disabled', !canCopy);
		document.getElementById('cmd_zotero_copyAnnotation').toggleAttribute('disabled', !canCopy);
	};
	
	
	/**
	 * @return {Promise}
	 */
	this.reindexItem = async function () {
		var items = this.getSelectedItems();
		if (!items) {
			return;
		}
		
		var itemIDs = [];

		for (var i=0; i<items.length; i++) {
			itemIDs.push(items[i].id);
		}
		
		await Zotero.FullText.indexItems(itemIDs, { complete: true });
		await document.getElementById('zotero-attachment-box').updateItemIndexedState();
	};
	
	
	/**
	 * @return {Promise<Zotero.Item>} - The new Zotero.Item
	 */
	this.duplicateSelectedItem = async function () {
		var self = this;
		if (!self.canEdit()) {
			self.displayCannotEditLibraryMessage();
			return;
		}
		
		var item = self.getSelectedItems()[0];
		if (item.isNote()
			&& !((await Zotero.Notes.ensureEmbeddedImagesAreAvailable(item)))
			&& !Zotero.Notes.promptToIgnoreMissingImage()) {
			return;
		}
		
		var newItem;
		
		await Zotero.DB.executeTransaction(async function () {
			newItem = item.clone();
			// If in collections, add new item to all selected collections
			// that the original item belongs to
			if (newItem.isTopLevelItem()) {
				let collectionIDs = self.getCollectionTreeRows()
					.filter(r => r.isCollection() && item.inCollection(r.ref.id))
					.map(r => r.ref.id);
				if (collectionIDs.length) {
					newItem.setCollections(collectionIDs);
				}
			}
			await newItem.save();
			if (item.isNote() && Zotero.Libraries.get(newItem.libraryID).filesEditable) {
				await Zotero.Notes.copyEmbeddedImages(item, newItem);
			}
			for (let relItemKey of item.relatedItems) {
				try {
					let relItem = await Zotero.Items.getByLibraryAndKeyAsync(item.libraryID, relItemKey);
					if (relItem.addRelatedItem(newItem)) {
						await relItem.save({
							skipDateModifiedUpdate: true
						});
					}
				}
				catch (e) {
					Zotero.logError(e);
				}
			}
		});
		
		await self.selectItem(newItem.id);
		
		return newItem;
	};
	

	this.duplicateAndConvertSelectedItem = async function () {
		if (this.getSelectedItems().length != 1
				|| !['book', 'bookSection'].includes(this.getSelectedItems()[0].itemType)) {
			throw new Error('duplicateAndConvertSelectedItem requires a single book or bookSection to be selected');
		}

		let authorCreatorType = Zotero.CreatorTypes.getID('author');
		let bookAuthorCreatorType = Zotero.CreatorTypes.getID('bookAuthor');
		
		let original = this.getSelectedItems()[0];
		let duplicate = await this.duplicateSelectedItem();
		if (!duplicate) return null;
		
		// TODO: Move this logic to duplicateSelectedItem() with a `targetItemType` flag to avoid
		// extra saves?
		if (duplicate.itemType == 'book') {
			duplicate.setType(Zotero.ItemTypes.getID('bookSection'));
			for (let i = 0; i < duplicate.numCreators(); i++) {
				let creator = duplicate.getCreator(i);
				if (creator.creatorTypeID == authorCreatorType) {
					creator.creatorTypeID = bookAuthorCreatorType;
				}
				duplicate.setCreator(i, creator);
			}
			// Remove related-item relations to other book sections of this book
			for (let relItemKey of [...duplicate.relatedItems]) {
				let relItem = await Zotero.Items.getByLibraryAndKeyAsync(
					duplicate.libraryID, relItemKey
				);
				if (relItem.itemType == 'bookSection'
						&& relItem.getField('bookTitle') == original.getField('title')) {
					duplicate.removeRelatedItem(relItem);
					relItem.removeRelatedItem(duplicate);
					await relItem.saveTx();
				}
			}
		}
		else {
			duplicate.setField('title', false); // So bookTitle becomes title
			duplicate.setType(Zotero.ItemTypes.getID('book'));
			// Get creators from the original item because setType() will have changed the types
			let creators = original.getCreators()
				// Remove authors of the individual book section
				.filter(creator => creator.creatorTypeID !== authorCreatorType);
			for (let creator of creators) {
				if (creator.creatorTypeID == bookAuthorCreatorType) {
					creator.creatorTypeID = authorCreatorType;
				}
			}
			duplicate.setCreators(creators);
		}
		
		duplicate.setField('abstractNote', '');
		duplicate.setField('DOI', '');

		duplicate.addRelatedItem(original);
		original.addRelatedItem(duplicate);
		
		await original.saveTx({ skipDateModifiedUpdate: true });
		await duplicate.saveTx();
		
		ZoteroPane.itemPane.querySelector("info-box").getTitleField().focus();
		return duplicate;
	};
	

	/**
	 * Return whether every selected item can be deleted from the current
	 * collection context (library, trash, collection, etc.).
	 *
	 * @return {Boolean}
	 */
	this.canDeleteSelectedItems = function () {
		let collectionTreeRows = this.getCollectionTreeRows();
		if (collectionTreeRows[0].isTrash()) {
			for (let index of this.itemsView.selection.selected) {
				while (index != -1 && !this.itemsView.getRow(index).ref.deleted) {
					index = this.itemsView.getParentIndex(index);
				}
				if (index == -1) {
					return false;
				}
			}
		}
		else if (collectionTreeRows[0].isShare()) {
			return false;
		}
		// If multiple items are selected and only some are annotations, disallow delete unless we
		// are in the trash, in which case any selected item can be erased
		let selected = this.itemsView.getSelectedItems();
		if (!selected.every(item => item.isAnnotation())
			&& selected.some(item => item.isAnnotation())) {
			return collectionTreeRows[0].isTrash();
		}
		return true;
	};

	
	this.deleteSelectedItem = function () {
		Zotero.debug("ZoteroPane_Local.deleteSelectedItem() is deprecated -- use ZoteroPane_Local.deleteSelectedItems()");
		this.deleteSelectedItems();
	}
	
	/*
	 * Remove, trash, or delete item(s), depending on context
	 *
	 * @param  {Boolean}  [force=false]     Trash or delete even if in a collection or search,
	 *                                      or trash without prompt in library
	 * @param  {Boolean}  [fromMenu=false]  If triggered from context menu, which always prompts for deletes
	 */
	this.deleteSelectedItems = async function (force, fromMenu) {
		if (!this.itemsView || !this.itemsView.selection.count) {
			return;
		}
		var collectionTreeRows = this.getCollectionTreeRows();
		
		if (!collectionTreeRows[0].isTrash() && !collectionTreeRows[0].isBucket() && !this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		var toTrash = {
			title: Zotero.getString('pane.items.trash.title'),
			text: Zotero.getString(
				'pane.items.trash' + (this.itemsView.selection.count > 1 ? '.multiple' : '')
			)
		};
		var toDelete = {
			title: Zotero.getString('pane.items.delete.title'),
			text: Zotero.getString(
				'pane.items.delete' + (this.itemsView.selection.count > 1 ? '.multiple' : '')
			)
		};
		var toRemove = {
			title: Zotero.getString('pane.items.remove.title'),
			text: Zotero.getString(
				'pane.items.remove' + (this.itemsView.selection.count > 1 ? '.multiple' : '')
			)
		};

		if (!this.canDeleteSelectedItems()) {
			return;
		}
		var prompt;
		// Backspace on annotation items = prompt to erase
		if (this.itemsView.getSelectedItems().every(item => item.isAnnotation())) {
			prompt = toDelete;
		}
		else if (collectionTreeRows[0].isPublications()) {
			let toRemoveFromPublications = {
				title: Zotero.getString('pane.items.removeFromPublications.title'),
				text: Zotero.getString(
					'pane.items.removeFromPublications' + (this.itemsView.selection.count > 1 ? '.multiple' : '')
				)
			};
			prompt = force ? toTrash : toRemoveFromPublications;
		}
		else if (collectionTreeRows[0].isRecentlyRead()) {
			prompt = force ? toTrash : toRemove;
		}
		else if (collectionTreeRows[0].isLibrary(true)
				|| collectionTreeRows.some(row => row.isSearch())
				|| collectionTreeRows[0].isUnfiled()
				|| collectionTreeRows[0].isRetracted()
				|| collectionTreeRows[0].isDuplicates()) {
			// In library, don't prompt if meta key was pressed
			prompt = (force && !fromMenu) ? false : toTrash;
		}
		else if (collectionTreeRows.every(row => row.isCollection())) {
			if (force) {
				prompt = toTrash;
			}
			else {
				// Ignore unmodified action if only child items are selected
				if (this.itemsView.getSelectedItems().every(item => !item.isTopLevelItem())) {
					return;
				}

				// If unmodified, recursiveCollections is true, and items are in
				// descendant collections (even if also in the selected collection),
				// prompt to remove from all
				if (Zotero.Prefs.get('recursiveCollections')) {
					// Removal recurses into the descendants of every selected collection
					// (see CollectionViewItemTree), so check all of them when deciding
					// whether to show the recursive-removal prompt
					let descendantIDs = collectionTreeRows
						.filter(row => row.isCollection())
						.flatMap(row => row.ref.getDescendents(false, 'collection').map(({ id }) => id));
					let inSubcollection = descendantIDs
						.some(id => this.itemsView.getSelectedItems()
							.some(item => item.inCollection(id)));
					if (inSubcollection) {
						var prompt = {
							title: Zotero.getString('pane.items.removeRecursive.title'),
							text: Zotero.getString(
								'pane.items.removeRecursive' + (this.itemsView.selection.count > 1 ? '.multiple' : '')
							)
						};
					}
					else {
						var prompt = toRemove;
					}
				}
				else {
					prompt = toRemove;
				}
			}
		}
		else if (collectionTreeRows[0].isTrash() || collectionTreeRows[0].isBucket()) {
			prompt = toDelete;
		}
		
		if (!prompt || Services.prompt.confirm(window, prompt.title, prompt.text)) {
			await this.itemsView.deleteSelection(force);
		}
	}
	
	
	this.mergeSelectedItems = function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		this.itemPane.mode = "duplicates";
		
		// Initialize the merge pane with the selected items
		this.itemPane._duplicatesPane.setItems(this.getSelectedItems());
	};
	
	
	this.relateSelectedItems = async function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		let selectedItems = this.getSelectedItems();
		let saveOptions = {
			skipDateModifiedUpdate: true
		};
		await Zotero.DB.executeTransaction(async () => {
			Zotero.UndoHistory.stageAction('undo-action-add-related');
			for (let index1 = 0; index1 < selectedItems.length; index1++) {
				for (let index2 = index1 + 1; index2 < selectedItems.length; index2++) {
					let item1 = selectedItems[index1];
					let item2 = selectedItems[index2];
					item1.addRelatedItem(item2);
					item2.addRelatedItem(item1);
					await item1.save(saveOptions);
					await item2.save(saveOptions);
				}
			}
		});
	};
	
	
	this.deleteSelectedCollection = async function (deleteItems) {
		var collectionTreeRows = this.getCollectionTreeRows();
		if (!collectionTreeRows.length) {
			return;
		}
		
		// Don't allow deleting libraries
		if (collectionTreeRows.some(o => o.isLibrary(true)) && !collectionTreeRows.every(o => o.isFeed())) {
			return;
		}
		
		// Remove virtual duplicates collection
		if (collectionTreeRows[0].isDuplicates()) {
			this.setVirtual(collectionTreeRows[0].ref.libraryID, 'duplicates', false);
			return;
		}
		// Remove virtual unfiled collection
		else if (collectionTreeRows[0].isUnfiled()) {
			this.setVirtual(collectionTreeRows[0].ref.libraryID, 'unfiled', false);
			return;
		}
		// Remove virtual recently read collection
		else if (collectionTreeRows[0].isRecentlyRead()) {
			this.setVirtual(collectionTreeRows[0].ref.libraryID, 'recentlyRead', false);
			return;
		}
		// Remove virtual retracted collection
		else if (collectionTreeRows[0].isRetracted()) {
			this.setVirtual(collectionTreeRows[0].ref.libraryID, 'retracted', false);
			return;
		}
		// Hide "My Publications"
		else if (collectionTreeRows[0].isPublications()) {
			this.setVirtual(collectionTreeRows[0].ref.libraryID, 'publications', false);
			return;
		}
		
		if (!this.canEdit() && !collectionTreeRows[0].isFeedsOrFeed()) {
			this.displayCannotEditLibraryMessage();
			return;
		}

		// A mixed-type selection (e.g., a collection and a saved search) has no
		// coherent confirmation, so only delete a homogeneous selection
		if (collectionTreeRows.length > 1
				&& !collectionTreeRows.every(r => r.type === collectionTreeRows[0].type)) {
			return;
		}

		var ps = Services.prompt;
		buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING
			+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL;
		var title, message;
		var count = collectionTreeRows.length;
		// Work out the required title and message
		if (collectionTreeRows[0].isCollection()) {
			if (deleteItems) {
				[title, message] = await document.l10n.formatValues([
					{ id: 'collections-delete-with-items-title', args: { count } },
					{ id: 'collections-delete-with-items-message', args: { count } },
				]);
			}
			else {
				let keepItems;
				[title, message, keepItems] = await document.l10n.formatValues([
					{ id: 'collections-delete-title', args: { count } },
					{ id: 'collections-delete-message', args: { count } },
					{ id: 'collections-delete-keep-items', args: { count } },
				]);
				message = message + "\n\n" + keepItems;
			}
		}
		else if (collectionTreeRows[0].isFeed()) {
			title = Zotero.getString('pane.feed.deleteWithItems.title');
			message = Zotero.getString('pane.feed.deleteWithItems');
		}
		else if (collectionTreeRows[0].isSearch()) {
			[title, message] = await document.l10n.formatValues([
				{ id: 'collections-delete-search-title', args: { count } },
				{ id: 'collections-delete-search-message', args: { count } },
			]);
		}
			
		// Display prompt
		var index = ps.confirmEx(
			null,
			title,
			message,
			buttonFlags,
			title,
			"", "", "", {}
		);
		if (index == 0) {
			return this.collectionsView.deleteSelection(deleteItems);
		}
	}

	this.clearAllLastRead = async function () {
		let collectionTreeRows = this.getCollectionTreeRows();
		if (collectionTreeRows.length != 1 || !collectionTreeRows[0].isRecentlyRead()) {
			return;
		}

		let result = Services.prompt.confirm(
			window,
			Zotero.getString('general.warning'),
			Zotero.getString('recently-read-clear-all-confirm')
		);
		if (!result) {
			return;
		}

		await Zotero.Items.clearAllLastRead(collectionTreeRows[0].ref.libraryID);
	};


	/**
	 * Check whether every selected item can be restored from trash
	 *
	 * @return {Boolean}
	 */
	this.canRestoreSelectedItems = function () {
		if (!this.getCollectionTreeRows()[0].isTrash()) {
			return false;
		}

		return this.getSelectedObjects().some(o => o.deleted);
	};
	
	
	/**
	 * @return {Promise}
	 */
	this.restoreSelectedItems = async function () {
		let selectedObjects = this.getSelectedObjects();
		if (!selectedObjects.length) {
			return;
		}

		let isSelected = object => selectedObjects.includes(object);

		await Zotero.DB.executeTransaction(async () => {
			let undoAction;
			if (selectedObjects.every(o => o instanceof Zotero.Item)) {
				undoAction = 'undo-action-restore-items';
			}
			else if (selectedObjects.every(o => o instanceof Zotero.Collection)) {
				undoAction = 'undo-action-restore-collection';
			}
			else {
				undoAction = 'undo-action-restore-objects';
			}
			Zotero.UndoHistory.stageAction(undoAction, { count: selectedObjects.length });

			for (let row = 0; row < this.itemsView.rowCount; row++) {
				// Only look at top-level items
				if (this.itemsView.getLevel(row) !== 0
						|| !this.itemsView.getRow(row).isObjectRow) {
					continue;
				}

				let parent = this.itemsView.getRow(row).ref;
				let childIDs = [];
				let subcollections = [];
				if (parent instanceof Zotero.Collection) {
					// If the restored item is a collection, restore its subcollections too
					if (isSelected(parent)) {
						subcollections = parent.getDescendents(false, 'collection', true).map(col => col.id);
					}
				}
				else {
					if (!parent.isNote()) {
						childIDs.push(...parent.getNotes(true));
					}
					if (!parent.isAttachment()) {
						childIDs.push(...parent.getAttachments(true));
					}
				}
				let childItems = Zotero.Items.get(childIDs);
				if (isSelected(parent)) {
					if (parent.deleted) {
						parent.deleted = false;
						await parent.save();
					}

					let noneSelected = !childItems.some(isSelected);
					let allChildren = childItems.concat(Zotero.Collections.get(subcollections));
					for (let child of allChildren) {
						if ((noneSelected || isSelected(child)) && child.deleted) {
							child.deleted = false;
							await child.save();
						}
					}
				}
				else {
					for (let child of childItems) {
						if (isSelected(child) && child.deleted) {
							child.deleted = false;
							await child.save();
						}
					}
				}
			}
		});
	};
	
	
	/**
	 * @return {Promise}
	 */
	this.emptyTrash = async function () {
		var libraryID = this.getSelectedLibraryIDs()[0];
		
		var result = Services.prompt.confirm(
			null,
			"",
			Zotero.getString('pane.collections.emptyTrash') + "\n\n"
				+ Zotero.getString('general.actionCannotBeUndone')
		);
		if (result) {
			Zotero.showZoteroPaneProgressMeter(null, true);
			try {
				let deletedSearches = await Zotero.Searches.getDeleted(libraryID, true);
				await Zotero.Searches.erase(deletedSearches);
				let deletedCollections = await Zotero.Collections.getDeleted(libraryID, true);
				await Zotero.Collections.erase(deletedCollections);
				await Zotero.Items.emptyTrash(
					libraryID,
					{
						onProgress: (progress, progressMax) => {
							var percentage = Math.round((progress / progressMax) * 100);
							Zotero.updateZoteroPaneProgressMeter(percentage);
						}
					}
				);
			}
			finally {
				Zotero.hideZoteroPaneOverlays();
			}
			await Zotero.purgeDataObjects();
			Zotero.UndoHistory.clear();
		}
	};
	
	
	// Currently only works on searches
	this.duplicateSelectedCollection = async function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}

		var row = this.getCollectionTreeRows()[0];
		if (!row) {
			return;
		}
		
		let o = row.ref.clone();
		o.name = await row.ref.ObjectsClass.getNextName(row.ref.libraryID, o.name);
		await o.saveTx();
	};
	
	
	this.editSelectedCollection = async function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}

		var row = this.getCollectionTreeRows()[0];
		if (row) {
			if (row.isCollection()) {
				this.collectionsView.startEditing(row);
			}
			else {
				this.setSavedSearchEditorState('open');
			}
		}
	};

	// Move selected collection to specified target collection or library.
	// Target has to be in the same library as the currently selected collection.
	this.moveCollection = async (target) => {
		let selected = this.getSelectedCollections()[0];
		if (!selected) return;

		if (target.libraryID !== selected.libraryID) {
			throw new Error("Moving collections is only possible within the same library.");
		}
		if (target instanceof Zotero.Library) {
			selected.parentID = null;
		}
		else {
			selected.parentID = target.id;
		}
		
		await selected.saveTx({ undoAction: 'undo-action-move-collection' });
	};

	// Copy selected collection into another collection or library.
	// Partially, a replication of drag-drop mechanism from CollectionTree.onDrop.
	this.copyCollection = async (target) => {
		let selected = this.getSelectedCollections()[0];
		if (!selected) return;

		let targetTreeRowID = `L${target.libraryID}`;
		if (target instanceof Zotero.Collection) {
			targetTreeRowID = `C${target.id}`;
			// Make sure the row is actually visible
			await ZoteroPane.collectionsView.expandToCollection(target.id);
		}
		let targetTreeRowIndex = ZoteroPane.collectionsView.getRowIndexByID(targetTreeRowID);
		let targetTreeRow = ZoteroPane.collectionsView.getRow(targetTreeRowIndex);
		let copyOptions = {
			tags: Zotero.Prefs.get('groups.copyTags'),
			childNotes: Zotero.Prefs.get('groups.copyChildNotes'),
			childLinks: Zotero.Prefs.get('groups.copyChildLinks'),
			childFileAttachments: Zotero.Prefs.get('groups.copyChildFileAttachments'),
			annotations: Zotero.Prefs.get('groups.copyAnnotations'),
		};
		ZoteroPane.collectionsView.executeCollectionCopy({
			collection: selected,
			targetCollectionID: target instanceof Zotero.Collection ? target.id : null,
			targetLibraryID: target.libraryID,
			targetTreeRow,
			copyOptions
		});
	};

	this.toggleSelectedItemsRead = async function () {
		await Zotero.FeedItems.toggleReadByID(this.getSelectedItems(true));
	};

	this.markFeedRead = async function () {
		var rows = this.getCollectionTreeRows();
		if (!rows.length) return;

		let feeds = rows.some(row => row.isFeeds()) ? Zotero.Feeds.getAll() : rows.map(row => row.ref);
		for (let feed of feeds) {
			let feedItemIDs = await Zotero.FeedItems.getAll(feed.libraryID, true, false, true);
			await Zotero.FeedItems.toggleReadByID(feedItemIDs, true);
		}
	};

	
	this.editSelectedFeed = async function () {
		var rows = this.getCollectionTreeRows();
		if (!rows.length) return;
		var row = rows[0];
		
		let feed = row.ref;
		let data = {
			url: feed.url,
			title: feed.name,
			ttl: feed.refreshInterval,
			cleanupReadAfter: feed.cleanupReadAfter,
			cleanupUnreadAfter: feed.cleanupUnreadAfter
		};
		
		window.openDialog('chrome://zotero/content/feedSettings.xhtml',
			null, 'centerscreen, modal', data);
		if (data.cancelled) return;
		
		feed.name = data.title;
		feed.refreshInterval = data.ttl;
		feed.cleanupReadAfter = data.cleanupReadAfter;
		feed.cleanupUnreadAfter = data.cleanupUnreadAfter;
		await feed.saveTx();
		Zotero_Tabs.rename("zotero-pane", feed.name);
	};
	
	this.refreshFeed = function () {
		var row = this.getCollectionTreeRows()[0];
		if (!row) return;
		
		let feed = row.ref;
		
		return feed.updateFeed();
	}
	
	
	this.copySelectedItemsToClipboard = function (asCitations) {
		var items = [];
		let itemIDs = this.getSelectedItems(true);
		// Get selected item IDs in the item tree order
		itemIDs = this.getSortedItems(true).filter(id => itemIDs.includes(id));
		items = Zotero.Items.get(itemIDs);
		
		if (!items.length) {
			return;
		}
		
		var format = Zotero.QuickCopy.getFormatFromURL(Zotero.QuickCopy.lastActiveURL);
		if (items.every(item => item.isNote() || item.isAttachment())) {
			format = Zotero.QuickCopy.getNoteFormat();
		}
		format = Zotero.QuickCopy.unserializeSetting(format);
		
		// In bibliography mode, remove notes and attachments
		if (format.mode == 'bibliography') {
			items = items.filter(item => item.isRegularItem());
		}
		
		// DEBUG: We could copy notes via keyboard shortcut if we altered
		// Z_F_I.copyItemsToClipboard() to use Z.QuickCopy.getContentFromItems(),
		// but 1) we'd need to override that function's drag limit and 2) when I
		// tried it the OS X clipboard seemed to be getting text vs. HTML wrong,
		// automatically converting text/html to plaintext rather than using
		// text/unicode. (That may be fixable, however.)
		//
		// This isn't currently shown, because the commands are disabled when not relevant, so this
		// function isn't called
		if (!items.length) {
			Services.prompt.alert(null, "", Zotero.getString("fileInterface.noReferencesError"));
			return;
		}
		
		// determine locale preference
		var locale = format.locale ? format.locale : Zotero.Prefs.get('export.quickCopy.locale');
		
		if (format.mode == 'bibliography') {
			Zotero_File_Interface.copyItemsToClipboard(
				items, format.id, locale, format.contentType == 'html', asCitations
			);
		}
		else if (format.mode == 'export') {
			// Copy citations doesn't work in export mode
			if (asCitations) {
				return;
			}
			else {
				Zotero_File_Interface.exportItemsToClipboard(items, format);
			}
		}
	}
	
	
	this.clearQuicksearch = async function (skipSearchRun) {
		var search = document.getElementById('zotero-tb-search');
		if (search.searchTextbox.value !== '') {
			search.searchTextbox.value = '';
			if (!skipSearchRun) {
				await this.search();
			}
			return true;
		}
		return false;
	};
	
	
	/**
	 * Some keys trigger an immediate search
	 */
	this.handleSearchKeypress = function (textbox, event) {
		if (event.keyCode == event.DOM_VK_ESCAPE) {
			if (textbox.searchTextbox.value) {
				textbox.searchTextbox.value = '';
				this.search();
			}
			else {
				this.itemsView?.focus();
			}
		}
		else if (event.keyCode == event.DOM_VK_RETURN) {
			this.search(true);
		}
	}


	this.handleCollectionSearchInput = function () {
		let collectionsSearchField = document.getElementById("zotero-collections-search");
		this.collectionsView.setFilter(collectionsSearchField.value);
		// Make sure that the filter ends up being hidden if the value is cleared
		// after the blur event fires. This happens on windows on cross icon click.
		if (collectionsSearchField.value.length == 0
				&& document.activeElement !== collectionsSearchField) {
			this.hideCollectionSearch();
		}
	}
	
	
	this.handleSearchInput = function (textbox) {
		if (textbox.searchTextbox.value.indexOf('"') != -1) {
			this.setItemsPaneMessage(Zotero.getString('advancedSearchMode'));
		}
	}
	
	
	/**
	 * @return {Promise}
	 */
	this.search = async function (runAdvanced) {
		if (!this.itemsView) {
			return;
		}
		var search = document.getElementById('zotero-tb-search');
		var searchVal = search.searchTextbox.value;
		if (!runAdvanced && searchVal.indexOf('"') != -1) {
			return;
		}
		var spinner = document.getElementById('zotero-tb-search-spinner');
		spinner.setAttribute("status", "animate");
		spinner.style.visibility = 'visible';
		await this.itemsView.setFilter('search', searchVal);
		spinner.style.removeProperty("visibility");
		spinner.removeAttribute("status");
		if (runAdvanced) {
			this.clearItemsPaneMessage();
		}
	};
	
	
	this.selectItem = async function (itemID, options) {
		if (!itemID) {
			return false;
		}
		return this.selectItems([itemID], options);
	};
	
	
	this.selectItems = async function (itemIDs, options = {}) {
		if (typeof options == "boolean") {
			Zotero.warn("ZoteroPane.selectItems() now takes an 'options' object -- update your code");
			options = { inLibraryRoot: options };
		}
		let { inLibraryRoot, noTabSwitch, noWindowRestore } = options;
		if (!itemIDs.length) {
			return false;
		}
		
		var items = await Zotero.Items.getAsync(itemIDs);
		if (!items.length) {
			return false;
		}
		
		// Restore window if it's in the dock
		if (window.windowState == window.STATE_MINIMIZED && !noWindowRestore) {
			window.restore();
		}
		
		if (!this.collectionsView) {
			throw new Error("Collections view not loaded");
		}
		
		var found = await this.collectionsView.selectItems(itemIDs, inLibraryRoot);
		
		// Focus the items pane
		if (found) {
			ZoteroPane.itemsView.focus();
		}
		
		if (!noTabSwitch) {
			Zotero_Tabs.select('zotero-pane', false, { focusElementID: ZoteroPane.itemsView.id });
		}
		return true;
	};
	
	this.selectAll = function () {
		if (this.itemsView.domEl.contains(document.activeElement)) {
			this.itemsView.selection.selectAll();
		}
		else {
			const command = "cmd_selectAll";
			let controller = document.commandDispatcher.getControllerForCommand(command);
			if (controller && controller.isCommandEnabled(command)) {
				controller.doCommand(command);
			}
		}
	};
	
	this.getSelectedLibraryID = function () {
		this.collectionsView._requireSingleSelection("ZoteroPane.getSelectedLibraryID()",
			"ZoteroPane.getSelectedLibraryIDs()");
		var libraryIDs = this.getSelectedLibraryIDs();
		return libraryIDs.length ? libraryIDs[0] : false;
	}


	/**
	 * @return {Integer[]} - libraryIDs of the selected rows, in collections-list order
	 */
	this.getSelectedLibraryIDs = function () {
		if (!this.collectionsView) {
			return [];
		}
		return this.collectionsView.getSelectedLibraryIDs();
	}


	this.getSelectedCollection = function (asID) {
		this.collectionsView._requireSingleSelection("ZoteroPane.getSelectedCollection()",
			"ZoteroPane.getSelectedCollections()");
		return this.getSelectedCollections(asID)[0];
	}


	this.getSelectedCollections = function (asID) {
		return this.collectionsView.getSelectedCollections(asID);
	}


	function getSelectedSavedSearch(asID) {
		this.collectionsView._requireSingleSelection("ZoteroPane.getSelectedSavedSearch()",
			"ZoteroPane.getSelectedSavedSearches()");
		var searches = this.getSelectedSavedSearches(asID);
		return searches.length ? searches[0] : false;
	}


	this.getSelectedSavedSearches = function (asID) {
		return this.collectionsView.getSelectedSearches(asID);
	}


	this.getSelectedGroup = function (asID) {
		this.collectionsView._requireSingleSelection("ZoteroPane.getSelectedGroup()",
			"ZoteroPane.getCollectionTreeRows() filtered by isGroup()");
		var group = this.getCollectionTreeRows().find(row => row.isGroup());
		if (group) {
			return asID ? group.ref.id : group.ref;
		}
		return false;
	}
	
	
	this.getSelectedObjects = function () {
		if (!this.itemsView) return [];
		return this.itemsView.getSelectedObjects();
	};
	
	
	/*
	 * Return an array of Item objects for selected items
	 *
	 * If asIDs is true, return an array of itemIDs instead
	 *
	 * If libraryTabOnly is true, return the library tab's item tree selection even if
	 * another tab is currently selected
	 */
	this.getSelectedItems = function (asIDs, { libraryTabOnly = false } = {}) {
		if (libraryTabOnly) {
			if (!this.itemsView) {
				return [];
			}
			return this.itemsView.getSelectedItems(asIDs);
		}
		switch (Zotero_Tabs.selectedType) {
			case 'library':
				if (!this.itemsView) {
					return [];
				}
				return this.itemsView.getSelectedItems(asIDs);
			case 'reader': {
				let reader = Zotero.Reader.getByTabID(Zotero_Tabs.selectedID);
				if (reader) {
					let item = Zotero.Items.get(reader.itemID);
					if (item.parentItem) {
						item = item.parentItem;
					}
					return asIDs ? [item.id] : [item];
				}
				return [];
			}
			case 'note': {
				let tab = Zotero_Tabs.getTabInfo(Zotero_Tabs.selectedID);
				if (tab) {
					let item = Zotero.Items.get(tab.data.itemID);
					return asIDs ? [item.id] : [item];
				}
				return [];
			}
			default:
				return [];
		}
	};
	

	/*
	 * Returns an array of Zotero.Item objects of visible items in current sort order
	 *
	 * If asIDs is true, return an array of itemIDs instead
	 */
	this.getSortedItems = function (asIDs) {
		switch (Zotero_Tabs.selectedType) {
			case 'library':
				if (!this.itemsView) {
					return [];
				}
				return this.itemsView.getSortedItems(asIDs);
			default:
				// ALl non-library tabs: Visible items == "selected" items
				return this.getSelectedItems(asIDs);
		}
	};


	/**
	 * Returns all items in the selected collection tree rows, ignoring quicksearch,
	 * tag, and advanced search filters
	 *
	 * @return {Promise<Zotero.Item[]>}
	 */
	this.getUnfilteredItems = async function () {
		var itemSet = new Set();
		for (let row of this.getCollectionTreeRows()) {
			for (let item of await row.getItems({ unfiltered: true })) {
				itemSet.add(item);
			}
		}
		return [...itemSet];
	};
	
	
	function getSortField() {
		if (!this.itemsView) {
			return false;
		}
		
		return this.itemsView.getSortField();
	}
	
	
	function getSortDirection() {
		if (!this.itemsView) {
			return false;
		}
		
		return this.itemsView.getSortDirection();
	}


	function openPopup(popup, screenX, screenY) {
		popup.openPopupAtScreen(screenX + 1, screenY + 1, true);
	}
	
	
	/**
	 * Show context menu once it's ready
	 */
	this.onCollectionsContextMenuOpen = async function (event, x, y) {
		await ZoteroPane.buildCollectionContextMenu();
		x = x || event.screenX;
		y = y || event.screenY;
		// TEMP: Quick fix for https://forums.zotero.org/discussion/105103/
		if (Zotero.isWin) {
			x += 10;
		}
		openPopup(document.getElementById('zotero-collectionmenu'), x, y);
	};
	
	
	/**
	 * Show context menu once it's ready
	 */
	this.onItemsContextMenuOpen = async function (event, x, y) {
		// Library section headers (in a grouped cross-library view) aren't items, so
		// don't show the item context menu when one is right-clicked
		if (event.target?.closest?.('.library-header-row')) {
			return;
		}
		let built = await ZoteroPane.buildItemContextMenu();
		if (built === false) {
			return;
		}
		x = x || event.screenX;
		y = y || event.screenY;
		// TEMP: Quick fix for https://forums.zotero.org/discussion/105103/
		if (Zotero.isWin) {
			x += 10;
		}
		openPopup(document.getElementById('zotero-itemmenu'), x, y);
	};
	
	
	this.onCollectionContextMenuSelect = function (event) {
		event.stopPropagation();
		var o = _collectionContextMenuOptions.find(o => o.id == event.target.id)
		if (o?.oncommand) {
			o.oncommand();
		}
	};
	
	
	// menuitem configuration
	//
	// This has to be kept in sync with zotero-collectionmenu in zoteroPane.xhtml. We could do this
	// entirely in JS, but various localized strings are only in zotero.dtd, and they're used in
	// standalone.xul as well, so for now they have to remain as XML entities.
	var _collectionContextMenuOptions = [
		{
			id: "sep1",
		},
		{
			id: "newCollection",
			command: "cmd_zotero_newCollection"
		},
		{
			id: "newSubcollection",
			oncommand: () => {
				this.newCollection(this.getSelectedCollections()[0].key);
			}
		},
		{
			id: "refreshFeed",
			oncommand: () => this.refreshFeed()
		},
		{
			id: "sep2",
		},
		{
			id: "showDuplicates",
			oncommand: () => {
				this.setVirtual(this.getSelectedLibraryIDs()[0], 'duplicates', true, true);
			}
		},
		{
			id: "showUnfiled",
			oncommand: () => {
				this.setVirtual(this.getSelectedLibraryIDs()[0], 'unfiled', true, true);
			}
		},
		{
			id: "showRecentlyRead",
			oncommand: () => {
				this.setVirtual(this.getSelectedLibraryIDs()[0], 'recentlyRead', true, true);
			}
		},
		{
			id: "showRetracted",
			oncommand: () => {
				this.setVirtual(this.getSelectedLibraryIDs()[0], 'retracted', true, true);
			}
		},
		{
			id: "showPublications",
			oncommand: () => {
				this.setVirtual(this.getSelectedLibraryIDs()[0], 'publications', true, true);
			}
		},
		{
			id: "editSelectedCollection",
			oncommand: () => this.editSelectedCollection()
		},
		{
			id: "moveCollection",
		},
		{
			id: "copyCollection"
		},
		{
			id: "duplicate",
			oncommand: () => this.duplicateSelectedCollection()
		},
		{
			id: "markReadFeed",
			oncommand: () => this.markFeedRead()
		},
		{
			id: "editSelectedFeed",
			oncommand: () => this.editSelectedFeed()
		},
		{
			id: 'addFeed'
		},
		{
			id: "deleteCollection",
			oncommand: () => this.deleteSelectedCollection()
		},
		{
			id: "clearAllLastRead",
			oncommand: () => this.clearAllLastRead()
		},
		{
			id: "deleteCollectionAndItems",
			oncommand: () => this.deleteSelectedCollection(true)
		},
		{
			id: "sep3",
		},
		{
			id: "exportCollection",
			oncommand: () => Zotero_File_Interface.exportCollection()
		},
		{
			id: "createBibCollection",
			oncommand: () => Zotero_File_Interface.bibliographyFromCollection()
		},
		{
			id: "exportFile",
			oncommand: () => Zotero_File_Interface.exportFile()
		},
		{
			id: "loadReport",
			oncommand: () => Zotero_Report_Interface.loadCollectionReport()
		},
		{
			id: "emptyTrash",
			oncommand: () => this.emptyTrash()
		},
		{
			id: "removeLibrary",
			label: Zotero.getString('pane.collections.menu.remove.library'),
			oncommand: () => {
				let library = Zotero.Libraries.get(this.getSelectedLibraryIDs()[0]);
				let ps = Services.prompt;
				let buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
					+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_CANCEL);
				let index = ps.confirmEx(
					null,
					Zotero.getString('pane.collections.removeLibrary'),
					Zotero.getString('pane.collections.removeLibrary.text', library.name),
					buttonFlags,
					Zotero.getString('general.remove'),
					null,
					null, null, {}
				);
				if (index == 0) {
					library.eraseTx();
				}
			}
		},
	];
	
	this.buildCollectionContextMenu = async function () {
		var libraryID = this.getSelectedLibraryIDs()[0];
		var options = _collectionContextMenuOptions;
		
		var collectionTreeRows = this.getCollectionTreeRows();
		// This can happen if selection is changing during delayed second call below
		if (!collectionTreeRows.length) {
			return;
		}
		let libraryIDs = new Set(collectionTreeRows.map(o => o.ref.libraryID));
		let multipleLibraries = libraryIDs.size > 1;
		
		// If the items view isn't initialized, this was a right-click on a different collection
		// and the new collection's items are still loading, so continue menu after loading is
		// done. This causes some menu items (e.g., export/createBib/loadReport) to appear gray
		// in the menu at first and then turn black once there are items
		if (!collectionTreeRows[0].isHeader() && !this.itemsView.initialized) {
			await this.itemsView.waitForLoad();
		}
		
		// Set attributes on the menu from the configuration object
		var menu = document.getElementById('zotero-collectionmenu');
		var m = {};
		for (let i = 0; i < options.length; i++) {
			let option = options[i];
			let menuitem = menu.children[i];
			m[option.id] = menuitem;
			
			menuitem.id = option.id;
			if (!menuitem.classList.contains('menuitem-iconic')) {
				menuitem.classList.add('menuitem-iconic');
			}
			if (option.label) {
				menuitem.setAttribute('label', option.label);
			}
			if (option.command) {
				menuitem.setAttribute('command', option.command);
			}
		}
		
		// By default things are hidden and visible, so we only need to record
		// when things are visible and when they're visible but disabled
		var show = [], disable = [];
		
		let useHideOrDelete = "delete";
		if (collectionTreeRows[0].isCollection()) {
			show = [
				'newSubcollection',
				'sep2',
				'editSelectedCollection',
				'moveCollection',
				'copyCollection',
				'deleteCollection',
				'deleteCollectionAndItems',
				'sep3',
				'exportCollection',
				'createBibCollection',
				'loadReport'
			];
			
			if (!this.itemsView.rowCount) {
				disable = ['createBibCollection', 'loadReport'];
				
				// If no items in any of the collections' subcollections either, disable export
				if (!(await Promise.all(collectionTreeRows.map(o => o.ref.getDescendents(false, 'item', false)))).flat().length) {
					disable.push('exportCollection');
				}
			}
			
			// Adjust labels
			document.l10n.setAttributes(m.editSelectedCollection, 'collections-menu-rename');
			document.l10n.setAttributes(m.moveCollection, 'collections-menu-move-collection');
			document.l10n.setAttributes(m.copyCollection, 'collections-menu-copy-collection');
			
			document.l10n.setAttributes(m.deleteCollection, 'collections-menu-delete', { count: collectionTreeRows.length });
			document.l10n.setAttributes(m.deleteCollectionAndItems, 'collections-menu-delete-with-items', { count: collectionTreeRows.length });
			document.l10n.setAttributes(m.exportCollection, 'collections-menu-export');
			document.l10n.setAttributes(m.createBibCollection, 'collections-menu-create-bibliography');
			document.l10n.setAttributes(m.loadReport, 'collections-menu-generate-report');

			// New Subcollection and Rename act on a single collection, so hide them
			// when more than one row is selected
			if (collectionTreeRows.length > 1) {
				show = show.filter(id => id != 'newSubcollection' && id != 'editSelectedCollection');
			}
			// A mixed-type selection has no coherent delete confirmation, so hide the
			// delete actions unless every selected row is a collection
			if (!collectionTreeRows.every(r => r.isCollection())) {
				show = show.filter(id => id != 'deleteCollection' && id != 'deleteCollectionAndItems');
			}

			// Hide move/copy when collections span multiple libraries, and disable
			// the report (its URL is scoped to a single library)
			if (multipleLibraries) {
				show = show.filter(id => id != 'moveCollection' && id != 'copyCollection');
				disable.push('loadReport');
			}
		}
		else if (collectionTreeRows[0].isFeed()) {
			show = [
				'refreshFeed',
				'sep2',
				'markReadFeed',
				'deleteCollectionAndItems',
			];
			if (collectionTreeRows.length == 1) {
				show.push('editSelectedFeed');
			}
			
			if (collectionTreeRows.every(o => o.ref.unreadCount == 0)) {
				disable = ['markReadFeed'];
			}
			
			// Adjust labels
			m.refreshFeed.setAttribute('label', Zotero.getString('pane.collections.menu.refresh.feed'));
			m.markReadFeed.setAttribute('label', Zotero.getString('pane.collections.menu.markAsRead.feed'));
			document.l10n.setAttributes(m.deleteCollectionAndItems, 'collections-menu-unsubscribe');
		}
		else if (collectionTreeRows.some(row => row.isFeeds())) {
			show = [
				'refreshFeed',
				'sep2',
				'markReadFeed',
				'addFeed',
			];

			if (collectionTreeRows.every(row => row.ref.unreadCount === 0)) {
				disable = ['markReadFeed'];
			}

			// Adjust labels
			m.refreshFeed.setAttribute('label', Zotero.getString('pane.collections.menu.refresh.allFeeds'));
			m.markReadFeed.setAttribute('label', Zotero.getString('pane.collections.menu.markAsRead.allFeeds'));
		}
		else if (collectionTreeRows[0].isSearch()) {
			show = [
				'deleteCollection',
				'sep3',
				'exportCollection',
				'createBibCollection',
				'loadReport'
			];
			if (collectionTreeRows.length == 1) {
				show.push('editSelectedCollection', 'duplicate');
			}
			
			if (!this.itemsView.rowCount) {
				disable.push('exportCollection', 'createBibCollection', 'loadReport');
			}
			
			// Adjust labels
			document.l10n.setAttributes(m.editSelectedCollection, 'collections-menu-edit-search');
			document.l10n.setAttributes(m.duplicate, 'collections-menu-duplicate-search');
			m.duplicate.classList.add('zotero-menuitem-duplicate-saved-search');
			m.duplicate.classList.remove('zotero-menuitem-duplicate-collection');
			document.l10n.setAttributes(m.deleteCollection, 'collections-menu-delete-search', { count: collectionTreeRows.length });
			document.l10n.setAttributes(m.exportCollection, 'collections-menu-export');
			document.l10n.setAttributes(m.createBibCollection, 'collections-menu-create-bibliography');
			document.l10n.setAttributes(m.loadReport, 'collections-menu-generate-report');

			// Hide delete for a mixed-type selection (see the collection branch)
			if (!collectionTreeRows.every(r => r.isSearch())) {
				show = show.filter(id => id != 'deleteCollection');
			}
		}
		else if (collectionTreeRows[0].isTrash()) {
			show = ['emptyTrash'];
		}
		else if (collectionTreeRows[0].isDuplicates() || collectionTreeRows[0].isUnfiled() || collectionTreeRows[0].isRecentlyRead()
				|| collectionTreeRows[0].isRetracted()) {
			show = ['deleteCollection'];
			if (collectionTreeRows.length == 1 && collectionTreeRows[0].isRecentlyRead()) {
				show.push('clearAllLastRead');
			}
			
			m.deleteCollection.removeAttribute('data-l10n-id');
			m.deleteCollection.setAttribute('label', Zotero.getString('general.hide'));
			useHideOrDelete = "hide";
		}
		else if (collectionTreeRows[0].isHeader()) {
		}
		else if (collectionTreeRows[0].isPublications()) {
			show = ['exportFile', 'deleteCollection'];
			m.deleteCollection.removeAttribute('data-l10n-id');
			m.deleteCollection.setAttribute('label', Zotero.getString('general.hide'));
			useHideOrDelete = "hide";
		}
		// Library
		else {
			let library = Zotero.Libraries.get(libraryID);
			show = [];
			if (!library.archived) {
				show.push(
					'sync',
					'sep1',
					'newCollection'
				);
			}
				// Only show "Show Duplicates", "Show Unfiled Items", and "Show Retracted" if rows are hidden
			let duplicates = Zotero.Prefs.getVirtualCollectionStateForLibrary(
				libraryID, 'duplicates'
			);
			let unfiled = Zotero.Prefs.getVirtualCollectionStateForLibrary(
				libraryID, 'unfiled'
			);
			let recentlyRead = Zotero.Prefs.getVirtualCollectionStateForLibrary(
				libraryID, 'recentlyRead'
			);
			let retracted = Zotero.Prefs.getVirtualCollectionStateForLibrary(
				libraryID, 'retracted'
			);
			let publications = Zotero.Prefs.getVirtualCollectionStateForLibrary(
				libraryID, 'publications'
			);
			if (!duplicates || !unfiled || !recentlyRead || !retracted || !publications) {
				if (!library.archived) {
					show.push('sep2');
				}
				if (!duplicates) {
					show.push('showDuplicates');
				}
				if (!unfiled) {
					show.push('showUnfiled');
				}
				if (!recentlyRead) {
					show.push('showRecentlyRead');
				}
				if (!retracted) {
					show.push('showRetracted');
				}
				if (!publications) {
					show.push('showPublications');
				}
			}
			if (!library.archived) {
				show.push('sep3');
			}
			show.push(
				'exportFile'
			);
			if (library.archived) {
				show.push('removeLibrary');
			}
		}

		if (useHideOrDelete === 'delete') {
			m.deleteCollection.classList.add('zotero-menuitem-delete-collection');
			m.deleteCollection.classList.remove('zotero-menuitem-hide-collection');
		}
		else {
			m.deleteCollection.classList.add('zotero-menuitem-hide-collection');
			m.deleteCollection.classList.remove('zotero-menuitem-delete-collection');
		}
		
		// Disable some actions if user doesn't have write access
		//
		// Some actions are disabled via their commands in onCollectionSelected()
		if (collectionTreeRows[0].isWithinGroup()
				&& collectionTreeRows.every(o => !o.editable)
				&& !collectionTreeRows[0].isDuplicates()
				&& !collectionTreeRows[0].isUnfiled()
				&& !collectionTreeRows[0].isRetracted()) {
			disable.push(
				'newSubcollection',
				'editSelectedCollection',
				'duplicate',
				'deleteCollection',
				'deleteCollectionAndItems'
			);
		}
		
		// If within non-editable group or trash it empty, disable Empty Trash
		if (collectionTreeRows[0].isTrash()) {
			if ((collectionTreeRows[0].isWithinGroup() && !collectionTreeRows[0].isWithinEditableGroup()) || !this.itemsView.rowCount) {
				disable.push('emptyTrash');
			}
		}
		
		// Hide and enable all actions by default (so if they're shown they're enabled)
		for (let i in m) {
			m[i].setAttribute('hidden', true);
			m[i].removeAttribute('disabled');
		}
		
		for (let id of show) {
			m[id].removeAttribute('hidden');
		}
		
		for (let id of disable) {
			m[id].setAttribute('disabled', true);
		}

		Zotero.MenuManager.updateMenuPopup(
			menu,
			"main/library/collection",
			{
				getContext: () => ({
					get collectionTreeRow() {
						if (collectionTreeRows.length > 1) {
							throw new Error("collectionTreeRow was removed -- use collectionTreeRows");
						}
						Zotero.Plugins.warnRemovedAPICall("Menu context collectionTreeRow",
							"collectionTreeRows");
						return collectionTreeRows[0];
					},
					collectionTreeRows,
					tabType: "library",
					tabSubType: undefined,
					tabID: "zotero-pane",
				})
			}
		);
	};
	
	
	/*
	 * R42 item-menu model.
	 *
	 * The old builder decides visibility and disabled state with three Sets and
	 * positional lookups. This object is the bounded replacement: it snapshots
	 * the selection, derives facts and capabilities, and resolves one declarative
	 * command table. It does not render or execute anything yet; the renderer
	 * switch is a separate slice.
	 *
	 * Applicability is structural: false means the command is omitted. Availability
	 * is transient: false means the command stays visible and disabled.
	 */
	var ItemMenu = (function () {
		var GROUP_ORDER = {
			open: 10,
			navigate: 20,
			create: 30,
			locate: 40,
			organize: 50,
			relate: 60,
			output: 70,
			tools: 80,
		};

		var CAPABILITY_NAMES = [
			"canShowInLibrary",
			"canAddNote",
			"canAddAttachments",
			"canFindFile",
			"canChangeParent",
			"canAddToCollection",
			"canRemoveFromCollection",
			"canDuplicate",
			"canRestore",
			"canTrash",
			"canDelete",
			"canMerge",
			"canRelate",
			"canExport",
			"canCreateBib",
			"canReport",
			"canRecognize",
			"canUnrecognize",
			"canCreateParent",
			"canReindex",
			"canOpenFile",
			"canShowFile",
			"canViewOnline",
		];

		function _field(item, field) {
			try {
				return item.getField(field) || "";
			}
			catch {
				return "";
			}
		}

		function _extraField(item, field) {
			try {
				return item.getExtraField(field) || "";
			}
			catch {
				return "";
			}
		}

		function _itemFacts(item) {
			let isRegular = !!(item && item.isRegularItem && item.isRegularItem());
			let isNote = !!(item && item.isNote && item.isNote());
			let isAttachment = !!(item && item.isAttachment && item.isAttachment());
			let isAnnotation = !!(item && item.isAnnotation && item.isAnnotation());
			let isFeedItem = !!(item && item.isFeedItem);
			let isLinkedURL = isAttachment
				&& item.attachmentLinkMode === Zotero.Attachments.LINK_MODE_LINKED_URL;
			let isFileAttachment = isAttachment
				&& !isLinkedURL
				&& !!(item.isFileAttachment && item.isFileAttachment());
			let isTopLevel = !!(item && item.isTopLevelItem && item.isTopLevelItem());
			let isBook = !!(item && item.itemType == "book");
			let isBookSection = !!(item && item.itemType == "bookSection");
			let isPDF = !!(isAttachment && item.isPDFAttachment && item.isPDFAttachment());
			let isEPUB = !!(isAttachment && item.isEPUBAttachment && item.isEPUBAttachment());
			let kind;
			if (isFeedItem) {
				kind = "feed";
			}
			else if (isAnnotation) {
				kind = "annotation";
			}
			else if (isNote) {
				kind = "note";
			}
			else if (isAttachment) {
				kind = isLinkedURL ? "linked-url" : (isFileAttachment ? "file" : "attachment");
			}
			else if (isRegular) {
				kind = "regular";
			}
			else if (item instanceof Zotero.Collection) {
				kind = "collection";
			}
			else if (item instanceof Zotero.Search) {
				kind = "search";
			}
			else {
				kind = "other";
			}

			return {
				item,
				id: item && item.id,
				key: item && item.key,
				libraryID: item && item.libraryID,
				itemType: item && item.itemType,
				kind,
				isRegular,
				isNote,
				isAttachment,
				isFileAttachment,
				isLinkedURL,
				isAnnotation,
				isFeedItem,
				isTopLevel,
				deleted: !!(item && item.deleted),
				isBook,
				isBookSection,
				isBookOrBookSection: isBook || isBookSection,
				isPDF,
				isEPUB,
				isPDFOrEPUB: isPDF || isEPUB,
				isCollection: !!(item && item instanceof Zotero.Collection),
				isSearch: !!(item && item instanceof Zotero.Search),
				hasDOI: !!(_field(item, "DOI") || (isRegular && _extraField(item, "DOI"))),
				hasURL: !!_field(item, "url"),
				hasPMID: !!_field(item, "PMID"),
				hasPMCID: !!_field(item, "PMCID"),
				numFileAttachments: isRegular && item.numFileAttachments
					? item.numFileAttachments()
					: 0,
			};
		}

		function _buildFacts(items) {
			let itemFacts = items.map(_itemFacts);
			let count = itemFacts.length;
			let anyRegular = itemFacts.some(item => item.isRegular);
			let anyNote = itemFacts.some(item => item.isNote);
			let anyBookOrBookSection = itemFacts.some(item => item.isBookOrBookSection);
			let anyPDFOrEPUB = itemFacts.some(item => item.isPDFOrEPUB);
			let allRegular = count > 0 && itemFacts.every(item => item.isRegular);
			let allNoteOrAttachment = count > 0
				&& itemFacts.every(item => item.isNote || item.isAttachment);
			let allTopLevel = count > 0 && itemFacts.every(item => item.isTopLevel);
			let allTopLevelAttachments = count > 0
				&& itemFacts.every(item => item.isAttachment && item.isTopLevel);
			let allPDFOrEPUBAttachments = count > 0
				&& itemFacts.every(item => item.isAttachment && item.isPDFOrEPUB);
			let allIndexableAttachments = count > 0
				&& itemFacts.every(item => item.isAttachment && !item.isLinkedURL);
			let fileAttachments = itemFacts
				.filter(item => item.isFileAttachment)
				.map(item => item.item);
			let linkedURLAttachments = itemFacts
				.filter(item => item.isLinkedURL)
				.map(item => item.item);
			let sameLibrary = new Set(itemFacts.map(item => item.libraryID)).size <= 1;

			return {
				itemFacts,
				count,
				anyRegular,
				anyNote,
				allRegular,
				allNoteOrAttachment,
				allTopLevel,
				allTopLevelAttachments,
				allPDFOrEPUBAttachments,
				allIndexableAttachments,
				anyBookOrBookSection,
				anyPDFOrEPUB,
				containsFeed: itemFacts.some(item => item.isFeedItem),
				containsAnnotation: itemFacts.some(item => item.isAnnotation),
				containsCollectionOrSearch: itemFacts.some(item => item.isCollection || item.isSearch),
				fileAttachments,
				linkedURLAttachments,
				hasFileAttachment: fileAttachments.length > 0,
				hasLinkedURLAttachment: linkedURLAttachments.length > 0,
				sameLibrary,
			};
		}

		function _buildView(rows) {
			rows = rows || [];
			let row = rows[0];
			let isLibraryRoot = rows.length > 0 && rows.every(r => r.isLibrary && r.isLibrary(true));
			let kind = "other";
			if (row) {
				if (row.isTrash()) kind = "trash";
				else if (row.isFeeds()) kind = "feeds";
				else if (row.isFeed()) kind = "feed";
				else if (row.isDuplicates()) kind = "duplicates";
				else if (row.isPublications()) kind = "publications";
				else if (row.isRecentlyRead()) kind = "recently-read";
				else if (row.isUnfiled()) kind = "unfiled";
				else if (row.isRetracted()) kind = "retracted";
				else if (row.isCollection()) kind = "collection";
				else if (row.isSearch()) kind = "search";
				else if (isLibraryRoot) kind = "library";
				else if (row.isGroup()) kind = "group";
			}

			return {
				rows,
				row,
				kind,
				isTrash: !!(row && row.isTrash()),
				isFeeds: !!(row && row.isFeeds()),
				isFeed: !!(row && row.isFeed()),
				isFeedsOrFeed: !!(row && row.isFeedsOrFeed()),
				isDuplicates: !!(row && row.isDuplicates()),
				isPublications: !!(row && row.isPublications()),
				isRecentlyRead: !!(row && row.isRecentlyRead()),
				isCollection: !!(row && row.isCollection()),
				isSearch: !!(row && row.isSearch()),
				isLibrary: !!(row && row.isLibrary()),
				isGroup: !!(row && row.isGroup()),
				isShare: !!(row && row.isShare()),
				isBucket: !!(row && row.isBucket()),
				isLibraryRoot,
				allCollections: rows.length > 0 && rows.every(r => r.isCollection && r.isCollection()),
				editable: !!(row && row.editable),
				filesEditable: !!(row && row.filesEditable),
			};
		}

		function _signature(items, rows) {
			let itemIDs = items.map(item => item.id != null ? `i${item.id}` : `k${item.key}`).sort();
			let rowIDs = (rows || []).map(row => row.id || row.treeViewID || "?").sort();
			return itemIDs.join(",") + "|" + rowIDs.join(",");
		}

		async function _findOpenFileTargets(items) {
			let targets = new Map();
			for (let item of items) {
				let attachment = null;
				if (item.isAttachment && item.isAttachment()) {
					if (item.isFileAttachment && item.isFileAttachment()) {
						attachment = item;
					}
				}
				else if (item.isRegularItem && item.isRegularItem()) {
					attachment = await item.getBestAttachment();
				}
				if (attachment
						&& attachment.isFileAttachment
						&& attachment.isFileAttachment()) {
					targets.set(attachment.id, attachment);
				}
			}
			return [...targets.values()];
		}

		function _getOpenFileTargets(ctx) {
			if (!ctx._openFileTargets) {
				Object.defineProperty(ctx, "_openFileTargets", {
					value: _findOpenFileTargets(ctx.items),
					enumerable: false,
				});
			}
			return ctx._openFileTargets;
		}

		function _getOnlineURL(item) {
			let itemURL = _field(item, "url");
			if (itemURL) {
				try {
					let ios = Zotero_LocateMenu.ios || Services.io;
					let uri = ios.newURI(itemURL, null, null);
					if (uri && uri.host && uri.scheme !== "file") {
						return itemURL;
					}
				}
				catch {
					// Fall through to DOI
				}
			}

			let doi = _field(item, "DOI");
			if (doi) {
				doi = Zotero.Utilities.cleanDOI(doi);
				if (doi) {
					return "https://doi.org/" + encodeURIComponent(doi);
				}
			}
			return false;
		}

		function _topLevelSelection(ctx) {
			if (!ctx.facts.count) {
				return false;
			}
			return Zotero.Items.keepTopLevel(ctx.items).every(item => item.isTopLevelItem());
		}

		function _allRelated(items) {
			if (items.length < 2) {
				return false;
			}
			return items.every(item => items.every(otherItem => otherItem === item
				|| (item.relatedItems || []).includes(otherItem.key)));
		}

		function _canExport(ctx) {
			return ctx.facts.anyRegular
				|| ctx.items.some(item => item.note);
		}

		function _canRemoveFromCollection(ctx) {
			if (!ctx.view.editable) {
				return false;
			}
			if (ctx.view.allCollections) {
				return _topLevelSelection(ctx);
			}
			if (ctx.view.isPublications) {
				return true;
			}
			if (ctx.view.isRecentlyRead) {
				return ctx.items.every(item => item.isTopLevelItem()
					|| (item.isAttachment() && item.attachmentLastRead));
			}
			return false;
		}

		function _canDelete(ctx) {
			if (ctx.view.isShare) {
				return false;
			}
			if (ctx.view.isTrash) {
				return ctx.items.every(item => item.deleted
					|| (item.parentItem && item.parentItem.deleted));
			}
			let annotationCount = ctx.facts.itemFacts
				.filter(item => item.isAnnotation)
				.length;
			return annotationCount == 0 || annotationCount == ctx.facts.count;
		}

		var CAPABILITIES = {
			canShowInLibrary: function (ctx) {
				return ctx.facts.count > 0
					&& !ctx.view.isTrash
					&& !ctx.view.isLibraryRoot
					&& ctx.facts.sameLibrary;
			},
			canAddNote: function (ctx) {
				return ctx.view.editable;
			},
			canAddAttachments: function (ctx) {
				return ctx.view.editable;
			},
			canFindFile: function (ctx) {
				return ctx.view.filesEditable
					&& ctx.items.some(item => item.isRegularItem()
						&& Zotero.Attachments.canFindFileForItem(item));
			},
			canChangeParent: function (ctx) {
				return ctx.view.editable;
			},
			canAddToCollection: function (ctx) {
				return ctx.view.editable;
			},
			canRemoveFromCollection: function (ctx) {
				return _canRemoveFromCollection(ctx);
			},
			canDuplicate: function (ctx) {
				return ctx.view.editable;
			},
			canRestore: function (ctx) {
				return ctx.view.isTrash && ctx.items.some(item => item.deleted);
			},
			canTrash: function (ctx) {
				if (!ctx.view.editable || ctx.view.isTrash || ctx.view.isFeedsOrFeed) {
					return false;
				}
				return ctx.view.filesEditable || !ctx.facts.hasFileAttachment;
			},
			canDelete: function (ctx) {
				return _canDelete(ctx);
			},
			canMerge: function (ctx) {
				return ctx.facts.count > 1
					&& ctx.facts.allRegular
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isDuplicates;
			},
			canRelate: function (ctx) {
				return !_allRelated(ctx.items);
			},
			canExport: function (ctx) {
				return _canExport(ctx);
			},
			canCreateBib: function (ctx) {
				return ctx.facts.anyRegular;
			},
			canReport: function (ctx) {
				return ctx.facts.sameLibrary;
			},
			canRecognize: function (ctx) {
				return ctx.facts.count > 0
					&& ctx.items.every(item => Zotero.RecognizeDocument.canRecognize(item));
			},
			canUnrecognize: function (ctx) {
				return ctx.facts.count > 0
					&& ctx.items.every(item => Zotero.RecognizeDocument.canUnrecognize(item));
			},
			canCreateParent: function (ctx) {
				return ctx.view.filesEditable;
			},
			canReindex: async function (ctx) {
				if (!ctx.facts.count) {
					return false;
				}
				for (let item of ctx.items) {
					if (!(await Zotero.Fulltext.canReindex(item))) {
						return false;
					}
				}
				return true;
			},
			canOpenFile: async function (ctx) {
				let targets = await _getOpenFileTargets(ctx);
				for (let attachment of targets) {
					if (await attachment.getFilePathAsync()) {
						return true;
					}
				}
				return false;
			},
			canShowFile: function (ctx) {
				return ctx.facts.count > 0
					&& ctx.items.every(item => ZoteroPane.canShowItemInFilesystem(item));
			},
			canViewOnline: function (ctx) {
				return ctx.facts.linkedURLAttachments.some(item => !!_getOnlineURL(item));
			},
		};

		function _capability(ctx, name) {
			if (!CAPABILITIES[name]) {
				return Promise.resolve(false);
			}
			if (!(name in ctx._caps)) {
				ctx._caps[name] = Promise.resolve()
					.then(() => CAPABILITIES[name](ctx))
					.catch((e) => {
						Zotero.logError(e);
						return false;
					});
			}
			return ctx._caps[name];
		}

		async function getCapabilities(ctx, names = CAPABILITY_NAMES) {
			let result = {};
			for (let name of [...new Set(names)]) {
				result[name] = await _capability(ctx, name);
			}
			return result;
		}

		var COMMANDS = [
			{
				id: "item.openFile",
				group: "open",
				order: 10,
				surfaces: ["context"],
				capability: "canOpenFile",
				applies: async (ctx) => (await _getOpenFileTargets(ctx)).length > 0,
			},
			{
				id: "item.viewOnline",
				group: "open",
				order: 20,
				surfaces: ["context"],
				capability: "canViewOnline",
				label: () => Zotero.getString("locate.online.label"),
				applies: (ctx) => ctx.facts.hasLinkedURLAttachment,
			},
			{
				id: "item.showFile",
				group: "open",
				order: 30,
				surfaces: ["context"],
				capability: "canShowFile",
				label: (ctx) => {
					if (Zotero.isMac) {
						return { l10nId: "menu-file-show-in-finder" };
					}
					let count = 1;
					try {
						count = Zotero.Items.numDistinctFileAttachmentsForLabel(ctx.items) > 1
							? 2
							: 1;
					}
					catch (e) {
						Zotero.logError(e);
					}
					return {
						l10nId: count > 1 ? "menu-file-show-files" : "menu-file-show-file",
					};
				},
				applies: (ctx) => ctx.facts.count > 0,
			},
			{
				id: "item.showInLibrary",
				group: "navigate",
				order: 10,
				surfaces: ["context"],
				capability: "canShowInLibrary",
				label: (ctx) => ctx.view.isFeeds
					? Zotero.getString("pane.items.menu.showInFeed")
					: Zotero.getString("general.showInLibrary"),
				applies: (ctx) => ctx.facts.count > 0
					&& !ctx.view.isTrash
					&& !ctx.view.isLibraryRoot,
			},
			{
				id: "item.addNote",
				group: "create",
				order: 10,
				surfaces: ["context"],
				capability: "canAddNote",
				applies: (ctx) => ctx.facts.count === 1
					&& ctx.facts.itemFacts[0].isRegular
					&& !ctx.facts.containsFeed
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.addAttachments",
				group: "create",
				order: 20,
				surfaces: ["context"],
				capability: "canAddAttachments",
				applies: (ctx) => ctx.facts.count === 1
					&& ctx.facts.itemFacts[0].isRegular
					&& !ctx.facts.containsFeed
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.findFile",
				group: "locate",
				order: 10,
				surfaces: ["context"],
				capability: "canFindFile",
				label: () => Zotero.getString("pane.items.menu.findAvailableFile"),
				applies: (ctx) => ctx.facts.anyRegular
					&& !ctx.view.isDuplicates
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.toggleRead",
				group: "organize",
				order: 10,
				surfaces: ["context"],
				capability: null,
				label: (ctx) => Zotero.getString(
					ctx.items.some(item => !item.isRead)
						? "pane.item.markAsRead"
						: "pane.item.markAsUnread"
				),
				applies: (ctx) => ctx.facts.count > 0 && ctx.view.isFeedsOrFeed,
			},
			{
				id: "item.changeParentItem",
				group: "organize",
				order: 20,
				surfaces: ["context"],
				capability: "canChangeParent",
				applies: (ctx) => ctx.facts.allNoteOrAttachment
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.addToCollection",
				group: "organize",
				order: 30,
				surfaces: ["context"],
				capability: "canAddToCollection",
				label: () => Zotero.getString("pane.items.menu.addToCollection"),
				applies: (ctx) => !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash
					&& _topLevelSelection(ctx),
			},
			{
				id: "item.removeItems",
				group: "organize",
				order: 40,
				surfaces: ["context"],
				capability: "canRemoveFromCollection",
				label: (ctx) => {
					let suffix = ctx.facts.count > 1 ? ".multiple" : "";
					if (ctx.view.allCollections) {
						return Zotero.getString("pane.items.menu.remove" + suffix);
					}
					if (ctx.view.isPublications) {
						return Zotero.getString("pane.items.menu.removeFromPublications" + suffix);
					}
					return { l10nId: "item-menu-remove-from-recently-read" };
				},
				applies: (ctx) => ctx.facts.count > 0
					&& (ctx.view.allCollections
						|| ctx.view.isPublications
						|| ctx.view.isRecentlyRead),
			},
			{
				id: "item.duplicateAndConvert",
				group: "organize",
				order: 50,
				surfaces: ["context"],
				capability: "canDuplicate",
				label: (ctx) => {
					let isBook = ctx.facts.itemFacts[0].isBook;
					return {
						label: Zotero.getString(
							"pane.items.menu.duplicateAndConvert."
							+ (isBook ? "toBookSection" : "toBook")
						),
						addClass: isBook
							? "zotero-menuitem-convert-to-book-section"
							: "zotero-menuitem-convert-to-book",
						removeClasses: [
							"zotero-menuitem-convert-to-book",
							"zotero-menuitem-convert-to-book-section",
						],
					};
				},
				applies: (ctx) => ctx.facts.count === 1
					&& ctx.facts.anyBookOrBookSection
					&& !ctx.view.isPublications
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.duplicateItem",
				group: "organize",
				order: 60,
				surfaces: ["context"],
				capability: "canDuplicate",
				applies: (ctx) => ctx.facts.count === 1
					&& ctx.facts.anyRegular
					&& !ctx.view.isPublications
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.restoreToLibrary",
				group: "organize",
				order: 70,
				surfaces: ["context"],
				capability: "canRestore",
				applies: (ctx) => ctx.facts.count > 0 && ctx.view.isTrash,
			},
			{
				id: "item.moveToTrash",
				group: "organize",
				order: 80,
				surfaces: ["context"],
				capability: "canTrash",
				label: (ctx) => Zotero.getString(
					"pane.items.menu.moveToTrash" + (ctx.facts.count > 1 ? ".multiple" : "")
				),
				applies: (ctx) => ctx.facts.count > 0
					&& !ctx.view.isTrash
					&& !ctx.view.isFeedsOrFeed,
			},
			{
				id: "item.deleteFromLibrary",
				group: "organize",
				order: 90,
				surfaces: ["context"],
				capability: "canDelete",
				applies: (ctx) => ctx.facts.count > 0 && ctx.view.isTrash,
			},
			{
				id: "item.mergeItems",
				group: "relate",
				order: 10,
				surfaces: ["context"],
				capability: "canMerge",
				applies: (ctx) => ctx.facts.count > 1
					&& ctx.facts.allRegular
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isDuplicates
					&& !ctx.view.isTrash,
			},
			{
				id: "item.relateItems",
				group: "relate",
				order: 20,
				surfaces: ["context"],
				capability: "canRelate",
				applies: (ctx) => ctx.facts.count > 1
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.exportItems",
				group: "output",
				order: 10,
				surfaces: ["context"],
				capability: "canExport",
				label: (ctx) => {
					let noteExport = ctx.items.every(item => item.isNote() || item.isAttachment());
					return Zotero.getString(
						`pane.items.menu.export${noteExport ? "Note" : ""}`
						+ (ctx.facts.count > 1 ? ".multiple" : "")
					);
				},
				applies: (ctx) => !ctx.view.isFeedsOrFeed
					&& (ctx.facts.anyRegular || ctx.items.some(item => item.note)),
			},
			{
				id: "item.createBib",
				group: "output",
				order: 20,
				surfaces: ["context"],
				capability: "canCreateBib",
				label: (ctx) => Zotero.getString(
					"pane.items.menu.createBib" + (ctx.facts.count > 1 ? ".multiple" : "")
				),
				applies: (ctx) => !ctx.view.isFeedsOrFeed && ctx.facts.anyRegular,
			},
			{
				id: "item.loadReport",
				group: "output",
				order: 30,
				surfaces: ["context"],
				capability: "canReport",
				label: (ctx) => Zotero.getString(
					"pane.items.menu.generateReport" + (ctx.facts.count > 1 ? ".multiple" : "")
				),
				applies: (ctx) => ctx.facts.count > 0 && !ctx.view.isFeedsOrFeed,
			},
			{
				id: "item.recognizePDF",
				group: "tools",
				order: 10,
				surfaces: ["context"],
				capability: "canRecognize",
				label: () => Zotero.getString("pane.items.menu.recognizeDocument"),
				applies: (ctx) => ctx.facts.allPDFOrEPUBAttachments
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.unrecognize",
				group: "tools",
				order: 20,
				surfaces: ["context"],
				capability: "canUnrecognize",
				applies: (ctx) => ctx.facts.allPDFOrEPUBAttachments
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.createParent",
				group: "tools",
				order: 30,
				surfaces: ["context"],
				capability: "canCreateParent",
				label: (ctx) => Zotero.getString(
					"pane.items.menu.createParent" + (ctx.facts.count > 1 ? ".multiple" : "")
				),
				applies: (ctx) => ctx.facts.allTopLevelAttachments
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
			{
				id: "item.reindexItem",
				group: "tools",
				order: 40,
				surfaces: ["context"],
				capability: "canReindex",
				label: (ctx) => Zotero.getString(
					"pane.items.menu.reindexItem" + (ctx.facts.count > 1 ? ".multiple" : "")
				),
				applies: (ctx) => ctx.facts.allIndexableAttachments
					&& !ctx.view.isFeedsOrFeed
					&& !ctx.view.isTrash,
			},
		];

		async function buildContext({ surface = "context", items, rows } = {}) {
			if (surface != "context" && surface != "toolbar") {
				throw new Error(`Invalid item-menu surface: ${surface}`);
			}
			if (items === undefined) {
				items = ZoteroPane.getSelectedItems();
			}
			if (rows === undefined) {
				rows = ZoteroPane.getCollectionTreeRows();
			}
			items = items || [];
			rows = rows || [];

			let ctx = {
				surface,
				items,
				rows,
				view: _buildView(rows),
				facts: _buildFacts(items),
				signature: _signature(items, rows),
			};
			Object.defineProperty(ctx, "_caps", {
				value: Object.create(null),
				enumerable: false,
			});
			Object.defineProperty(ctx, "_openFileTargets", {
				value: null,
				writable: true,
				enumerable: false,
			});
			return ctx;
		}

		async function resolve(ctx) {
			let commands = COMMANDS.filter(command => command.surfaces.includes(ctx.surface));
			// A collection or saved search selected in the item pane is not an item.
			// The old builder reduced that selection to restore/delete only.
			if (ctx.facts.containsCollectionOrSearch) {
				commands = commands.filter(command =>
					command.id == "item.restoreToLibrary"
					|| command.id == "item.deleteFromLibrary");
			}

			let applicable = [];
			for (let command of commands) {
				let applies = false;
				try {
					applies = await command.applies(ctx);
				}
				catch (e) {
					Zotero.logError(e);
					continue;
				}
				if (applies) {
					applicable.push(command);
				}
			}

			let caps = await getCapabilities(
				ctx,
				applicable.map(command => command.capability).filter(Boolean)
			);
			let groups = new Map();
			for (let command of applicable) {
				if (!groups.has(command.group)) {
					groups.set(command.group, []);
				}
				let entry = {
					id: command.id,
					disabled: !!(command.capability && !caps[command.capability]),
					renderer: command.renderer || "static",
					order: command.order,
				};
				if (command.label) {
					let label = command.label(ctx);
					if (typeof label == "string") {
						entry.label = label;
					}
					else if (label) {
						Object.assign(entry, label);
					}
				}
				groups.get(command.group).push(entry);
			}
			return [...groups.entries()]
				.sort((a, b) => (GROUP_ORDER[a[0]] || 0) - (GROUP_ORDER[b[0]] || 0))
				.map(([group, items]) => ({
					group,
					items: items
						.sort((a, b) => a.order - b.order)
						.map(({ order: _order, ...item }) => item),
				}));
		}

		function isCurrent(ctx) {
			return _signature(ZoteroPane.getSelectedItems(), ZoteroPane.getCollectionTreeRows())
				== ctx.signature;
		}

		return {
			buildContext,
			getCapabilities,
			resolve,
			isCurrent,
			getOpenFileTargets: _findOpenFileTargets,
			getOnlineURL: _getOnlineURL,
			COMMANDS,
			CAPABILITY_NAMES,
		};
	})();
	var ItemMenuRenderer = (function () {
		function _applyEntry(element, entry) {
			element.hidden = false;
			element.disabled = !!entry.disabled;

			if (entry.removeClasses) {
				for (let className of entry.removeClasses) {
					element.classList.remove(className);
				}
			}
			if (entry.addClass) {
				element.classList.add(entry.addClass);
			}

			if (entry.label !== undefined) {
				element.removeAttribute("data-l10n-id");
				element.removeAttribute("data-l10n-args");
				element.setAttribute("label", entry.label);
			}
			else if (entry.l10nId) {
				element.removeAttribute("label");
				element.setAttribute("data-l10n-id", entry.l10nId);
				if (entry.l10nArgs) {
					element.setAttribute("data-l10n-args", JSON.stringify(entry.l10nArgs));
				}
				else {
					element.removeAttribute("data-l10n-args");
				}
			}
		}

		function renderCore(menu, model) {
			let core = new Map();
			for (let element of [...menu.children]) {
				let id = element.getAttribute("data-item-command");
				if (id) {
					core.set(id, element);
				}
			}

			for (let element of core.values()) {
				element.hidden = true;
				element.disabled = false;
			}

			for (let element of [...menu.children]) {
				if (element.tagName == "menuseparator"
						&& !element.classList.contains("zotero-custom-menu-item")) {
					element.remove();
				}
			}

			let firstPlugin = [...menu.children]
				.find(element => element.classList.contains("zotero-custom-menu-item"));
			let groups = [];
			for (let group of model) {
				let elements = [];
				for (let entry of group.items) {
					if (entry.renderer != "static") {
						continue;
					}
					let element = core.get(entry.id);
					if (!element) {
						Zotero.warn(`Item menu has no element for ${entry.id}`);
						continue;
					}
					_applyEntry(element, entry);
					elements.push(element);
				}
				if (elements.length) {
					groups.push(elements);
				}
			}

			for (let elements of groups) {
				for (let element of elements) {
					if (firstPlugin) {
						menu.insertBefore(element, firstPlugin);
					}
					else {
						menu.appendChild(element);
					}
				}
			}

			for (let i = 0; i < groups.length - 1; i++) {
				let separator = menu.ownerDocument.createXULElement("menuseparator");
				separator.setAttribute("data-item-menu-separator", "true");
				menu.insertBefore(separator, groups[i + 1][0]);
			}
		}

		return { renderCore };
	})();
	this._itemMenu = ItemMenu;
	this._itemMenuRenderer = ItemMenuRenderer;

	this.buildItemContextMenu = async function () {
		if (!this.itemsView) {
			return false;
		}

		let ctx = await ItemMenu.buildContext();
		if (!ItemMenu.isCurrent(ctx)) {
			return false;
		}
		let model = await ItemMenu.resolve(ctx);
		if (!ItemMenu.isCurrent(ctx)) {
			return false;
		}
		let menu = document.getElementById("zotero-itemmenu");

		if (ctx.items.length === 1) {
			menu.setAttribute("itemID", ctx.items[0].id);
			menu.setAttribute("itemKey", ctx.items[0].key);
		}
		else {
			menu.removeAttribute("itemID");
			menu.removeAttribute("itemKey");
		}

		ItemMenuRenderer.renderCore(menu, model);

		await document.l10n.translateFragment(menu);

		Zotero.MenuManager.updateMenuPopup(
			menu,
			"main/library/item",
			{
				getContext: () => ({
					get collectionTreeRow() {
						if (ctx.rows.length > 1) {
							throw new Error("collectionTreeRow was removed -- use collectionTreeRows");
						}
						Zotero.Plugins.warnRemovedAPICall("Menu context collectionTreeRow",
							"collectionTreeRows");
						return ctx.rows[0];
					},
					collectionTreeRows: ctx.rows,
					items: ctx.items,
					tabType: "library",
					tabSubType: undefined,
					tabID: "zotero-pane",
				})
			}
		);
		return true;
	};

	// Build a menu to move or copy a collection into another collection and library.
	// Alternative to dropping collection into another collection or group
	this.buildMoveCollectionMenu = function (event) {
		if (event.target !== event.currentTarget) return;
		let popup = event.target;
		popup.replaceChildren();

		let selected = this.getSelectedCollections();

		// Add current library at the top to be able to move collections into it
		let library = Zotero.Libraries.get(ZoteroPane.getSelectedLibraryIDs()[0]);
		let libraryMenuItem = document.createXULElement("menuitem");
		libraryMenuItem.setAttribute("label", library.name);
		libraryMenuItem.setAttribute("image", library.treeViewImage);
		libraryMenuItem.setAttribute("value", library.treeViewID);
		libraryMenuItem.addEventListener("command", (event) => {
			if (event.target.tagName == 'menuitem') {
				this.moveCollection(library);
				event.stopPropagation();
			}
		});
		// Disable if all collections are already top-level collections
		libraryMenuItem.disabled = selected.every(o => !o.parentID);
		libraryMenuItem.classList.add('menuitem-iconic');
		popup.appendChild(libraryMenuItem);
		popup.appendChild(document.createXULElement("menuseparator"));
		
		// Build menus for each top-level collection of this library
		let collections = Zotero.Collections.getByLibrary(this.getSelectedLibraryIDs()[0]);
		for (let col of collections) {
			let menuItem = Zotero.Utilities.Internal.createMenuForTarget(
				col,
				popup,
				null,
				(event, collection) => {
					if (event.target.tagName == 'menuitem') {
						this.moveCollection(collection);
						event.stopPropagation();
					}
				},
				
				(target) => {
					// can't move collection into itself, its parent or its children
					return selected.some((c) => {
						return c == target
							|| c.parentKey == target.key
							|| c.hasDescendent('collection', target.id);
					});
				}
			);
			popup.append(menuItem);
		}
	};


	this.buildCopyCollectionMenu = function (event) {
		if (event.target !== event.currentTarget) return;
		let popup = document.getElementById("zotero-copy-collection-popup");
		popup.replaceChildren();
		let selected = this.getSelectedCollections()[0];

		// Fetch all libraries
		let topLevelEntries = Zotero.Libraries.getAll().filter(lib => !(lib instanceof Zotero.Feed));

		// Check which libraries have collections linked to the selected collection
		// and disable their menuitems. Same logic as in CollectionTree.canDropCheckAsync.
		let linkedCollectionsExist = {};
		(async () => {
			for (let library of topLevelEntries) {
				if (library.libraryID == selected.libraryID) continue;
				// Check which library has a collection linked to the selected collection
				let linkedCollection = await selected.getLinkedCollection(library.libraryID, true);
				linkedCollectionsExist[library.libraryID] = linkedCollection;
				// Also check which library has collections linked to a subcollection of the selected collection
				for (let descendent of selected.getDescendents(false, 'collection')) {
					let subcollection = Zotero.Collections.get(descendent.id);
					let linkedSubcollection = await subcollection.getLinkedCollection(library.libraryID, true);
					if (linkedSubcollection) {
						linkedCollectionsExist[library.libraryID] = linkedSubcollection;
					}
				}
			}
			// Libraries that have linked collections have their menus disabled
			for (let libraryMenuItem of [...popup.childNodes]) {
				let menuItemLibID = libraryMenuItem.getAttribute("value").substring(1);
				if (linkedCollectionsExist[menuItemLibID]) {
					libraryMenuItem.disabled = true;
				}
			}
		})();
		
		// If there is only one library, display its collections as top-level menuitems
		if (topLevelEntries.length == 1) {
			// Manually add My Library menuitem at the top, so one can still copy into it
			let myLibrary = topLevelEntries[0];
			let myLibraryMenuItem = document.createXULElement("menuitem");
			myLibraryMenuItem.setAttribute("label", myLibrary.name);
			myLibraryMenuItem.setAttribute("image", myLibrary.treeViewImage);
			myLibraryMenuItem.setAttribute("value", myLibrary.treeViewID);
			myLibraryMenuItem.classList.add('menuitem-iconic');
			myLibraryMenuItem.addEventListener("command", (event) => {
				if (event.target.tagName == 'menuitem') {
					this.copyCollection(myLibrary);
					event.stopPropagation();
				}
			});
			popup.appendChild(myLibraryMenuItem);
			popup.appendChild(document.createXULElement("menuseparator"));

			// Top-level collections used to construct the menus
			topLevelEntries = Zotero.Collections.getByLibrary(topLevelEntries[0].id);
		}
		
		// Build menus for all libraries (or collections)
		for (let obj of topLevelEntries) {
			let menuItem = Zotero.Utilities.Internal.createMenuForTarget(
				obj,
				popup,
				null,
				(event, collection) => {
					if (event.target.tagName == 'menuitem') {
						this.copyCollection(collection);
						event.stopPropagation();
					}
				},
				
				(target) => {
					// can't copy collection into itself or into non-editable groups
					return selected == target
						|| (target instanceof Zotero.Group && !target.editable);
				}
			);
			popup.append(menuItem);
		}
	};

	
	function _getCollectionPathLabel(collection) {
		var names = [collection.name];
		var parentID = collection.parentID;
		while (parentID) {
			let parent = Zotero.Collections.get(parentID);
			names.unshift(parent.name);
			parentID = parent.parentID;
		}
		return names.join(' \u203A ');
	}
	
	
	this.buildAddItemToCollectionMenu = function (event, items = this.getSelectedItems()) {
		if (event.target !== event.currentTarget) return;
		let popup = event.target;

		items = Zotero.Items.keepTopLevel(items);
		
		let newCollectionMenuitem = document.createXULElement('menuitem');
		document.l10n.setAttributes(newCollectionMenuitem, 'menu-new-collection');
		newCollectionMenuitem.classList.add('menuitem-iconic');
		newCollectionMenuitem.classList.add('zotero-menuitem-new-collection');
		newCollectionMenuitem.addEventListener('command', () => this.addItemsToCollection(items, null, true));
		let separator = document.createXULElement('menuseparator');
		popup.replaceChildren(newCollectionMenuitem, separator);
		
		if (!items.length) {
			separator.hidden = true;
			return;
		}

		let libraryID = items[0].libraryID;
		if (items.some(item => item.libraryID !== libraryID)) {
			throw new Error('All items must be the same library');
		}
		
		let containsItems = collection => items.every(item => collection.hasItem(item));
		
		// Recently used collections above the full list, skipping any that already contain
		// all the items so that every slot is a usable target
		let recent = Zotero.Collections.getRecent(libraryID)
			.filter(collection => !containsItems(collection))
			.slice(0, RECENT_COLLECTIONS_SHOWN);
		if (recent.length) {
			let menuitems = recent.map((collection) => {
				let menuitem = document.createXULElement('menuitem');
				// Full path, since collections in different parts of the tree can share a name
				menuitem.setAttribute('label', _getCollectionPathLabel(collection));
				menuitem.setAttribute('image', collection.treeViewImage);
				menuitem.classList.add('menuitem-iconic');
				menuitem.addEventListener('command',
					() => this.addItemsToCollection(items, collection));
				return menuitem;
			});
			popup.append(...menuitems, document.createXULElement('menuseparator'));
		}
		
		let collections = Zotero.Collections.getByLibrary(libraryID);
		for (let col of collections) {
			let menuItem = Zotero.Utilities.Internal.createMenuForTarget(
				col,
				popup,
				null,
				(event, collection) => {
					if (event.target.tagName == 'menuitem') {
						this.addItemsToCollection(items, collection);
						event.stopPropagation();
					}
				},
				containsItems
			);
			popup.append(menuItem);
		}

		separator.hidden = !collections.length;
	};


	this.addItemsToCollection = async function (items, collection, createNew = false) {
		items = Zotero.Items.keepTopLevel(items);

		if (createNew) {
			if (collection) {
				throw new Error('collection must be null if createNew is true');
			}
			// Only allow targets within the current library for now
			// TODO: Come back to this once we support copying items between libraries from the Add to Collection menu
			let id = await this.newCollection(this.getSelectedCollections()[0]?.key);
			if (!id) {
				return;
			}
			collection = Zotero.Collections.get(id);
		}

		let ids = items.map(item => item.id);
		await Zotero.DB.executeTransaction(async () => {
			Zotero.UndoHistory.stageAction(
				'undo-action-add-to-collection',
				{ count: ids.length }
			);
			await collection.addItems(ids);
		});
		Zotero.Collections.addToRecent(collection);
	};


	this.addSelectedItemsToCollection = function (collection, createNew = false) {
		return this.addItemsToCollection(this.getSelectedItems(), collection, createNew);
	};

	
	this.onItemTreeActivate = function (event, items) {
		var viewOnDoubleClick = Zotero.Prefs.get('viewOnDoubleClick');
		// Mouse event
		if (event.button && items.length == 1 && viewOnDoubleClick) {
			ZoteroPane.viewItems([items[0]], event);
		}
		// Keyboard event
		else if (items.length < 20) {
			ZoteroPane_Local.viewItems(items, event);
		}
	};
	
	
	this.openPreferences = function (paneID) {
		Zotero.warn("ZoteroPane.openPreferences() is deprecated"
			+ " -- use Zotero.Utilities.Internal.openPreferences() instead");
		Zotero.Utilities.Internal.openPreferences(paneID);
	}
	
	
	/*
	 * Loads a URL following the standard modifier key behavior
	 *  (e.g. meta-click == new background tab, meta-shift-click == new front tab,
	 *  shift-click == new window, no modifier == frontmost tab
	 */
	this.loadURI = function (uris) {
		if(typeof uris === "string") {
			uris = [uris];
		}
		
		for (let i = 0; i < uris.length; i++) {
			let uri = uris[i];
			// Ignore javascript: and data: URIs
			if (uri.match(/^(javascript|data):/)) {
				return;
			}
			
			if (uri.match(/^(chrome|resource):/)) {
				Zotero.openInViewer(uri);
				continue;
			}
			
			// Handle no-content zotero: URLs (e.g., zotero://select) without opening viewer
			if (uri.startsWith('zotero:')) {
				let nsIURI = Services.io.newURI(uri, null, null);
				let handler = Services.io.getProtocolHandler("zotero").wrappedJSObject;
				let extension = handler.getExtension(nsIURI);
				if (extension.noContent) {
					extension.doAction(nsIURI);
					return;
				}
			}
			
			try {
				Zotero.launchURL(uri);
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
	}
	
	// TODO upon electron:
	// Technically just forwards to the react itemsView
	// but it is not as robust as XUL. Unfortunately we cannot use the original XUL
	// version since it causes terrible layout issues when mixing XUL and HTML
	// Keeping this function here since setting this message is technically
	// the responsibility of the ZoteroPane and should be independent upon itemsView,
	// which hopefully we will fix once electronero arrives
	function setItemsPaneMessage(content, lock) {
		if (this._itemsPaneMessageLocked) {
			return;
		}

		// Make message permanent
		if (lock) {
			this._itemsPaneMessageLocked = true;
		}

		if (this.itemsView) {
			this.itemsView.setItemsPaneMessage(content, lock);
		}
	}
	
	function clearItemsPaneMessage() {
		// If message box is locked, don't clear
		if (this._itemsPaneMessageLocked) {
			return;
		}
		
		if (this.itemsView) {
			this.itemsView.clearItemsPaneMessage();
		}
	}
	
	
	/**
	 * @return {Promise<Integer|null|false>} - The id of the new note in non-popup mode, null in
	 *     popup mode (where a note isn't created immediately), or false if library isn't editable
	 */
	this.newNote = async function (popup, parentKey, text, citeURI) {
		// Shouldn't be reachable with multiple libraries selected (toolbar is disabled),
		// but just in case
		let rows = this.getCollectionTreeRows();
		if (new Set(rows.map(r => r.ref.libraryID)).size > 1) {
			return;
		}

		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return false;
		}
		
		if (!text) {
			text = '';
		}
		text = text.trim();

		let markdown = text
			? text.split('\n').map(line => '> ' + line).join('\n')
			: '';
		if (citeURI) {
			markdown += (markdown ? '\n\n' : '') + `[Source](${citeURI})`;
		}

		let libraryID = this.getSelectedLibraryIDs()[0];
		let parentItemID;
		if (parentKey) {
			let parent = await Zotero.Items.getByLibraryAndKeyAsync(libraryID, parentKey);
			if (!parent) {
				throw new Error(`Parent item not found: ${parentKey}`);
			}
			parentItemID = parent.id;
		}
		let collections;
		if (!parentItemID && this.getCollectionTreeRows().every(row => row.isCollection())) {
			collections = this.getCollectionTreeRows().map(row => row.ref.id);
		}

		let item = await Zotero.Notes.createMarkdownAttachment({
			libraryID,
			parentItemID,
			collections,
			title: text ? 'Note' : 'Untitled Note',
			text: markdown,
		});

		await this.selectItem(item.id);
		if (!Zotero.test) {
			await Zotero.Notes.openMarkdownAttachment(item);
		}

		return item.id;
	};
	
	
	/**
	 * Creates a child note for the selected item or the selected item's parent
	 *
	 * @return {Promise}
	 */
	this.newChildNote = function (popup) {
		var selected = this.getSelectedItems()[0];
		var parentKey = selected.parentItemKey;
		parentKey = parentKey ? parentKey : selected.key;
		this.newNote(popup, parentKey);
	}
	
	
	// TODO: Move to server_connector
	this.addSelectedTextToCurrentNote = async function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		var text = event.currentTarget.ownerDocument.popupNode.ownerDocument.defaultView.getSelection().toString();
		var uri = event.currentTarget.ownerDocument.popupNode.ownerDocument.location.href;
		
		if (!text) {
			return false;
		}
		
		text = text.trim();
		
		if (!text.length) {
			return false;
		}
		
		text = '<blockquote' + (uri ? ' cite="' + uri + '"' : '') + '>'
			+ Zotero.Utilities.text2html(text) + "</blockquote>";
		
		var items = this.getSelectedItems();
		
		if (this.itemsView.selection.count == 1 && items[0] && items[0].isNote()) {
			var note = items[0].note;
			
			items[0].setNote(note + text);
			await items[0].saveTx();
			
			var noteElem = document.getElementById('zotero-note-editor')
			noteElem.focus();
			return true;
		}
		
		return false;
	};
	
	
	this.openNote = function (itemID, options = {
		parentKey: undefined,
		openInWindow: undefined
	}) {
		let {
			openInWindow,
		} = options;
		if (openInWindow === undefined) {
			openInWindow = Zotero.Prefs.get('openNoteInNewWindow');
		}

		return Zotero.Notes.open(itemID, undefined, {
			openInWindow,
		});
	};

	/**
	 * Opens a note in a new window
	 * @deprecated - use openNote() with openInWindow option
	 */
	this.openNoteWindow = function (itemID, col, parentKey) {
		return this.openNote(itemID, { col, parentKey, openInWindow: true });
	};
	
	this.findNoteWindow = function (itemID) {
		var name = 'zotero-note-' + itemID;
		var wm = Services.wm;
		var e = wm.getEnumerator('zotero:note');
		while (e.hasMoreElements()) {
			var w = e.getNext();
			if (w.name == name) {
				return w;
			}
		}
	};
	
	
	this.addAttachmentFromURI = async function (link, itemID) {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		var io = {};
		window.openDialog('chrome://zotero/content/attachLink.xhtml',
			'zotero-attach-uri-dialog', 'centerscreen, modal', io);
		if (!io.out) return;
		let item = await Zotero.Attachments.linkFromURL({
			url: io.out.link,
			parentItemID: itemID,
			title: io.out.title
		});
		await this.selectItem(item.id);
	};
	
	/**
	 * @param {Boolean} [link]
	 * @param {Number} [parentItemID]
	 * @param {String[]} [files] Used instead of showing a file picker - for tests
	 * @returns {Promise<Zotero.Item[] | null>}
	 */
	this.addAttachmentFromDialog = async function (link, parentItemID, files = null) {
		var libraryID;
		if (Zotero_Tabs.selectedType === 'library') {
			// Shouldn't be reachable with multiple libraries selected (toolbar is disabled),
			// but just in case
			let rows = this.getCollectionTreeRows();
			if (new Set(rows.map(r => r.ref.libraryID)).size > 1) {
				return null;
			}
			let collectionTreeRow = rows[0];
			if (link && collectionTreeRow.isPublications()) {
				Zotero.alert(
					null,
					Zotero.getString('general.error'),
					Zotero.getString('publications.error.linkedFilesCannotBeAdded')
				);
				return null;
			}
			libraryID = collectionTreeRow.ref.libraryID;
		}
		else {
			libraryID = Zotero.Items.get(parentItemID).libraryID;
		}
		
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return null;
		}
		// TODO: disable in menu
		if (!this.canEditFiles()) {
			this.displayCannotEditLibraryFilesMessage();
			return null;
		}
		if (link && Zotero.Libraries.get(libraryID).isGroup) {
			Zotero.alert(null, "", "Linked files cannot be added to group libraries.");
			return null;
		}
		
		if (!files) {
			var fp = new FilePicker();
			fp.init(window, Zotero.getString('pane.item.attachments.select'), fp.modeOpenMultiple);
			fp.appendFilters(fp.filterAll);

			if ((await fp.show()) != fp.returnOK) {
				return null;
			}

			files = fp.files;
		}
		var addedItems = [];
		var notifierQueue = new Zotero.Notifier.Queue();
		var collections;
		var fileBaseName;

		try {
			if (parentItemID) {
				// If only one item is being added, automatic renaming is enabled, and the parent item
				// doesn't have any other non-HTML file attachments, rename the file.
				// This should be kept in sync with itemTreeView::drop().
				if (files.length == 1 && Zotero.Attachments.shouldAutoRenameFile(link, libraryID)) {
					let parentItem = Zotero.Items.get(parentItemID);
					if (!parentItem.numNonHTMLFileAttachments()) {
						fileBaseName = await Zotero.Attachments.getRenamedFileBaseNameIfAllowedType(
							parentItem, files[0]
						);
					}
				}
			}
			// If not adding to an item, add to all selected collections
			else {
				collections = this.getSelectedCollections(true);
			}

			// If we have more than one file, we only want to call setAutoAttachmentTitle()
			// at the end, once the attachments know whether they have siblings
			let delaySetAutoAttachmentTitle = files.length > 1;

			for (let file of files) {
				let item;

				if (link) {
					// Rename linked file, with unique suffix if necessary
					try {
						if (fileBaseName) {
							let ext = Zotero.File.getExtension(file);
							let newName = await Zotero.File.rename(
								file,
								fileBaseName + (ext ? '.' + ext : ''),
								{
									unique: true
								}
							);
							// Update path in case the name was changed to be unique
							file = PathUtils.join(PathUtils.parent(file), newName);
						}
					}
					catch (e) {
						Zotero.logError(e);
					}

					item = await Zotero.Attachments.linkFromFile({
						file,
						title: delaySetAutoAttachmentTitle ? '' : undefined,
						parentItemID,
						collections: collections && collections.length ? collections : undefined,
						saveOptions: {
							notifierQueue
						},
					});
				}
				else {
					if (file.endsWith(".lnk")) {
						let win = Services.wm.getMostRecentWindow("navigator:browser");
						win.ZoteroPane.displayCannotAddShortcutMessage(file);
						continue;
					}

					item = await Zotero.Attachments.importFromFile({
						file,
						libraryID,
						fileBaseName,
						title: delaySetAutoAttachmentTitle ? '' : undefined,
						parentItemID,
						collections: collections && collections.length ? collections : undefined,
						saveOptions: {
							notifierQueue
						},
					});
				}

				addedItems.push(item);
			}

			if (delaySetAutoAttachmentTitle) {
				for (let item of addedItems) {
					item.setAutoAttachmentTitle();
					await item.saveTx({ notifierQueue });
				}
			}
		}
		finally {
			await Zotero.Notifier.commit(notifierQueue);
		}
		
		// Select added child attachments
		if (parentItemID && addedItems.length) {
			await this.selectItems(addedItems.map(item => item.id));
		}
		// Automatically retrieve metadata for top-level PDFs
		if (!parentItemID) {
			Zotero.RecognizeDocument.autoRecognizeItems(addedItems);
		}
		
		return addedItems;
	};
	
	
	this.findFilesForSelectedItems = async function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		await Zotero.Attachments.addAvailableFiles(this.getSelectedItems());
	};
	
	
	/**
	 * Shows progress dialog for a webpage/snapshot save request
	 */
	function _showPageSaveStatus(title) {
		var progressWin = new Zotero.ProgressWindow();
		progressWin.changeHeadline(Zotero.getString('ingester.scraping'));
		var icon = 'chrome://zotero/skin/treeitem-webpage.png';
		progressWin.addLines(title, icon)
		progressWin.show();
		progressWin.startCloseTimer();
	}
	
	/**
	 * @param	{Document}			doc
	 * @param	{String|Integer}	[itemType='webpage']	Item type id or name
	 * @param	{Boolean}			[saveSnapshot]			Force saving or non-saving of a snapshot,
	 *														regardless of automaticSnapshots pref
	 * @return {Promise<Zotero.Item>|false}
	 */
	this.addItemFromDocument = async function (doc, itemType, saveSnapshot, row) {
		_showPageSaveStatus(doc.title);
		
		// Save snapshot if explicitly enabled or automatically pref is set and not explicitly disabled
		saveSnapshot = saveSnapshot || (saveSnapshot !== false && Zotero.Prefs.get('automaticSnapshots'));
		
		// Save web page item by default
		if (!itemType) {
			itemType = 'webpage';
		}
		var data = {
			title: doc.title,
			url: doc.location.href,
			accessDate: "CURRENT_TIMESTAMP"
		}
		itemType = Zotero.ItemTypes.getID(itemType);
		var item = await this.newItem(itemType, data, row);
		var filesEditable = Zotero.Libraries.get(item.libraryID).filesEditable;
		
		if (saveSnapshot) {
			var link = false;
			
			if (link) {
				await Zotero.Attachments.linkFromDocument({
					document: doc,
					parentItemID: item.id
				});
			}
			else if (filesEditable) {
				await Zotero.Attachments.importFromDocument({
					document: doc,
					parentItemID: item.id
				});
			}
		}
		
		return item;
	};
	
	
	/**
	 * @return {Zotero.Item|false} - The saved item, or false if item can't be saved
	 */
	this.addItemFromURL = async function (url, itemType, saveSnapshot, row) {
		url = Zotero.Utilities.Internal.resolveIntermediateURL(url);
		
		let [mimeType, hasNativeHandler] = await Zotero.MIME.getMIMETypeFromURL(url);
		
		// If native type, save using a hidden browser
		if (hasNativeHandler) {
			var deferred = Zotero.Promise.defer();
			
			var processor = function (doc) {
				return ZoteroPane_Local.addItemFromDocument(doc, itemType, saveSnapshot, row)
				.then(function (item) {
					deferred.resolve(item)
				});
			};
			try {
				await Zotero.HTTP.processDocuments([url], processor);
			} catch (e) {
				Zotero.debug(e, 1);
				deferred.reject(e);
			}
			
			return deferred.promise;
		}
		// Otherwise create placeholder item, attach attachment, and update from that
		else {
			if (!itemType) {
				itemType = 'webpage';
			}
			
			var item = await ZoteroPane_Local.newItem(itemType, {}, row)
			var filesEditable = Zotero.Libraries.get(item.libraryID).filesEditable;
			
			// Save snapshot if explicitly enabled or automatically pref is set and not explicitly disabled
			if (saveSnapshot || (saveSnapshot !== false && Zotero.Prefs.get('automaticSnapshots'))) {
				var link = false;
				
				if (link) {
					//Zotero.Attachments.linkFromURL(doc, item.id);
				}
				else if (filesEditable) {
					var attachmentItem = await Zotero.Attachments.importFromURL({
						url,
						parentItemID: item.id,
						contentType: mimeType
					});
					if (attachmentItem) {
						item.setField('title', attachmentItem.getField('title'));
						item.setField('url', attachmentItem.getField('url'));
						item.setField('accessDate', attachmentItem.getField('accessDate'));
						await item.saveTx();
					}
				}
			}
			
			return item;
		}
	};
	
	
	this.viewItems = async function (items, event, options = {}) {
		let { noLocateOnMissing } = options;
		for (let i = 0; i < items.length; i++) {
			let item = items[i];
			if (item.isRegularItem()) {
				// Prefer local file attachments
				let attachment = await item.getBestAttachment();
				if (attachment) {
					await this.viewAttachment(attachment.id, event, noLocateOnMissing, options);
					continue;
				}
				
				// Fall back to URI field, then DOI
				var uri = item.getField('url');
				if (!uri) {
					var doi = item.getField('DOI');
					if (doi) {
						// Pull out DOI, in case there's a prefix
						doi = Zotero.Utilities.cleanDOI(doi);
						if (doi) {
							uri = "https://doi.org/" + encodeURIComponent(doi);
						}
					}
				}
				
				// Fall back to first attachment link
				if (!uri) {
					let attachmentID = item.getAttachments()[0];
					if (attachmentID) {
						let attachment = await Zotero.Items.getAsync(attachmentID);
						if (attachment) uri = attachment.getField('url');
					}
				}
				
				if (uri) {
					this.loadURI(uri, event);
				}
			}
			else if (item.isNote()) {
				if (!this.collectionsView.editable) {
					continue;
				}
				let openInWindow = event?.shiftKey || options.forceAlternateWindowBehavior;
				ZoteroPane.openNote(item.id, { openInWindow });
			}
			else if (item.isAttachment()) {
				await this.viewAttachment(item.id, event, noLocateOnMissing, options);
			}
			else if (item.isAnnotation()) {
				this.viewAttachment(item.parentItemID, event, false,
					Object.assign(
						{ location: { annotationID: item.key } }, options
					));
			}
		}
	};
	
	
	this.viewAttachment = Zotero.serial(async function (itemIDs, event, noLocateOnMissing, extraData) {
		// If view isn't editable, don't show Locate button, since the updated
		// path couldn't be sent back up
		if (!this.collectionsView.editable) {
			noLocateOnMissing = true;
		}
		
		if(typeof itemIDs != "object") itemIDs = [itemIDs];
		
		var launchFile = async (path, item) => {
			let contentType = item.attachmentContentType;
			// Fix blank/incorrect EPUB and PDF content types
			let sniffType = async () => {
				let path = await item.getFilePathAsync();
				return Zotero.MIME.sniffForMIMEType(await Zotero.File.getSample(path));
			};
			if (!contentType || contentType === 'application/octet-stream') {
				let sniffedType = await sniffType();
				if (sniffedType === 'application/pdf' || sniffedType === 'application/epub+zip') {
					contentType = sniffedType;
				}
			}
			else if (contentType === 'application/epub' && (await sniffType()) === 'application/epub+zip') {
				contentType = 'application/epub+zip';
			}
			if (item.attachmentContentType !== contentType) {
				item.attachmentContentType = contentType;
				await item.saveTx();
			}

			let openInWindow = Zotero.Prefs.get('openReaderInNewWindow');
			let useAlternateWindowBehavior = event?.shiftKey || extraData?.forceAlternateWindowBehavior;
			if (useAlternateWindowBehavior) {
				openInWindow = !openInWindow;
			}
			await Zotero.FileHandlers.open(item, {
				location: extraData?.location,
				openInWindow,
			});
		};
		
		for (let i = 0; i < itemIDs.length; i++) {
			let itemID = itemIDs[i];
			let item = await Zotero.Items.getAsync(itemID);
			if (!item.isAttachment()) {
				throw new Error("Item " + itemID + " is not an attachment");
			}
			
			Zotero.debug("Viewing attachment " + item.libraryKey);
			
			if (item.attachmentLinkMode == Zotero.Attachments.LINK_MODE_LINKED_URL) {
				this.loadURI(item.getField('url'), event);
				continue;
			}
			
			let isLinkedFile = !item.isStoredFileAttachment();
			let path = item.getFilePath();
			if (!path) {
				ZoteroPane_Local.showAttachmentNotFoundDialog(
					item,
					path,
					{
						noLocate: true,
						notOnServer: true,
						linkedFile: isLinkedFile
					}
				);
				return;
			}
			let fileExists;
			let pathIsValid;
			try {
				fileExists = await IOUtils.exists(path);
				pathIsValid = true;
			}
			catch (e) {
				Zotero.logError(e);
				fileExists = false;
				pathIsValid = false;
			}
			
			// If the file is an evicted iCloud Drive file, launch that to trigger a download.
			// As of 10.13.6, launching an .icloud file triggers the download and opens the
			// associated program (e.g., Preview) but won't actually open the file, so we wait a bit
			// for the original file to exist and then continue with regular file opening below.
			//
			// To trigger eviction for testing, use Cirrus from https://eclecticlight.co/downloads/
			if (!fileExists && pathIsValid && Zotero.isMac && isLinkedFile) {
				// Get the path to the .icloud file
				let iCloudPath = Zotero.File.getEvictedICloudPath(path);
				if (await IOUtils.exists(iCloudPath)) {
					Zotero.debug("Triggering download of iCloud file");
					await launchFile(iCloudPath, item);
					let time = new Date();
					let maxTime = 5000;
					let revealed = false;
					while (true) {
						// If too much time has elapsed, just reveal the file in Finder instead
						if (new Date() - time > maxTime) {
							Zotero.debug(`File not available after ${maxTime} -- revealing instead`);
							try {
								Zotero.File.reveal(iCloudPath);
								revealed = true;
							}
							catch (e) {
								Zotero.logError(e);
								// In case the main file became available
								try {
									Zotero.File.reveal(path);
									revealed = true;
								}
								catch (e) {
									Zotero.logError(e);
								}
							}
							break;
						}
						
						// Wait a bit for the download and check again
						await Zotero.Promise.delay(250);
						Zotero.debug("Checking for downloaded file");
						if (await IOUtils.exists(path)) {
							Zotero.debug("File is ready");
							fileExists = true;
							break;
						}
					}
					
					if (revealed) {
						continue;
					}
				}
			}
			
			if (!fileExists) {
				this.showAttachmentNotFoundDialog(
					item,
					path,
					{
						noLocate: noLocateOnMissing,
						notOnServer: false,
						linkedFile: isLinkedFile
					}
				);
				return;
			}
			
			Zotero.Notifier.trigger('redraw', 'item', []);
			
			Zotero.debug("Opening " + path);
			await launchFile(path, item);
			// Trigger after launchFile(), which may save a content-type fix
			// to the item -- 'open' observers save changes to the item
			// (e.g., lastRead), which could discard an in-flight change
			Zotero.Notifier.trigger('open', 'file', item.id);
		}
	});
	
	this.viewPDF = async function (itemID, location) {
		await this.viewAttachment(itemID, null, false, { location });
	};
	
	
	/**
	 * Update the parent of the selected items
	 *
	 * An accessible alternative to dragging/dropping a child item between top-level items
	*/
	this.changeParentItem = async function () {
		let selectedItems = this.getSelectedItems();
		// Only applies when selected items are not top level items
		if (selectedItems.some(item => item.isRegularItem())) return;

		let libraryID = this.getSelectedLibraryIDs()[0];
		let shouldConvertToStandaloneAttachment = false;
		let extraButtons = [];
		// Keep in sync with Zotero.RecognizeDocument.canRecognize()
		let canBeMovedOutOfParent = !selectedItems.some(item => item.isWebAttachment() && !item.isPDFAttachment() && !item.isEPUBAttachment());
		// Add a button to the dialog to make items standalone, if applicable
		if (canBeMovedOutOfParent) {
			// Determine which label to show. "Convert to standalone attachment(s)/note(s)"
			let allNotes = selectedItems.every(item => item.isNote());
			let allAttachments = selectedItems.every(item => item.isAttachment());
			let l10nId = `select-items-convertToStandalone${allNotes ? "Note" : ""}${allAttachments ? "Attachment" : ""}`;
			extraButtons = [{
				type: "extra1",
				l10nLabel: l10nId,
				l10nArgs: { count: selectedItems.length },
				onclick: function (event) {
					shouldConvertToStandaloneAttachment = true;
					let doc = event.target.ownerDocument;
					// if accept button is disabled, dialog cannot be accepted
					doc.querySelector("dialog button[dlgtype='accept']").removeAttribute("disabled");
					doc.querySelector("dialog").acceptDialog();
				},
				isHidden: function () {
					return selectedItems.every(item => !item.parentID);
				}
			}];
		}
		let io = {
			dataIn: null,
			dataOut: null,
			itemTreeID: 'change-parent-item-select-item-dialog',
			filterLibraryIDs: [libraryID],
			singleSelection: true,
			onlyRegularItems: true,
			hideCollections: ['duplicates', 'trash', 'feeds', 'unfiled', 'retracted', 'publications'],
			extraButtons: extraButtons
		};
		// The new parent needs to be selected in the dialog
		window.openDialog('chrome://zotero/content/selectItemsDialog.xhtml', '',
			'chrome,dialog=no,modal,centerscreen,resizable=yes', io);

		// If "Convert to Standalone Attachment" is selected, make all attachments top-level items
		if (shouldConvertToStandaloneAttachment) {
			await Zotero.DB.executeTransaction(async () => {
				Zotero.UndoHistory.stageAction(
					'undo-action-convert-to-standalone',
					{ count: selectedItems.length }
				);

				for (let item of selectedItems) {
					let parent = Zotero.Items.get(item.parentID);
					if (parent) {
						// Place attachment into the same collections as the old parent item
						for (let collectionID of parent.getCollections()) {
							item.addToCollection(collectionID);
						}
					}
					// Unlink parent item
					item.parentID = null;
					await item.save({ skipSelect: true });
				}
			});
			return;
		}
		if (!io.dataOut?.length) return;

		let newParentItem = Zotero.Items.get(io.dataOut);
		
		if (!newParentItem.length) return;

		await Zotero.DB.executeTransaction(async () => {
			Zotero.UndoHistory.stageAction(
				'undo-action-change-parent-item',
				{ count: selectedItems.length }
			);

			for (let item of selectedItems) {
				item.parentID = newParentItem[0].id;
				await item.save({ skipSelect: true });
			}
		});
	};
	/**
	 * @deprecated
	 */
	this.launchFile = function (file) {
		Zotero.debug("ZoteroPane.launchFile() is deprecated -- use Zotero.launchFile()", 2);
		Zotero.launchFile(file);
	}
	
	
	/**
	 * @deprecated
	 */
	this.launchURL = function (url) {
		Zotero.debug("ZoteroPane.launchURL() is deprecated -- use Zotero.launchURL()", 2);
		return Zotero.launchURL(url);
	}
	
	
	this.showInLibrary = function () {
		switch (Zotero_Tabs.selectedType) {
			case 'reader': {
				let reader = Zotero.Reader.getByTabID(Zotero_Tabs.selectedID);
				if (reader) {
					let item = Zotero.Items.get(reader.itemID);
					let itemID = item.parentID || item.id;
					return ZoteroPane.selectItems([itemID]);
				}
				return;
			}
			case 'note': {
				let tab = Zotero_Tabs.getTabInfo(Zotero_Tabs.selectedID);
				if (tab.data.itemID) {
					return ZoteroPane.selectItems([tab.data.itemID]);
				}
				return;
			}
			default:
				return;
		}
	};
	
	
	function viewSelectedAttachment(event, noLocateOnMissing)
	{
		if (this.itemsView && this.itemsView.selection.count == 1) {
			this.viewAttachment(this.getSelectedItems(true)[0], event, noLocateOnMissing);
		}
	}
	
	
	this.canShowItemInFilesystem = function (item) {
		return (item.isRegularItem() && item.numFileAttachments()) || item.isFileAttachment();
	};
	
	
	this.openSelectedFiles = async function (event) {
		let targets = await this._itemMenu.getOpenFileTargets(this.getSelectedItems());
		let ids = targets.map(attachment => attachment.id);
		if (ids.length) {
			await this.viewAttachment(ids, event);
		}
	};

	this.openSelectedURLs = function (event) {
		let urls = this.getSelectedItems()
			.map(item => this._itemMenu.getOnlineURL(item))
			.filter(url => !!url);
		if (urls.length) {
			this.loadURI(urls, event);
		}
	};

	this.showItemsInFilesystem = async function (items = this.getSelectedItems()) {
		let attachments = (await Promise.all(
			items.map((item) => {
				if (item.isRegularItem()) {
					return item.getBestAttachment();
				}
				else if (item.isFileAttachment()) {
					return item;
				}
				else {
					return null;
				}
			})
		)).filter(Boolean);
		for (let attachment of attachments) {
			await this.showAttachmentInFilesystem(attachment.id);
		}
	};
	
	
	this.showAttachmentInFilesystem = async function (itemID, noLocateOnMissing) {
		var attachment = await Zotero.Items.getAsync(itemID)
		if (attachment.attachmentLinkMode == Zotero.Attachments.LINK_MODE_LINKED_URL) return;
		
		var path = attachment.getFilePath();
		
		let fileExists;
		let pathIsValid;
		try {
			fileExists = await IOUtils.exists(path);
			pathIsValid = true;
		}
		catch (e) {
			Zotero.logError(e);
			fileExists = false;
			pathIsValid = false;
		}
		
		// If file doesn't exist but an evicted iCloud Drive file does, reveal that instead
		if (!fileExists && pathIsValid && Zotero.isMac && !attachment.isStoredFileAttachment()) {
			let iCloudPath = Zotero.File.getEvictedICloudPath(path);
			if (await IOUtils.exists(iCloudPath)) {
				path = iCloudPath;
				fileExists = true;
			}
		}
		
		if (!fileExists) {
			this.showAttachmentNotFoundDialog(
				attachment,
				path,
				{
					noLocate: noLocateOnMissing,
					notOnServer: false,
					linkedFile: attachment.isLinkedFileAttachment()
				}
			);
			return;
		}
		
		let file = Zotero.File.pathToFile(path);
		try {
			Zotero.debug("Revealing " + file.path);
			file.reveal();
		}
		catch {
			// On platforms that don't support nsIFile.reveal() (e.g. Linux),
			// launch the parent directory
			Zotero.launchFile(file.parent);
		}
		Zotero.Notifier.trigger('reveal', 'file', attachment.id);
	};
	
	
	this.showPublicationsWizard = function (items) {
		var io = {
			hasFiles: false,
			hasNotes: false,
			hasRights: null // 'all', 'some', or 'none'
		};
		var allItemsHaveRights = true;
		var noItemsHaveRights = true;
		// Determine whether any/all items have files, notes, or Rights values
		for (let i = 0; i < items.length; i++) {
			let item = items[i];
			
			// Files
			if (!io.hasFiles && item.numAttachments()) {
				let attachmentIDs = item.getAttachments();
				io.hasFiles = Zotero.Items.get(attachmentIDs).some(
					attachment => attachment.isStoredFileAttachment()
				);
			}
			// Notes
			if (!io.hasNotes && item.numNotes()) {
				io.hasNotes = true;
			}
			// Rights
			if (item.getField('rights')) {
				noItemsHaveRights = false;
			}
			else {
				allItemsHaveRights = false;
			}
		}
		io.hasRights = allItemsHaveRights ? 'all' : (noItemsHaveRights ? 'none' : 'some');
		window.openDialog('chrome://zotero/content/publicationsDialog.xhtml', '', 'chrome,modal,centerscreen', io);
		return io.keepRights !== undefined ? io : false;
	};
	
	
	/**
	 * Test if the user can edit the currently selected view
	 *
	 * @param {Integer} [row] Row index - ignored if not in library tab
	 * @return {Boolean} TRUE if user can edit, FALSE if not
	 */
	this.canEdit = function (row) {
		switch (Zotero_Tabs.selectedType) {
			case 'library':
			{
				// Currently selected row
				if (row === undefined) {
					row = this.collectionsView.selection.focused;
				}
				return this.collectionsView.getRow(row).editable;
			}
			default:
			{
				let tabInfo = Zotero_Tabs.getTabInfo();
				let item = Zotero.Items.get(tabInfo.data?.itemID);
				if (item) {
					return item.isEditable();
				}
				return false;
			}
		}
	};
	
	
	/**
	 * Test if the user can edit the parent library of the selected view
	 *
	 * @param {Integer} [row] Row index - ignored if not in library tab
	 * @return {Boolean} TRUE if user can edit, FALSE if not
	 */
	this.canEditLibrary = function (row) {
		switch (Zotero_Tabs.selectedType) {
			case 'library': // Currently selected row
				if (row === undefined) {
					row = this.collectionsView.selection.focused;
				}
				return Zotero.Libraries.get(this.collectionsView.getRow(row).ref.libraryID).editable;
			default:
				// All non-library tabs: canEditLibrary() == canEdit()
				return this.canEdit(row);
		}
	};
	
	
	/**
	 * Test if the user can edit the currently selected library/collection
	 *
	 * @param	{Integer}	[row]
	 *
	 * @return	{Boolean}		TRUE if user can edit, FALSE if not
	 */
	this.canEditFiles = function (row) {
		switch (Zotero_Tabs.selectedType) {
			case 'library':
				// Currently selected row
				if (row === undefined) {
					row = this.collectionsView.selection.focused;
				}
				return this.collectionsView.getRow(row).filesEditable;
			case 'reader': {
				let itemID = Zotero.Reader.getByTabID(Zotero_Tabs.selectedID)?.itemID;
				if (!itemID) {
					throw new Error('Reader tab has no itemID');
				}
				return Zotero.Items.get(itemID).library.filesEditable;
			}
			default:
				return false;
		}
	};
	
	
	this.displayCannotEditLibraryMessage = function () {
		Services.prompt.alert(null, "", Zotero.getString('save.error.cannotMakeChangesToCollection'));
	}
	
	
	this.displayCannotEditLibraryFilesMessage = function () {
		Services.prompt.alert(null, "", Zotero.getString('save.error.cannotAddFilesToCollection'));
	}
	
	
	this.displayCannotAddToMyPublicationsMessage = function () {
		Services.prompt.alert(null, "", Zotero.getString('save.error.cannotAddToMyPublications'));
	}
	
	
	// TODO: Figure out a functioning way to get the original path and just copy the real file
	this.displayCannotAddShortcutMessage = function (path) {
		Zotero.alert(
			null,
			Zotero.getString("general.error"),
			Zotero.getString("file.error.cannotAddShortcut") + (path ? "\n\n" + path : "")
		);
	}
	
	
	this.showAttachmentNotFoundDialog = async function (item, path, options = {}) {
		var { noLocate, notOnServer, linkedFile } = options;

		if (item.isLinkedFileAttachment() && (await this.checkForLinkedFilesToRelink(item))) {
			return;
		}

		var title = Zotero.getString('pane.item.attachments.fileNotFound.title');
		var text = Zotero.getString(
				'pane.item.attachments.fileNotFound.text1' + (path ? '.path' : '')
			)
			+ (path ? "\n\n" + path : '')
			+ "\n\n"
			+ Zotero.getString(
				'pane.item.attachments.fileNotFound.text2.'
					+ (options.linkedFile
						? 'linked'
						: 'stored' + (notOnServer ? '.notOnServer' : '')
					),
				[ZOTERO_CONFIG.CLIENT_NAME, ZOTERO_CONFIG.DOMAIN_NAME]
			);
		var supportURL = linkedFile
			? 'https://github.com/EricBright/CiteWell'
			: 'https://github.com/EricBright/CiteWell';
		
		var ps = Services.prompt;
		
		// Don't show Locate button
		if (noLocate) {
			let buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_OK
				+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_IS_STRING;
			let index = ps.confirmEx(null,
				title,
				text,
				buttonFlags,
				null,
				Zotero.getString('general.moreInformation'),
				null, null, {}
			);
			if (index == 1) {
				this.loadURI(supportURL, { metaKey: true, shiftKey: true });
			}
			return;
		}
		
		var buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING
			+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL
			+ ps.BUTTON_POS_2 * ps.BUTTON_TITLE_IS_STRING;
		var index = ps.confirmEx(null,
			title,
			text,
			buttonFlags,
			Zotero.getString('general.locate'),
			null,
			Zotero.getString('general.moreInformation')
			, null, {}
		);
		
		if (index == 0) {
			this.relinkAttachment(item.id);
		}
		else if (index == 2) {
			this.loadURI(supportURL, { metaKey: true, shiftKey: true });
		}
	}


	/**
	 * Prompt the user to relink one or all of the attachment files found in
	 * the LABD.
	 *
	 * @param {Zotero.Item} item
	 * @param {String} path Path to the file matching `item`
	 * @param {Number} numOthers If zero, "Relink All" option is not offered
	 * @return {'one' | 'all' | 'manual' | 'cancel'}
	 */
	this.showLinkedFileFoundAutomaticallyDialog = function (item, path, numOthers) {
		let ps = Services.prompt;

		let title = Zotero.getString('pane.item.attachments.autoRelink.title');
		let text = Zotero.getString('pane.item.attachments.autoRelink.text1') + '\n\n'
			+ Zotero.getString('pane.item.attachments.autoRelink.text2', item.getFilePath()) + '\n\n'
			+ Zotero.getString('pane.item.attachments.autoRelink.text3', path) + '\n\n'
			+ Zotero.getString('pane.item.attachments.autoRelink.text4', Zotero.appName);
		let buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING
			+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL
			+ ps.BUTTON_POS_2 * ps.BUTTON_TITLE_IS_STRING;
		let index = ps.confirmEx(null,
			title,
			text,
			buttonFlags,
			Zotero.getString('pane.item.attachments.autoRelink.relink'),
			null,
			Zotero.getString('pane.item.attachments.autoRelink.locateManually'),
			null, {}
		);
		
		if (index == 1) {
			// Cancel
			return 'cancel';
		}
		else if (index == 2) {
			// Locate Manually...
			return 'manual';
		}
		
		// Relink
		if (!numOthers) {
			return 'one';
		}

		title = Zotero.getString('pane.item.attachments.autoRelinkOthers.title');
		text = Zotero.getString('pane.item.attachments.autoRelinkOthers.text', numOthers, numOthers);
		buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING
			+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL;
		index = ps.confirmEx(null,
			title,
			text,
			buttonFlags,
			Zotero.getString(
				numOthers == 1
					? 'pane.item.attachments.autoRelink.relink'
					: 'pane.item.attachments.autoRelink.relinkAll'
			),
			null, null, null, {}
		);
		
		return index == 0 ? 'all' : 'one';
	};
	
	
	this.recognizeSelected = function () {
		Zotero.RecognizeDocument.recognizeItems(ZoteroPane.getSelectedItems());
		Zotero.ProgressQueues.get('recognize').getDialog().open();
	};
	
	
	this.unrecognizeSelected = async function () {
		var items = ZoteroPane.getSelectedItems();
		for (let item of items) {
			await Zotero.RecognizeDocument.unrecognize(item);
		}
	};
	
	
	this.createParentItemsFromSelected = async function () {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		let items = this.getSelectedItems();

		if (items.length > 1) {
			for (let i = 0; i < items.length; i++) {
				let item = items[i];
				if (!item.isTopLevelItem() || item.isRegularItem()) {
					throw new Error('Item ' + item.id + ' is not a top-level attachment');
				}

				await this.createEmptyParent(item);
			}
		}
		else {
			// Ask for an identifier if there is only one item
			let item = items[0];
			if (!item.isAttachment() || !item.isTopLevelItem()) {
				throw new Error('Item ' + item.id + ' is not a top-level attachment');
			}

			let io = { dataIn: { item }, dataOut: null };
			window.openDialog('chrome://zotero/content/createParentDialog.xhtml', '', 'chrome,modal,centerscreen', io);
			if (!io.dataOut) {
				return false;
			}

			// If we made a parent, attach the child
			if (io.dataOut.parent) {
				await Zotero.DB.executeTransaction(async function () {
					item.parentID = io.dataOut.parent.id;
					await item.save();
				});
			}
			// If they clicked manual entry then make a dummy parent
			else {
				await this.createEmptyParent(item);
			}
		}

		for (let item of items) {
			if (Zotero.Attachments.shouldAutoRenameAttachment(item)) {
				let path = item.getFilePath();
				if (!path) {
					Zotero.debug('No path for attachment ' + item.key);
					continue;
				}
				let fileBaseName = Zotero.Attachments.getFileBaseNameFromItem(item.parentItem, { attachmentTitle: item.getField('title') });
				let ext = Zotero.Attachments.getCorrectFileExtension(item);
				let newName = fileBaseName + (ext ? '.' + ext : '');
				let result = await item.renameAttachmentFile(newName, { overwrite: false, unique: true });
				if (result !== true) {
					throw new Error('Error renaming ' + path);
				}
				item.setAutoAttachmentTitle();
				await item.saveTx();
			}
		}
	};
	
	
	this.createEmptyParent = async function (item) {
		await Zotero.DB.executeTransaction(async function () {
			// TODO: remove once there are no top-level web attachments
			if (item.isWebAttachment()) {
				var parent = new Zotero.Item('webpage');
			}
			else {
				var parent = new Zotero.Item('document');
			}
			parent.libraryID = item.libraryID;
			
			let title = item.getField('title');
			// If the attachment was named after its filename, remove the extension
			if (title === item.attachmentFilename) {
				title = title.replace(/\.[^.]+$/, '');
			}
			parent.setField('title', title);
			
			if (item.isWebAttachment()) {
				parent.setField('accessDate', item.getField('accessDate'));
				parent.setField('url', item.getField('url'));
			}
			
			let itemID = await parent.save();
			item.parentID = itemID;
			await item.save();
		});
	};
	
	
	this.exportPDF = async function (itemID) {
		let item = await Zotero.Items.getAsync(itemID);
		if (!item || !item.isPDFAttachment()) {
			throw new Error('Item ' + itemID + ' is not a PDF attachment');
		}
		let filename = item.attachmentFilename;
		
		var fp = new FilePicker();
		// TODO: Localize
		fp.init(window, "Export File", fp.modeSave);
		fp.appendFilter("PDF", "*.pdf");
		fp.defaultString = filename;
		
		var rv = await fp.show();
		if (rv === fp.returnOK || rv === fp.returnReplace) {
			let outputFile = fp.file;
			await Zotero.PDFWorker.export(item.id, outputFile, true);
		}
	};
	
	
	// TEMP: Quick implementation
	this.exportSelectedFiles = async function () {
		var items = ZoteroPane.getSelectedItems()
			.reduce((arr, item) => {
				if (item.isPDFAttachment()) {
					return arr.concat([item]);
				}
				if (item.isRegularItem()) {
					return arr.concat(item.getAttachments()
						.map(x => Zotero.Items.get(x))
						.filter(x => x.isPDFAttachment()));
				}
				return arr;
			}, []);
		// Deduplicate, in case parent and child items are both selected
		items = [...new Set(items)];
		
		if (!items.length) return;
		if (items.length == 1) {
			await this.exportPDF(items[0].id);
			return;
		}
		
		var fp = new FilePicker();
		// TODO: Localize
		fp.init(window, "Export Files", fp.modeGetFolder);
		
		var rv = await fp.show();
		if (rv === fp.returnOK || rv === fp.returnReplace) {
			let folder = fp.file;
			for (let item of items) {
				let outputFile = PathUtils.join(folder, item.attachmentFilename);
				if (await IOUtils.exists(outputFile)) {
					let newNSIFile = Zotero.File.pathToFile(outputFile);
					newNSIFile.createUnique(Components.interfaces.nsIFile.NORMAL_FILE_TYPE, 0o644);
					outputFile = newNSIFile.path;
					newNSIFile.remove(null);
				}
				await Zotero.PDFWorker.export(item.id, outputFile, true);
			}
		}
	};
	
	this.convertLinkedFilesToStoredFiles = async function () {
		if (!this.canEdit() || !this.canEditFiles()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		var items = this.getSelectedItems();
		var attachments = new Set();
		for (let item of items) {
			// Add all child link attachments of regular items
			if (item.isRegularItem()) {
				for (let id of item.getAttachments()) {
					let attachment = await Zotero.Items.getAsync(id);
					if (attachment.isLinkedFileAttachment()) {
						attachments.add(attachment);
					}
				}
			}
			// And all selected link attachments
			else if (item.isLinkedFileAttachment()) {
				attachments.add(item);
			}
		}
		var num = attachments.size;
		
		var ps = Services.prompt;
		var buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING
			+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL;
		var deleteOriginal = {};
		var index = ps.confirmEx(null,
			Zotero.getString('attachment.convertToStored.title', [num], num),
			Zotero.getString('attachment.convertToStored.text', [num], num),
			buttonFlags,
			Zotero.getString('general.continue'),
			null,
			null,
			Zotero.getString('attachment.convertToStored.deleteOriginal', [num], num),
			deleteOriginal
		);
		if (index != 0) {
			return;
		}
		for (let item of attachments) {
			try {
				let converted = await Zotero.Attachments.convertLinkedFileToStoredFile(
					item,
					{
						move: deleteOriginal.value
					}
				);
				if (!converted) {
					// Not found
					continue;
				}
			}
			catch (e) {
				Zotero.logError(e);
				continue;
			}
		}
	};


	/**
	 * Attempt to find a file in the LABD matching the passed attachment
	 * by searching successive subdirectories. Prompt the user if a match is
	 * found and offer to relink one or all matching files in the directory.
	 * The user can also choose to relink manually, which opens a file picker.
	 *
	 * If the synced path is 'C:\Users\user\Documents\Dissertation\Files\Paper.pdf',
	 * the LABD is '/Users/user/Documents', and the (not yet known) correct local
	 * path is '/Users/user/Documents/Dissertation/Files/Paper.pdf', check:
	 *
	 * 1. /Users/user/Documents/Users/user/Documents/Dissertation/Files/Paper.pdf
	 * 2. /Users/user/Documents/user/Documents/Dissertation/Files/Paper.pdf
	 * 3. /Users/user/Documents/Documents/Dissertation/Files/Paper.pdf
	 * 4. /Users/user/Documents/Dissertation/Files/Paper.pdf
	 *
	 * If line 4 had not been the correct local path (in other words, if no file
	 * existed at that path), we would have continued on to check
	 * '/Users/user/Documents/Dissertation/Paper.pdf'. If that did not match,
	 * with no more segments in the synced path to drop, we would have given up.
	 *
	 * Once we find the file, check for other linked files beginning with
	 * C:\Users\user\Documents\Dissertation\Files and see if they exist relative
	 * to /Users/user/Documents/Dissertation/Files, and prompt to relink them
	 * all if so.
	 *
	 * @param {Zotero.Item} item
	 * @return {Promise<Boolean>} True if relinked successfully or canceled
	 */
	this.checkForLinkedFilesToRelink = async function (item) {
		const PATH_SEP = Zotero.isWin ? '\\' : '/';
		
		// Split on any separator, join with the platform separator for PathUtils
		let split = path => path.split(/[/\\]/);
		let join = (base, ...segments) => [base.replace(/\//g, PATH_SEP), ...segments].join(PATH_SEP);
		
		Zotero.debug('Attempting to relink automatically');
		
		let basePath = Zotero.Prefs.get('baseAttachmentPath');
		if (!basePath) {
			Zotero.debug('No LABD');
			return false;
		}
		basePath = Zotero.File.normalizeToUnix(basePath);
		Zotero.debug('LABD path: ' + basePath);

		let syncedPath = item.getFilePath();
		if (!syncedPath) {
			Zotero.debug('No synced path');
			return false;
		}
		syncedPath = Zotero.File.normalizeToUnix(syncedPath);
		Zotero.debug('Synced path: ' + syncedPath);

		if (Zotero.File.directoryContains(basePath, syncedPath)) {
			// Already in the LABD - nothing to do
			Zotero.debug('Synced path is already within LABD');
			return false;
		}

		// We can't use PathUtils.parent because that function expects paths valid for the current platform...
		// but we can't normalize first because we're going to be comparing it to other un-normalized paths
		let unNormalizedDirname = item.getFilePath();
		let lastSlash = Math.max(
			unNormalizedDirname.lastIndexOf('/'),
			unNormalizedDirname.lastIndexOf('\\')
		);
		if (lastSlash != -1) {
			unNormalizedDirname = unNormalizedDirname.substring(0, lastSlash + 1);
		}

		let parts = split(syncedPath);
		for (let segmentsToDrop = 0; segmentsToDrop < parts.length; segmentsToDrop++) {
			let correctedPath = join(basePath, ...parts.slice(segmentsToDrop));

			try {
				if (!(await IOUtils.exists(correctedPath))) {
					Zotero.debug('Does not exist: ' + correctedPath);
					continue;
				}
			}
			catch (e) {
				// IOUtils.exists() throws if the path is invalid - suppress that
				if (e.message.includes('Could not parse path')) {
					Zotero.debug('Invalid path: ' + correctedPath);
					continue;
				}
				// Otherwise this could be a meaningful filesystem error, so re-throw
				throw e;
			}
			Zotero.debug('Exists! ' + correctedPath);

			let otherUnlinked = await Zotero.Items.findMissingLinkedFiles(
				item.libraryID,
				unNormalizedDirname
			);
			let othersToRelink = new Map();
			for (let otherItem of otherUnlinked) {
				if (otherItem.id === item.id) continue;
				let otherParts = split(otherItem.getFilePath())
					// Slice as much off the beginning as when creating correctedPath
					.slice(segmentsToDrop);
				if (!otherParts.length) continue;
				let otherCorrectedPath = join(basePath, ...otherParts);
				if (await IOUtils.exists(otherCorrectedPath)) {
					othersToRelink.set(otherItem, otherCorrectedPath);
				}
			}

			let choice = this.showLinkedFileFoundAutomaticallyDialog(item, correctedPath, othersToRelink.size);
			switch (choice) {
				case 'one':
					await item.relinkAttachmentFile(correctedPath);
					return true;
				case 'all':
					await item.relinkAttachmentFile(correctedPath);
					for (let [otherItem, otherCorrectedPath] of othersToRelink) {
						await otherItem.relinkAttachmentFile(otherCorrectedPath);
					}
					return true;
				case 'manual':
					await this.relinkAttachment(item.id);
					return true;
				case 'cancel':
					return true;
			}
		}
		
		Zotero.debug('No segments left to drop; match not found in LABD');
		return false;
	};
	
	
	this.relinkAttachment = async function (itemID) {
		if (!this.canEdit()) {
			this.displayCannotEditLibraryMessage();
			return;
		}
		
		var item = Zotero.Items.get(itemID);
		if (!item) {
			throw new Error('Item ' + itemID + ' not found in ZoteroPane_Local.relinkAttachment()');
		}

		while (true) {
			let fp = new FilePicker();
			fp.init(window, Zotero.getString('pane.item.attachments.select'), fp.modeOpen);
			
			var file = item.getFilePath();
			if (!file) {
				Zotero.debug("Invalid path", 2);
				break;
			}
			
			var dir = await Zotero.File.getClosestDirectory(file);
			if (dir) {
				try {
					fp.displayDirectory = dir;
				}
				catch {
					// Directory is invalid; ignore and go with the home directory
					fp.displayDirectory = OS.Constants.Path.homeDir;
				}
			}
			
			fp.appendFilters(fp.filterAll);
			
			if ((await fp.show()) == fp.returnOK) {
				let file = Zotero.File.pathToFile(fp.file);
				
				// Disallow hidden files
				// TODO: Display a message
				if (file.leafName.startsWith('.')) {
					continue;
				}
				
				// Disallow Windows shortcuts
				if (file.leafName.endsWith(".lnk")) {
					this.displayCannotAddShortcutMessage(file.path);
					continue;
				}
				
				await item.relinkAttachmentFile(file.path);
				break;
			}
			
			break;
		}
	};
	
	this.normalizeAttachmentTitles = async function () {
		let result = Zotero.Prompt.confirm({
			title: Zotero.getString('normalize-attachment-titles-title'),
			text: Zotero.getString('normalize-attachment-titles-text'),
			button0: Zotero.getString('general-continue'),
			button1: Zotero.Prompt.BUTTON_TITLE_CANCEL,
			button2: Zotero.getString('general.moreInformation'),
		});
		if (result == 1) {
			return;
		}
		if (result == 2) {
			Zotero.launchURL('https://github.com/EricBright/CiteWell');
			return;
		}
		let attachments = new Set(this.getSelectedItems().flatMap((item) => {
			if (item.isRegularItem()) {
				return Zotero.Items.get(item.getAttachments());
			}
			if (item.isAttachment()) {
				return [item];
			}
			return [];
		}));
		await Zotero.DB.executeTransaction(async () => {
			Zotero.UndoHistory.stageAction('undo-action-normalize-attachment-titles');
			for (let attachment of attachments) {
				if (attachment.getField('title').replace(/\.[^.]+$/, '') !== attachment.attachmentFilename.replace(/\.[^.]+$/, '')) {
					Zotero.debug(`Skipping attachment with modified title: ${attachment.getField('title')}`);
					continue;
				}

				let forceFirstOfType = !!attachment.parentItemID
					&& await attachment.parentItem.getBestAttachment() === attachment;
				attachment.setAutoAttachmentTitle({ forceFirstOfType });
				await attachment.save();
			}
		});
	};
	
	var itemReadTimeout = null;
	this.startItemReadTimeout = function (feedItemID) {
		if (itemReadTimeout) {
			clearTimeout(itemReadTimeout);
			itemReadTimeout = null;
		}
		
		const FEED_READ_TIMEOUT = 1000;
		
		itemReadTimeout = setTimeout(async () => {
			itemReadTimeout = null;
			
			// Check to make sure we're still on the same item
			var items = this.getSelectedItems();
			if (items.length != 1 || items[0].id != feedItemID) {
				return;
			}
			var feedItem = items[0];
			if (!(feedItem instanceof Zotero.FeedItem)) {
				throw new Zotero.Promise.CancellationError('Not a FeedItem');
			}
			if (feedItem.isRead) {
				return;
			}
			
			await feedItem.toggleRead(true);
			this.itemPane.setReadLabel(true);
		}, FEED_READ_TIMEOUT);
	};
	
	
	function reportErrors() {
		// The inherited wizard posted the log to repo.zotero.org. CiteWell has no
		// relationship with that service, so the log stays here: copy it and let the
		// person decide what to include in an issue (D62).
		let errors = Zotero.getErrors(true);
		let copied = false;
		if (errors.length) {
			try {
				Zotero.Utilities.Internal.copyTextToClipboard(errors.join("\n"));
				copied = true;
			}
			catch (e) {
				Zotero.logError(e);
			}
			let progress = new Zotero.ProgressWindow();
			if (copied) {
				progress.changeHeadline(Zotero.getString("reportProblem.copied"));
				progress.addDescription(Zotero.getString("reportProblem.copiedHint"));
			}
			else {
				// Never say the log was copied when it was not.
				progress.changeHeadline(Zotero.getString("reportProblem.copyFailed"));
				progress.addDescription(Zotero.getString("reportProblem.copyFailedHint"));
			}
			progress.show();
			progress.startCloseTimer(8000);
		}
		Zotero.launchURL(Zotero.REPORT_PROBLEM_URL);
	}
	
	this.displayErrorMessage = function (popup) {
		Zotero.debug("ZoteroPane.displayErrorMessage() is deprecated -- use Zotero.crash() instead");
		Zotero.crash(popup);
	}
	
	this.displayStartupError = function () {
		if (Zotero) {
			var errMsg = Zotero.startupError;
			var errFunc = Zotero.startupErrorHandler;
		}
		
		var stringBundleService = Services.strings;
		var title = Zotero.getString('general.error');
		if (!errMsg) {
			var appName = Zotero && Zotero.appName
				? Zotero.appName
				: stringBundleService
					.createBundle('chrome://branding/locale/brand.properties')
					.GetStringFromName('brandShortName');
			var errMsg = Zotero.getString('startupError', [appName]);
		}
		
		if (errFunc) {
			errFunc();
		}
		else {
			// TODO: Add a better error page/window here with reporting
			// instructions
			// window.loadURI('chrome://zotero/content/error.xul');
			//if(asPaneMessage) {
			//	ZoteroPane_Local.setItemsPaneMessage(errMsg, true);
			//} else {
			if (Zotero.test) {
				// During testing, throw an error so the actual error message is logged
				throw new Error(`Startup error: ${errMsg}`);
			}
			Zotero.alert(null, title, errMsg);
			//}
		}
	}
	
	
	/**
	 * Set descending z-index on banner containers so drop-shadow works when multiple are visible
	 */
	this.setBannerZIndexes = function () {
		var containers = document.querySelectorAll('.banner-container');
		var max = containers.length;
		for (let container of containers) {
			container.style.zIndex = max--;
		}
	};
	
	
	/**
	 * Show a retraction banner if there are retracted items that we haven't warned about
	 */
	this.showRetractionBanner = async function (items) {
		var items;
		try {
			items = JSON.parse(Zotero.Prefs.get('retractions.recentItems'));
		}
		catch (e) {
			Zotero.Prefs.clear('retractions.recentItems');
			Zotero.logError(e);
			return;
		}
		if (!items.length) {
			return;
		}
		items = await Zotero.Items.getAsync(items);
		if (!items.length) {
			return;
		}
		
		document.getElementById('retracted-items-container').removeAttribute('collapsed');
		
		var message = document.getElementById('retracted-items-message');
		var link = document.getElementById('retracted-items-link');
		var close = document.getElementById('retracted-items-close');
		
		var suffix = items.length > 1 ? 'multiple' : 'single';
		message.textContent = Zotero.getString('retraction.alert.' + suffix);
		link.textContent = Zotero.getString('retraction.alert.view.' + suffix);
		link.onclick = async function () {
			this.hideRetractionBanner();
			// Select newly detected item if only one
			if (items.length == 1) {
				await this.selectItem(items[0].id);
			}
			// Otherwise select Retracted Items collection
			else {
				let libraryID = this.getSelectedLibraryIDs()[0];
				await this.collectionsView.selectByID("R" + libraryID);
			}
		}.bind(this);
		
		close.onclick = function () {
			this.hideRetractionBanner();
		}.bind(this);
	};
	
	
	this.hideRetractionBanner = function () {
		document.getElementById('retracted-items-container').setAttribute('collapsed', true);
		Zotero.Prefs.clear('retractions.recentItems');
	};
	
	
	this.promptToHideRetractionForReplacedItem = function (item) {
		var ps = Services.prompt;
		var buttonFlags = ps.BUTTON_POS_0 * ps.BUTTON_TITLE_IS_STRING
			+ ps.BUTTON_POS_1 * ps.BUTTON_TITLE_CANCEL;
		let index = ps.confirmEx(
			null,
			Zotero.getString('retraction.replacedItem.title'),
			Zotero.getString('retraction.replacedItem.text1')
				+ "\n\n"
				+ Zotero.getString('retraction.replacedItem.text2'),
			buttonFlags,
			Zotero.getString('retraction.replacedItem.button'),
			null,
			null,
			null,
			{}
		);
		if (index == 0) {
			Zotero.Retractions.hideRetraction(item);
			this.hideRetractionBanner();
		}
	};

	/**
	 * Shows a Mac Word plugin installation warning (intended to be used with Sequoia and up)
	 * before the installer displays the "scary" OS prompt to access other application data.
	 * @returns {Promise<Object>} Object with either install, dismiss or remindLater set to true.
	 */
	this.showMacWordPluginInstallWarning = function (options = {}) {
		return new Promise((resolve) => {
			const panel = document.getElementById('mac-word-plugin-install-container');
			const message = document.querySelector('#mac-word-plugin-install-banner .message');
			const action = document.getElementById('mac-word-plugin-install-action');
			const remind = document.getElementById('mac-word-plugin-install-remind-later');
			const dontAskAgain = document.getElementById('mac-word-plugin-install-dont-ask-again');

			// On macOS 27 (Golden Gate) and later, the user allows the installation in a
			// folder-selection dialog rather than approving an OS permission prompt
			message.dataset.l10nId = options.folderAccess
				? 'mac-word-plugin-install-folder-message'
				: 'mac-word-plugin-install-message';
			
			// TODO: Replace with ftl string
			dontAskAgain.label = Zotero.getString('general.dontAskAgain');
			
			panel.removeAttribute('collapsed');
			action.onclick = () => {
				this.hideMacWordPluginInstallWarning();
				resolve({ install: true });
			};
			remind.onclick = () => {
				this.hideMacWordPluginInstallWarning();
				resolve({ remindLater: true });
			};
			dontAskAgain.onclick = () => {
				this.hideMacWordPluginInstallWarning();
				resolve({ dontAskAgain: true });
			};
		});
	};
	
	this.hideMacWordPluginInstallWarning = function () {
		document.querySelector('#mac-word-plugin-install-container').setAttribute('collapsed', true);
	};

	this.showArchitectureWarning = async function () {
		const remindInterval = 60 * 60 * 24 * 30;
		const lastDisplayed = Zotero.Prefs.get('architecture.warning.lastDisplayed') ?? 0;
		
		if (lastDisplayed > Math.round(Date.now() / 1000) - remindInterval) {
			return;
		}
		
		const isWow64 = (await Services.sysinfo.processInfo).isWow64;
		const isX64OnArm = Zotero.isWin64EmulatedOnArm() || Zotero.isLinux64EmulatedOnArm();
		
		if ((Zotero.isWin && isWow64) || isX64OnArm) {
			let panel = document.getElementById('architecture-warning-container');
			let action = document.getElementById('architecture-warning-action');
			let close = document.getElementById('architecture-warning-close');
			let remind = document.getElementById('architecture-warning-remind');
			let message = document.getElementById('architecture-warning-message');

			if (isWow64) {
				message.dataset.l10nId = 'architecture-win32-warning-message';
				action.dataset.l10nId = 'architecture-warning-action';
			}
			else if (isX64OnArm) {
				message.dataset.l10nId = 'architecture-x64-on-arm64-message';
				action.dataset.l10nId = 'architecture-x64-on-arm64-action';
			}
			
			panel.removeAttribute('collapsed');
			action.onclick = function () {
				let url = Zotero.isBetaBuild
					? 'https://github.com/EricBright/CiteWell'
					: 'https://www.zotero.org/download/';
				Zotero.launchURL(url);
			};
			close.onclick = function () {
				this.hideArchitectureWarning();
			}.bind(this);
			remind.onclick = function () {
				Zotero.Prefs.set(`architecture.warning.lastDisplayed`, Math.round(Date.now() / 1000));
				this.hideArchitectureWarning();
			}.bind(this);
		}
	};

	this.hideArchitectureWarning = function () {
		document.getElementById('architecture-warning-container').setAttribute('collapsed', true);
	};

	
	this.showFileRenamingBanner = function () {
		if (Zotero.Prefs.get('autoRenameFiles.bannerShown')) {
			return;
		}
		if (Zotero.Prefs.prefHasUserValue('autoRenameFiles.bannerDisplayTime')) {
			const week = 7 * 24 * 60 * 60 * 1000;
			if (Date.now() > parseInt(Zotero.Prefs.get('autoRenameFiles.bannerDisplayTime')) + week) {
				Zotero.Prefs.clear('autoRenameFiles.bannerDisplayTime');
				Zotero.Prefs.set('autoRenameFiles.bannerShown', true);
				return;
			}
		}
		else {
			Zotero.Prefs.set('autoRenameFiles.bannerDisplayTime', Date.now().toString());
		}
		
		document.getElementById('file-renaming-documentation-link').onclick = () => {
			Zotero.launchURL("https://github.com/EricBright/CiteWell");
			// Do this in the next loop to avoid a visual glitch in Fx140.3 where the background
			// color of the banner remains in part of the item pane header until switching to a
			// different tab and back
			setTimeout(() => {
				this.hideFileRenamingBanner();
			});
		};
		
		this.document.getElementById('file-renaming-banner-close').onclick = () => {
			this.hideFileRenamingBanner();
		};

		this.document.getElementById('file-renaming-banner-container').removeAttribute('collapsed');
	};

	this.hideFileRenamingBanner = function () {
		document.getElementById('file-renaming-banner-container').setAttribute('collapsed', true);
		Zotero.Prefs.clear('autoRenameFiles.bannerDisplayTime');
		Zotero.Prefs.set('autoRenameFiles.bannerShown', true);
	};

	
	/**
	 * Sets the layout to either a three-vertical-pane layout and a layout where itemsPane is above itemPane
	 */
	this.updateLayout = function () {
		var layoutSwitcher = document.getElementById("zotero-layout-switcher");
		var itemsSplitter = document.getElementById("zotero-items-splitter");
		var sidenav = document.getElementById("zotero-view-item-sidenav");

		if (Zotero.Prefs.get("layout") === "stacked") { // itemsPane above itemPane
			layoutSwitcher.setAttribute("orient", "vertical");
			itemsSplitter.setAttribute("orient", "vertical");
			sidenav.classList.add("stacked");
			this.itemPane.classList.add("stacked");
			document.documentElement.classList.add("stacked");
		}
		else {  // three-vertical-pane
			layoutSwitcher.setAttribute("orient", "horizontal");
			itemsSplitter.setAttribute("orient", "horizontal");
			sidenav.classList.remove("stacked");
			this.itemPane.classList.remove("stacked");
			document.documentElement.classList.remove("stacked");
		}

		this.updateLayoutConstraints();
		ZoteroContextPane.update();
		Zotero_Tabs.updateSidebarLayout();
	};
	
	
	this.getState = function () {
		return {
			type: 'pane',
			tabs: Zotero_Tabs.getState()
		};
	};
	
	/**
	 * Unserializes zotero-persist elements from preferences
	 */
	this.unserializePersist = function () {
		_unserialized = true;
		var serializedValues = Zotero.Prefs.get("pane.persist") || "{}";
		serializedValues = JSON.parse(serializedValues);
		
		for (var id in serializedValues) {
			var el = document.getElementById(id);
			if (!el) {
				Zotero.debug(`Trying to restore persist data for #${id} but elem not found`, 5);
				continue;
			}
			
			let allowedAttributes = (el.getAttribute('zotero-persist') || '').split(/[\s,]+/);
			
			var elValues = serializedValues[id];
			for (var attr in elValues) {
				// For some reason, the persisted state of the splitter is empty. This will cause
				// the splitter to behave unexpectedly. We set it to 'collapsed' here.
				if (["zotero-context-splitter-stacked", "zotero-context-splitter"].includes(el.id)
						&& attr === 'state' && elValues[attr] === '') {
					elValues[attr] = 'collapsed';
				}
				// Ignore attributes that are no longer persisted for the element
				if (!allowedAttributes.includes(attr)) {
					Zotero.debug(`Not restoring '${attr}' for #${id}`);
					continue;
				}
				if (["width", "height"].includes(attr)) {
					el.style[attr] = `${elValues[attr]}px`;
				}
				el.setAttribute(attr, elValues[attr]);
			}
		}
		
		if (this.itemsView) {
			// may not yet be initialized
			try {
				this.itemsView.sort();
			}
			catch {}
		}
	};

	/**
	 * Serializes zotero-persist attributes to preferences
	 */
	this.serializePersist = function () {
		if (!_unserialized) return;
		try {
			var serializedValues = JSON.parse(Zotero.Prefs.get('pane.persist'));
		}
		catch {
			serializedValues = {};
		}
		var persistedElements = new Set();
		for (let el of document.querySelectorAll("[zotero-persist]")) {
			if (!el.getAttribute) continue;
			var id = el.getAttribute("id");
			if (!id) continue;
			var elValues = {};
			for (let attr of el.getAttribute("zotero-persist").split(/[\s,]+/)) {
				if (el.hasAttribute(attr)) {
					elValues[attr] = el.getAttribute(attr);
					persistedElements.add(id);
				}
			}
			serializedValues[id] = elValues;
		}
		// Remove elements that no longer persist anything
		for (let i in serializedValues) {
			if (!persistedElements.has(i)) {
				delete serializedValues[i];
			}
		}
		Zotero.Prefs.set("pane.persist", JSON.stringify(serializedValues));
	}
	
	
	this.updateWindow = function () {
		var zoteroPane = document.getElementById('zotero-pane');
		// Must match value in overlay.css
		var breakpoint = 1000;
		var className = `width-${breakpoint}`;
		if (window.innerWidth >= breakpoint) {
			zoteroPane.classList.add(className);
		}
		else {
			zoteroPane.classList.remove(className);
		}
	};
	
	
	/**
	 * Update the window min-width/height, collections search width, tag selector, and sidenav
	 * when the window or elements within it are resized.
	 */
	this.updateLayoutConstraints = function () {
		var paneStack = document.getElementById("zotero-pane-stack");
		if (paneStack.hidden) return;

		var titlebar = document.getElementById('zotero-title-bar');
		var trees = document.getElementById('zotero-trees');
		var itemsPaneContainer = document.getElementById('zotero-items-pane-container');
		var collectionsPane = document.getElementById("zotero-collections-pane");
		var tagSelector = document.getElementById("zotero-tag-selector");
		let layoutModeMenus = [
			document.getElementById("view-menuitem-standard"),
			document.getElementById("view-menuitem-stacked"),
		];

		let isStackedMode = Zotero.Prefs.get('layout') === 'stacked';
		let isTempStackedMode = Zotero.Prefs.get('tempStackedMode');
		let isItemPaneCollapsed = ZoteroPane.itemPane.collapsed && ZoteroContextPane.collapsed;

		// Keep in sycn with abstracts/variables.scss > $min-width-collections-pane
		const collectionsPaneMinWidth = collectionsPane.hasAttribute("collapsed") ? 0 : 200;
		// Keep in sycn with abstracts/variables.scss > $min-width-item-pane
		const itemPaneMinWidth = (isStackedMode || isItemPaneCollapsed) ? 0 : 320;
		const libraryItemPaneMinWidth = (isStackedMode || ZoteroPane.itemPane.collapsed) ? 0 : 320;
		// Keep in sycn with abstracts/variables.scss > $width-sidenav
		const sideNavMinWidth = isStackedMode ? 0 : 37;
		// Keep in sycn with abstracts/variables.scss > $min-width-items-pane
		const itemsPaneMinWidth = 370;

		let fixedComponentWidth = collectionsPaneMinWidth + itemPaneMinWidth + sideNavMinWidth;

		// Calculate the heights of the components that aren't able to shrink automatically
		// when the window is resized
		let fixedComponentHeight = titlebar.scrollHeight + trees.scrollHeight - itemsPaneContainer.scrollHeight;
		document.documentElement.style.setProperty('--width-of-fixed-components', `${fixedComponentWidth}px`);
		document.documentElement.style.setProperty('--height-of-fixed-components', `${fixedComponentHeight}px`);

		let layoutChanged = false;
		// Collections pane + items pane + items pane + sidenav + 3px for draggability
		const windowAutoStackMinWidth = 930;
		if (window.innerWidth < windowAutoStackMinWidth) {
			// Disable layout mode menus because the standard mode is not available
			layoutModeMenus.forEach(menu => menu.toggleAttribute("disabled", "true"));
			// If the window is too small in standard mode, enter stack mode temporarily
			if (!isStackedMode && !isTempStackedMode) {
				Zotero.Prefs.set('tempStackedMode', true);
				Zotero.Prefs.set('layout', 'stacked');
				layoutChanged = true;
			}
		}
		else {
			layoutModeMenus.forEach(menu => menu.removeAttribute("disabled"));
			if (isTempStackedMode) {
				Zotero.Prefs.clear('tempStackedMode');
				Zotero.Prefs.set('layout', 'standard');
				layoutChanged = true;
			}
		}

		if (layoutChanged) {
			// Compute the layout constraints again after the layout change to avoid weirdness
			setTimeout(() => {
				this.updateLayoutConstraints();
			}, 0);
		}

		// This is important to avoid other panes be pushed out of the window
		collectionsPane.style.setProperty(
			"--max-width-collections-pane",
			`${window.innerWidth - libraryItemPaneMinWidth - sideNavMinWidth - itemsPaneMinWidth}px`);

		var collectionsPaneWidth = collectionsPane.getBoundingClientRect().width;
		tagSelector.style.maxWidth = collectionsPaneWidth + 'px';

		this.handleTagSelectorResize();

		this.itemPane.handleResize();
	};
	
	
	this.toggleItemPane = function () {
		this.itemPane.collapsed = !this.itemPane.collapsed;
		this.updateLayoutConstraints();
	};
	
	
	// Set the label of the dynamic tooltip. Can be used when we cannot set .tooltiptext
	// property, e.g. if we don't want the tooltip to be announced by screenreaders.
	this.setDynamicTooltip = function (event) {
		let tooltip = event.target;
		let triggerNode = tooltip.triggerNode;
		if (!triggerNode || !triggerNode.getAttribute("dynamic-tooltiptext")) {
			event.preventDefault();
			return;
		}
		tooltip.setAttribute("label", triggerNode.getAttribute("dynamic-tooltiptext"));
	};

	/**
	 * Opens the about dialog
	 */
	this.openAboutDialog = function () {
		let flags = 'chrome,centerscreen';
		if (Zotero.isMac) {
			flags += ',dialog=yes';
		}
		window.openDialog('chrome://zotero/content/about.xhtml', 'about', flags);
	}
	
	/**
	 * Adds or removes a function to be called when Zotero is reloaded by switching into or out of
	 * the connector
	 */
	this.addReloadListener = function (/** @param {Function} **/func) {
		if(_reloadFunctions.indexOf(func) === -1) _reloadFunctions.push(func);
	}
	
	/**
	 * Adds or removes a function to be called just before Zotero is reloaded by switching into or
	 * out of the connector
	 */
	this.addBeforeReloadListener = function (/** @param {Function} **/func) {
		if(_beforeReloadFunctions.indexOf(func) === -1) _beforeReloadFunctions.push(func);
	}
	
	/**
	 * Implements nsIObserver for Zotero reload
	 */
	var _reloadObserver = {

		/**
		 * Called when Zotero is reloaded (i.e., if it is switched into or out of connector mode)
		 */
		observe: function (aSubject, aTopic, aData) {
			if (aTopic == "zotero-reloaded") {
				Zotero.debug("Reloading Zotero pane");
				for (let func of _reloadFunctions) func(aData);
			}
			else if (aTopic == "zotero-before-reload") {
				Zotero.debug("Zotero pane caught before-reload event");
				for (let func of _beforeReloadFunctions) func(aData);
			}
		}
	};

	this.buildFieldTransformMenu = function ({ target, onTransform }) {
		let doc = target.ownerDocument;
		let values = target.values;
		let valuesTitleCased = values.map(v => Zotero.Utilities.capitalizeTitle(v, true));
		let valuesSentenceCased = values.map(v => Zotero.Utilities.sentenceCase(v));

		let menupopup = doc.createXULElement('menupopup');

		let titleCase = doc.createXULElement('menuitem');
		titleCase.setAttribute('label', Zotero.getString('zotero.item.textTransform.titlecase'));
		titleCase.addEventListener('command', () => {
			onTransform(valuesTitleCased);
		});
		titleCase.disabled = values.every((v, i) => valuesTitleCased[i] === v);
		menupopup.append(titleCase);

		let sentenceCase = doc.createXULElement('menuitem');
		sentenceCase.setAttribute('label', Zotero.getString('zotero.item.textTransform.sentencecase'));
		sentenceCase.addEventListener('command', () => {
			onTransform(valuesSentenceCased);
		});
		sentenceCase.disabled = values.every((v, i) => valuesSentenceCased[i] === v);
		menupopup.append(sentenceCase);

		Zotero.Utilities.Internal.updateEditContextMenu(menupopup, target);
	
		return menupopup;
	};
};

/**
 * Keep track of which ZoteroPane was local (since ZoteroPane object might get swapped out for a
 * tab's ZoteroPane)
 */
var ZoteroPane_Local = ZoteroPane;
