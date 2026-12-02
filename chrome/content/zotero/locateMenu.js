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

var { XPCOMUtils } = ChromeUtils.importESModule("resource://gre/modules/XPCOMUtils.sys.mjs");

/*
 * This object contains the various functions for the interface
 */
var Zotero_LocateMenu = new function () {
	XPCOMUtils.defineLazyServiceGetter(this, "ios", "@mozilla.org/network/io-service;1", Ci.nsIIOService);
	
  	/**
  	 * Clear and build the locate menu
  	 */
	this.buildLocateMenu = async function (locateMenu) {
		// clear menu
		while (locateMenu.childElementCount > 0) {
			locateMenu.removeChild(locateMenu.firstChild);
		}

		let selectedItems = await _getSelectedItems();
		let commands = await _resolveLocateCommands(selectedItems, "toolbar");
		let normalCommands = commands.filter(command => !command.extra);
		let extraCommands = commands.filter(command => command.extra);

		if (selectedItems.length) {
			for (let command of normalCommands) {
				locateMenu.appendChild(_addLocateCommand(selectedItems, command, true));
			}
			if (normalCommands.length) {
				locateMenu.appendChild(_createLocateSeparator());
			}
			for (let command of extraCommands) {
				locateMenu.appendChild(_addLocateCommand(selectedItems, command, true));
			}

			let availableEngines = _getAvailableLocateEngines(selectedItems);
			if (availableEngines.length) {
				Zotero_LocateMenu.addLocateEngines(locateMenu, availableEngines, null, true);
			}
		}
		else {
			// add "no items selected"
			let menuitem = document.createXULElement("menuitem");
			document.l10n.setAttributes(menuitem, "item-pane-message-items-selected", { count: 0 });
			locateMenu.appendChild(menuitem);
			menuitem.disabled = true;
		}

		// add separator at end if necessary
		if (locateMenu.lastChild && locateMenu.lastChild.tagName !== "menuseparator") {
			locateMenu.appendChild(_createLocateSeparator());
		}

		// add installable locate menus, if there are any
		let installableLocateEngines = window.Zotero_Browser
			? _getInstallableLocateEngines()
			: [];
		for (let locateEngine of installableLocateEngines) {
			let menuitem = document.createXULElement("menuitem");
			menuitem.setAttribute("label", locateEngine.label);
			menuitem.setAttribute("class", "menuitem-iconic");
			menuitem.setAttribute("image", locateEngine.image);
			menuitem.zoteroLocateInfo = locateEngine;
			menuitem.addEventListener("command", _addLocateEngine, false);
			locateMenu.appendChild(menuitem);
		}

		let manage = _createMenuItem(Zotero.getString("locate.manageLocateEngines"),
			"zotero-manage-locate-menu");
		manage.addEventListener("command", _openLocateEngineManager, false);
		locateMenu.appendChild(manage);

		await document.l10n.translateFragment(locateMenu);
	};

	/**
	 * Add locate options to the item context menu. The item context menu now
	 * renders its own locate rows; this remains for compatibility and tests.
	 */
	this.buildContextMenu = async function (menu, showIcons) {
		let selectedItems = await _getSelectedItems();
		if (!selectedItems.length || selectedItems.length > 20) {
			return;
		}

		let commands = await _resolveLocateCommands(selectedItems, "context");
		let lastNode = menu.hasChildNodes() ? menu.firstChild : null;
		for (let command of commands) {
			menu.insertBefore(_addLocateCommand(selectedItems, command, showIcons), lastNode);
		}
		if (commands.length) {
			menu.insertBefore(_createLocateSeparator(), lastNode);
		}
		await document.l10n.translateFragment(menu);
	};

	function _createLocateSeparator() {
		let separator = document.createXULElement("menuseparator");
		separator.setAttribute("zotero-locate", "true");
		return separator;
	}

	async function _resolveLocateCommands(items, surface) {
		let commands = [];
		for (let command of LocateCommands) {
			if (!command.surfaces.includes(surface)) {
				continue;
			}
			let applies = false;
			try {
				applies = await command.applies(items);
			}
			catch (e) {
				Zotero.logError(e);
				continue;
			}
			if (applies) {
				commands.push(command);
			}
		}
		return commands;
	}

	function _addLocateCommand(selectedItems, command, showIcons) {
		let menuitem = _createMenuItem("", null, null);
		if (command.l10nId) {
			menuitem.dataset.l10nId = command.l10nId;
			if (command.l10nArgs) {
				menuitem.dataset.l10nArgs = JSON.stringify(command.l10nArgs);
			}
		}
		else {
			menuitem.setAttribute("label", command.label());
		}
		if (command.className && showIcons) {
			menuitem.setAttribute("class", `menuitem-iconic ${command.className}`);
		}
		menuitem.setAttribute("zotero-locate", "true");
		menuitem.setAttribute("data-locate-command", command.id);
		menuitem.addEventListener("command", (event) => {
			command.run(selectedItems, event);
		}, false);
		return menuitem;
	}

	/**
	 * Get available locate engines that can handle a set of items 
	 * @param {Zotero.Item[]} selectedItems The items to look or locate engines for
	 * @return {Zotero.LocateManater.LocateEngine[]} An array of locate engines capable of handling
	 *	the given items
	 */
	function _getAvailableLocateEngines(selectedItems) {
		// check for custom locate engines
		var customEngines = Zotero.LocateManager.getVisibleEngines();
		var availableEngines = [];
		
		// check which engines can translate an item
		for (let engine of customEngines) {
			// require a submission for at least one selected item
			for (let item of selectedItems) {
				if(engine.getItemSubmission(item)) {
					availableEngines.push(engine);
					break;
				}
			}
		}
		
		return availableEngines;
	}
	
	/**
	 * Add locate engine options to a menu
	 * @param {menupopup} menu The menu to add menu items to
	 * @param {Zotero.LocateManager.LocateEngine[]} engines The list of engines to add to the menu
	 * @param {Function|null} items Function to call to locate items
	 * @param {Boolean} showIcons Whether menu items should have associated icons
	 */
	this.addLocateEngines = function (menu, engines, locateFn, showIcons) {
		if(!locateFn) {
			locateFn = this.locateItem;
		}
		
		for (let engine of engines) {
			var menuitem = _createMenuItem(engine.name, null, engine.description);
			menuitem.setAttribute("class", "menuitem-iconic");
			menuitem.setAttribute("image", engine.icon);
			menu.appendChild(menuitem);
			menuitem.addEventListener("command", locateFn, false);
		}
	}
	
	/**
	 * Create a new menuitem XUL element
	 */
	function _createMenuItem( label, id, tooltiptext ) {
		var menuitem = document.createXULElement("menuitem");
		menuitem.setAttribute("label", label);
		if(id) menuitem.setAttribute("id", id);
		if(tooltiptext) menuitem.setAttribute("tooltiptext", tooltiptext);
		
		return menuitem;
	}
	
	/**
	 * Get any locate engines that can be installed from the current page
	 */
	function _getInstallableLocateEngines() {
		var locateEngines = [];
		if(!window.Zotero_Browser || !window.Zotero_Browser.tabbrowser) return locateEngines;
		
		var links = Zotero_Browser.tabbrowser.selectedBrowser.contentDocument.getElementsByTagName("link");
		for (let link of links) {
			if(!link.getAttribute) continue;
			var rel = link.getAttribute("rel");
			if(rel && rel === "search") {
				var type = link.getAttribute("type");
				if(type && type === "application/x-openurl-opensearchdescription+xml") {
					var label = link.getAttribute("title");
					if(label) {
						if(Zotero.LocateManager.getEngineByName(label)) {
							label = 'Update "'+label+'"';
						} else {
							label = 'Add "'+label+'"';
						}
					} else {
						label = 'Add Locate Engine';
					}
					
					locateEngines.push({'label':label,
						'href':link.getAttribute("href"),
						'image':Zotero_Browser.tabbrowser.selectedTab.image});
				}
			}
		}
		
		return locateEngines;
	}
	
	/**
	 * Locate selected items
	 */
	this.locateItem = async function (event, selectedItems) {
		if(!selectedItems) {
			selectedItems = await _getSelectedItems();
		}
		
		// find selected engine
		var selectedEngine = Zotero.LocateManager.getEngineByName(event.target.label);
		if(!selectedEngine) throw "Selected locate engine not found";
		
		var urls = [];
		var postDatas = [];
		for (let item of selectedItems) {
			var submission = selectedEngine.getItemSubmission(item);
			if(submission) {
				urls.push(submission.uri.spec);
				postDatas.push(submission.postData);
			}
		}
		
		Zotero.debug("Loading using "+selectedEngine.name);
		Zotero.debug(urls);
		ZoteroPane_Local.loadURI(urls, event, postDatas);
	}
	
  	/**
  	 * Add a new locate engine
  	 */
	function _addLocateEngine(event) {
		Zotero.LocateManager.addEngine(event.target.zoteroLocateInfo.href,
			Components.interfaces.nsISearchEngine.TYPE_OPENSEARCH,
			event.target.zoteroLocateInfo.image, false);
	}
	
  	/**
  	 * Open the locate manager
  	 */
	function _openLocateEngineManager(event) {
		window.openDialog('chrome://zotero/content/locateManager.xhtml',
			'Zotero Locate Engine Manager',
			'chrome,centerscreen'
		);
	}
	
	/**
	 * Get the first 50 selected items
	 */
	async function _getSelectedItems() {
		var allSelectedItems = ZoteroPane.getSelectedItems();
		var selectedItems = [];
		while (selectedItems.length < 50 && allSelectedItems.length) {
			var item = allSelectedItems.shift();
			if (item.isAnnotation()) {
				let attachment = item.parentItem;
				if (attachment.parentItem && attachment === (await attachment.parentItem.getBestAttachment())) {
					selectedItems.push(attachment.parentItem);
				}
				else {
					selectedItems.push(attachment);
				}
			}
			selectedItems.push(item);
		}
		return selectedItems;
	}
	
	function _getField(item, field) {
		try {
			return item.getField(field) || "";
		}
		catch (e) {
			return "";
		}
	}

	function _getOnlineURL(item) {
		if (ZoteroPane._itemMenu && ZoteroPane._itemMenu.getOnlineURL) {
			return ZoteroPane._itemMenu.getOnlineURL(item);
		}
		return false;
	}

	function _getPubMedURL(item) {
		let pmid = _getField(item, "PMID").trim();
		return /^\d+$/.test(pmid)
			? `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`
			: false;
	}

	function _getPMCURL(item) {
		let pmcid = _getField(item, "PMCID").trim().toUpperCase();
		if (/^\d+$/.test(pmcid)) {
			pmcid = `PMC${pmcid}`;
		}
		return /^PMC\d+$/.test(pmcid)
			? `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`
			: false;
	}

	function _runViewOnline(items, event) {
		let urls = items.map(_getOnlineURL).filter(url => !!url);
		if (urls.length) {
			ZoteroPane_Local.loadURI(urls, event);
		}
	}

	function _runPubMed(items, event) {
		let urls = items.map(_getPubMedURL).filter(url => !!url);
		if (urls.length) {
			ZoteroPane_Local.loadURI(urls, event);
		}
	}

	function _runPMC(items, event) {
		let urls = items.map(_getPMCURL).filter(url => !!url);
		if (urls.length) {
			ZoteroPane_Local.loadURI(urls, event);
		}
	}

	async function _runLibraryLookup(items, event) {
		if (!Zotero.Prefs.get("openURL.resolver")) {
			let libraryPane = Zotero.PreferencePanes.builtInPanes
				.find(pane => pane.id === "zotero-prefpane-library");
			let paneName = libraryPane?.rawLabel || "Library & Files";
			let [noResolverStr, openSettingsStr] = await document.l10n.formatValues([
				{ id: "locate-library-lookup-no-resolver", args: { pane: paneName } },
				{ id: "general-open-settings" },
			]);
			let ps = Services.prompt;
			let buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
				+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_CANCEL);
			let index = ps.confirmEx(
				null,
				Zotero.getString("locate.libraryLookup.noResolver.title"),
				noResolverStr,
				buttonFlags,
				openSettingsStr,
				null, null, null, {}
			);
			if (index == 0) {
				Zotero.Utilities.Internal.openPreferences("zotero-prefpane-library", {
					scrollTo: "#zotero-prefpane-locate-groupbox",
				});
			}
			return;
		}
		let urls = [];
		for (let item of items) {
			if (!item.isRegularItem()) continue;
			let url = Zotero.Utilities.Internal.OpenURL.resolve(item);
			if (url) urls.push(url);
		}
		ZoteroPane_Local.loadURI(urls, event);
	}

	var LocateCommands = [
		{
			id: "locate.openFile",
			surfaces: ["toolbar"],
			className: "zotero-menuitem-open-file",
			l10nId: "locate-open-file",
			applies: (items) => items.some(item => item.isFileAttachment
				|| (item.isRegularItem() && item.numFileAttachments())),
			run: (items, event) => ZoteroPane.openSelectedFiles(event),
		},
		{
			id: "locate.viewOnline",
			surfaces: ["toolbar"],
			className: "zotero-menuitem-view-online",
			label: () => Zotero.getString("locate.online.label"),
			applies: (items) => items.some(item => !!_getOnlineURL(item)),
			run: _runViewOnline,
		},
		{
			id: "locate.pubmed",
			surfaces: ["toolbar"],
			className: "zotero-menuitem-view-online",
			l10nId: "locate-view-on-service",
			l10nArgs: { service: "PubMed" },
			applies: (items) => items.some(item => !!_getPubMedURL(item)),
			run: _runPubMed,
		},
		{
			id: "locate.pmc",
			surfaces: ["toolbar"],
			className: "zotero-menuitem-view-online",
			l10nId: "locate-view-on-service",
			l10nArgs: { service: "PubMed Central" },
			applies: (items) => items.some(item => !!_getPMCURL(item)),
			run: _runPMC,
		},
		{
			id: "locate.libraryLookup",
			surfaces: ["toolbar"],
			extra: true,
			className: "zotero-menuitem-library-lookup",
			label: () => Zotero.getString("locate.libraryLookup.label"),
			applies: (items) => items.some(item => item.isRegularItem()),
			run: _runLibraryLookup,
		},
	];

}
