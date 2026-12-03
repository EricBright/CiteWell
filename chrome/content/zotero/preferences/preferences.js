/*
    ***** BEGIN LICENSE BLOCK *****
    
    Copyright © 2006–2013 Center for History and New Media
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

"use strict";

async function checkDatabaseIntegrity() {
	let button = document.getElementById('check-integrity');
	if (button) button.disabled = true;
		
		try {
			let ps = Services.prompt;
			
			var ok = await Zotero.DB.integrityCheck();
			if (ok) {
				ok = await Zotero.Schema.integrityCheck();
				if (!ok) {
					var buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
						+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_CANCEL);
					var index = ps.confirmEx(window,
						Zotero.getString('general.failed'),
						Zotero.getString('db.integrityCheck.failed') + "\n\n" +
							Zotero.getString('db.integrityCheck.repairAttempt') + " " +
							Zotero.getString('db.integrityCheck.appRestartNeeded', Zotero.appName),
						buttonFlags,
						Zotero.getString('db.integrityCheck.fixAndRestart', Zotero.appName),
						null, null, null, {}
					);
					
					if (index == 0) {
						// Safety first
						await Zotero.DB.backUpDatabase({ force: true });
						
						// Fix the errors
						await Zotero.Schema.integrityCheck(true);
						
						// And run the check again
						ok = await Zotero.Schema.integrityCheck();
						var buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING);
						if (ok) {
							var str = 'success';
							var msg = Zotero.getString('db.integrityCheck.errorsFixed');
						}
						else {
							var str = 'failed';
							var msg = Zotero.getString('db.integrityCheck.errorsNotFixed')
										+ "\n\n" + Zotero.getString('db.integrityCheck.reportInForums');
						}
						
						ps.confirmEx(window,
							Zotero.getString('general.' + str),
							msg,
							buttonFlags,
							Zotero.getString('general.restartApp', Zotero.appName),
							null, null, null, {}
						);
						
						var appStartup = Components.classes["@mozilla.org/toolkit/app-startup;1"]
								.getService(Components.interfaces.nsIAppStartup);
						appStartup.quit(Components.interfaces.nsIAppStartup.eAttemptQuit
							| Components.interfaces.nsIAppStartup.eRestart);
					}
					
					return;
				}
				
			}
			var str = ok ? 'passed' : 'failed';
			
			ps.alert(window,
				Zotero.getString('general.' + str),
				Zotero.getString('db.integrityCheck.' + str)
				+ (!ok ? "\n\n" + Zotero.getString('db.integrityCheck.reportInForums') : ''));
		}
		finally {
			if (button) button.disabled = false;
		}
}

async function resetTranslators() {
		var ps = Services.prompt;
		
		var buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
			+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_CANCEL);
		
		var index = ps.confirmEx(null,
			Zotero.getString('general.warning'),
			Zotero.getString('zotero.preferences.advanced.resetTranslators.changesLost'),
			buttonFlags,
			Zotero.getString('zotero.preferences.advanced.resetTranslators'),
			null, null, null, {});
		
		if (index == 0) {
			let button = document.getElementById('reset-translators');
			button.disabled = true;
			try {
				await Zotero.RepositoryUpdates.resetTranslators();
				if (Zotero_Preferences.Export) {
					Zotero_Preferences.Export.populateQuickCopyList();
				}
			}
			finally {
				if (button) button.disabled = false;
			}
		}
}

const CATALOG_COMPONENTS = {
	'import-library': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let target = document.createXULElement('description');
		target.id = 'library-import-target';
		target.classList.add('library-muted');
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'import-library-description');
		let candidates = document.createXULElement('radiogroup');
		candidates.id = 'library-candidates';
		candidates.classList.add('library-candidates');
		let warning = document.createXULElement('description');
		warning.id = 'library-candidate-warning';
		warning.classList.add('library-warning');
		warning.hidden = true;
		let summary = document.createXULElement('description');
		summary.id = 'library-candidate-summary';
		summary.classList.add('library-muted');

		let row1 = document.createXULElement('hbox');
		row1.classList.add('library-button-row');
		for (let [id, key, command] of [
			['library-rescan', 'import-rescan', 'rescan-library'],
			['library-choose', 'import-choose', 'choose-library-folder'],
			['library-check', 'import-check', 'check-library'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, key);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row1.append(button);
		}

		let progress = document.createXULElement('progressmeter');
		progress.id = 'library-progress';
		progress.setAttribute('mode', 'undetermined');
		progress.hidden = true;
		let status = document.createXULElement('description');
		status.id = 'library-import-status';
		status.classList.add('library-status');
		status.setAttribute('role', 'status');
		status.setAttribute('aria-live', 'polite');

		let row2 = document.createXULElement('hbox');
		row2.classList.add('library-button-row');
		for (let [id, key, command, hidden, disabled] of [
			['library-import', 'import-into-empty', 'import-selected', false, true],
			['library-merge', 'import-merge', 'merge-selected', true, true],
			['library-replace', 'import-replace', 'replace-selected', true, true],
			['library-cancel', 'import-cancel', 'cancel-import', true, false],
			['library-cancel-restore', 'import-cancel-restore', 'cancel-restore', true, false],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, key);
			button.hidden = hidden;
			button.disabled = disabled;
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row2.append(button);
		}

		let skip = document.createXULElement('checkbox');
		skip.id = 'library-merge-skip-exact';
		skip.setAttribute('preference', 'extensions.citewell.import.skipExactDuplicates');
		Zotero_Preferences._applyLabel(skip, 'import-skip-exact');
		let mergeNote = document.createXULElement('description');
		mergeNote.classList.add('library-muted');
		Zotero_Preferences._applyText(mergeNote, 'import-library-merge-note');

		groupbox.append(
			target, description, candidates, warning, summary,
			row1, progress, status, row2, skip, mergeNote
		);
	},

	'restore-points': groupbox => {
		let description = document.createXULElement('description');
		description.classList.add('library-muted');
		Zotero_Preferences._applyText(description, 'restore-points-description');
		let list = document.createXULElement('vbox');
		list.id = 'library-restore-points';
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		let open = document.createXULElement('button');
		open.id = 'library-restore-open';
		Zotero_Preferences._applyLabel(open, 'import-open-backups');
		open.addEventListener('command', () => CATALOG_ACTIONS['open-backups']());
		row.append(open);
		groupbox.append(description, list, row);
	},

	'duplicate-review': groupbox => {
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'duplicate-review-description');
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		for (let [id, key, command] of [
			['library-duplicates-scan', 'import-scan-duplicates', 'scan-duplicates'],
			['library-duplicates-review', 'import-open-duplicates', 'open-duplicates'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, key);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row.append(button);
		}
		let status = document.createXULElement('description');
		status.id = 'library-duplicates-status';
		status.classList.add('library-muted');
		groupbox.append(description, row, status);
	},

	'last-import': groupbox => {
		let result = document.createXULElement('description');
		result.id = 'library-last-result';
		result.classList.add('library-muted');
		groupbox.append(result);
	},

	'quick-copy': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let instructions = document.createXULElement('label');
		instructions.id = 'quickCopy-instructions';
		let sep1 = document.createXULElement('separator');
		sep1.classList.add('thin');
		let citationInstructions = document.createXULElement('label');
		citationInstructions.id = 'quickCopy-citationInstructions';
		let sep2 = document.createXULElement('separator');

		let itemLabel = document.createXULElement('label');
		itemLabel.setAttribute('control', 'zotero-quickCopy-menu');
		Zotero_Preferences._applyLabel(itemLabel, 'quick-copy-item-format', 'value');
		let itemMenu = document.createXULElement('menulist');
		itemMenu.id = 'zotero-quickCopy-menu';
		itemMenu.setAttribute('native', 'true');
		Zotero_Preferences._applyLabel(itemMenu, 'quick-copy-loading');

		let localeRow = document.createXULElement('hbox');
		localeRow.setAttribute('align', 'center');
		let localeLabel = document.createXULElement('label');
		localeLabel.id = 'zotero-quickCopy-locale-menu-label';
		localeLabel.setAttribute('control', 'zotero-quickCopy-locale-menu');
		Zotero_Preferences._applyLabel(localeLabel, 'bibliography-locale-label', 'value');
		let localeMenu = document.createXULElement('menulist');
		localeMenu.id = 'zotero-quickCopy-locale-menu';
		localeMenu.setAttribute('native', 'true');
		localeMenu.addEventListener('command', () => {
			Zotero_Preferences.Export._lastSelectedLocale = localeMenu.value;
		});
		let vsep = document.createXULElement('separator');
		vsep.setAttribute('orient', 'vertical');
		vsep.setAttribute('width', '15px');
		let copyHTML = document.createXULElement('checkbox');
		copyHTML.id = 'zotero-quickCopy-copyAsHTML';
		copyHTML.setAttribute('native', 'true');
		Zotero_Preferences._applyLabel(copyHTML, 'quick-copy-copy-as-html');
		copyHTML.addEventListener('command', () => {
			Zotero_Preferences.Export.onCopyAsHTMLChange(copyHTML.checked);
		});
		localeRow.append(localeLabel, localeMenu, vsep, copyHTML);

		let sep3 = document.createXULElement('separator');
		let noteLabel = document.createXULElement('label');
		noteLabel.setAttribute('control', 'zotero-noteQuickCopy-menu');
		Zotero_Preferences._applyLabel(noteLabel, 'quick-copy-note-format', 'value');
		let noteMenu = document.createXULElement('menulist');
		noteMenu.id = 'zotero-noteQuickCopy-menu';
		noteMenu.setAttribute('native', 'true');
		Zotero_Preferences._applyLabel(noteMenu, 'quick-copy-loading');

		let wrapper = document.createXULElement('box');
		wrapper.id = 'noteQuickCopy-wrapper';
		let options = document.createXULElement('vbox');
		options.id = 'noteQuickCopy-format-options';
		options.hidden = true;
		options.setAttribute('align', 'center');
		for (let [boxID, labelID, checkboxID, describedBy] of [
			['noteQuickCopy-markdown-options', 'noteQuickCopy-markdown-includeAppLinks-label',
				'noteQuickCopy-markdown-includeAppLinks', 'noteQuickCopy-markdown-includeAppLinks-label'],
			['noteQuickCopy-html-options', 'noteQuickCopy-html-includeAppLinks-label',
				'noteQuickCopy-html-includeAppLinks', 'noteQuickCopy-html-includeAppLinks-label'],
		]) {
			let row = document.createXULElement('hbox');
			row.id = boxID;
			row.setAttribute('align', 'center');
			let label = document.createXULElement('label');
			label.id = labelID;
			let checkbox = document.createXULElement('checkbox');
			checkbox.id = checkboxID;
			checkbox.setAttribute('native', 'true');
			checkbox.setAttribute('aria-describedby', describedBy);
			checkbox.addEventListener('command', () => {
				Zotero_Preferences.Export.onUpdateNoteExportOptions();
			});
			row.append(label, checkbox);
			options.append(row);
		}
		wrapper.append(options);

		let sep4 = document.createXULElement('separator');
		let siteLabel = document.createXULElement('label');
		siteLabel.setAttribute('control', 'quickCopy-siteSettings-table');
		Zotero_Preferences._applyLabel(siteLabel, 'quick-copy-site-settings', 'value');
		let tableContainer = document.createXULElement('hbox');
		tableContainer.classList.add('virtualized-table-container');
		tableContainer.setAttribute('flex', '1');
		let table = document.createElementNS(HTML, 'div');
		table.id = 'quickCopy-siteSettings';
		tableContainer.append(table);
		let sep5 = document.createXULElement('separator');
		sep5.classList.add('thin');

		let buttonRow = document.createXULElement('hbox');
		let edit = document.createXULElement('button');
		edit.id = 'quickCopy-edit';
		edit.disabled = true;
		Zotero_Preferences._applyLabel(edit, 'quick-copy-edit');
		edit.addEventListener('click', () => {
			if (!edit.disabled) {
				Zotero_Preferences.Export.showQuickCopySiteEditor(true);
			}
		});
		let spacer = document.createXULElement('spacer');
		spacer.setAttribute('flex', '1');
		let remove = document.createXULElement('button');
		remove.id = 'quickCopy-delete';
		remove.disabled = true;
		remove.setAttribute('data-l10n-id', 'preferences-quickCopy-minus');
		remove.setAttribute('data-l10n-args', '{"label":"-"}');
		remove.addEventListener('click', () => {
			if (!remove.disabled) {
				Zotero_Preferences.Export.deleteSelectedQuickCopySite();
			}
		});
		let add = document.createXULElement('button');
		add.id = 'quickCopy-add';
		add.setAttribute('data-l10n-id', 'preferences-quickCopy-plus');
		add.setAttribute('data-l10n-args', '{"label":"+"}');
		add.addEventListener('click', () => {
			Zotero_Preferences.Export.showQuickCopySiteEditor();
		});
		buttonRow.append(edit, spacer, remove, add);

		let limitRow = document.createXULElement('hbox');
		limitRow.setAttribute('align', 'center');
		let limitLabel1 = document.createXULElement('label');
		limitLabel1.id = 'zotero-prefpane-quickcopy-draglimit-label1';
		Zotero_Preferences._applyLabel(limitLabel1, 'quick-copy-drag-limit', 'value');
		let limitInput = document.createElementNS(HTML, 'input');
		limitInput.type = 'text';
		limitInput.setAttribute('size', '3');
		limitInput.setAttribute('preference', 'extensions.zotero.export.quickCopy.dragLimit');
		limitInput.setAttribute(
			'aria-labelledby',
			'zotero-prefpane-quickcopy-draglimit-label1 zotero-prefpane-quickcopy-draglimit-label2'
		);
		let limitLabel2 = document.createXULElement('label');
		limitLabel2.id = 'zotero-prefpane-quickcopy-draglimit-label2';
		limitLabel2.setAttribute('flex', '1');
		Zotero_Preferences._applyLabel(limitLabel2, 'quick-copy-items', 'value');
		limitRow.append(limitLabel1, limitInput, limitLabel2);

		groupbox.append(
			instructions, sep1, citationInstructions, sep2,
			itemLabel, itemMenu, localeRow,
			sep3, noteLabel, noteMenu, wrapper,
			sep4, siteLabel, tableContainer, sep5,
			buttonRow, limitRow
		);
	},

	'cite-styles': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		groupbox.setAttribute('flex', '1');
		let intro = document.createXULElement('description');
		intro.id = 'styleManager-intro';
		intro.setAttribute('data-l10n-id', 'preferences-styleManager-intro');
		let sep1 = document.createXULElement('separator');
		sep1.classList.add('thin');
		let container = document.createXULElement('hbox');
		container.classList.add('virtualized-table-container');
		container.setAttribute('flex', '1');
		let table = document.createElementNS(HTML, 'div');
		table.id = 'styleManager';
		container.append(table);
		let sep2 = document.createXULElement('separator');
		sep2.classList.add('thin');
		let buttons = document.createXULElement('hbox');
		buttons.id = 'styleManager-buttons';
		buttons.setAttribute('align', 'center');
		for (let [id, key, command] of [
			['reset-styles-button', 'preferences-styleManager-restore-default', 'reset-styles'],
			['add-from-file-button', 'preferences-styleManager-add-from-file', 'add-style'],
			['get-additional-styles-button', 'preferences-styleManager-get-additional-styles',
				'open-styles-page'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			button.setAttribute('data-l10n-id', key);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			buttons.append(button);
		}
		groupbox.append(intro, sep1, container, sep2, buttons);
	},

	'cite-tools': groupbox => {
		let row = document.createXULElement('hbox');
		for (let [id, key, command] of [
			['openCSLEdit', 'cite-style-editor', 'open-style-editor'],
			['openCSLPreview', 'cite-style-preview', 'open-style-preview'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, key);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row.append(button);
		}
		groupbox.append(row);
	},

	'cite-word-processors': groupbox => {
		groupbox.hidden = true;
		let list = document.createXULElement('vbox');
		list.id = 'wordProcessorInstallers';
		groupbox.append(list);
	},

	'library-data-dir': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let row = document.createXULElement('hbox');
		row.setAttribute('align', 'center');
		let label = document.createXULElement('label');
		label.id = 'data-dir-label';
		label.setAttribute('control', 'data-dir-path');
		label.setAttribute('data-l10n-id', 'preferences-advanced-data-dir');
		let input = document.createElementNS(HTML, 'input');
		input.type = 'text';
		input.id = 'data-dir-path';
		input.readOnly = true;
		input.setAttribute('preference', 'extensions.zotero.dataDir');
		input.classList.add('directory-path');
		let change = document.createXULElement('button');
		change.id = 'change-data-dir';
		change.setAttribute('aria-describedby', 'data-dir-label');
		Zotero_Preferences._applyLabel(change, 'attachment-base-choose');
		change.addEventListener('command', () => CATALOG_ACTIONS['change-data-dir']());
		row.append(label, input, change);

		let commandLine = document.createXULElement('vbox');
		commandLine.id = 'command-line-data-dir';
		commandLine.hidden = true;
		let commandLinePath = document.createXULElement('description');
		commandLinePath.id = 'command-line-data-dir-path';
		let commandLineLabel = document.createXULElement('label');
		Zotero_Preferences._applyLabel(commandLineLabel, 'data-dir-via-command-line', 'value');
		commandLine.append(commandLinePath, commandLineLabel);

		let buttons = document.createXULElement('hbox');
		buttons.classList.add('preferences-button-group');
		let reveal = document.createXULElement('button');
		Zotero_Preferences._applyLabel(reveal, 'data-dir-reveal');
		reveal.addEventListener('command', () => CATALOG_ACTIONS['reveal-data-dir']());
		let custom = document.createXULElement('button');
		custom.id = 'custom-data-dir';
		custom.setAttribute('data-l10n-id', 'preferences-advanced-custom-data-dir');
		custom.addEventListener('command', () => CATALOG_ACTIONS['change-data-dir']());
		let reset = document.createXULElement('button');
		reset.id = 'reset-data-dir';
		reset.setAttribute('data-l10n-id', 'preferences-advanced-reset-data-dir');
		reset.setAttribute('aria-describedby', 'default-data-dir');
		reset.addEventListener('command', () => CATALOG_ACTIONS['reset-data-dir']());
		let defaultDir = document.createElementNS(HTML, 'input');
		defaultDir.id = 'default-data-dir';
		defaultDir.readOnly = true;
		defaultDir.classList.add('directory-path');
		defaultDir.setAttribute('data-l10n-id', 'preferences-advanced-default-data-dir');
		defaultDir.setAttribute('data-l10n-attrs', 'value');
		let migrate = document.createXULElement('button');
		migrate.id = 'migrate-data-dir';
		migrate.hidden = true;
		Zotero_Preferences._applyLabel(migrate, 'data-dir-migrate');
		migrate.addEventListener('command', () => CATALOG_ACTIONS['migrate-data-dir']());
		buttons.append(reveal, custom, reset, defaultDir, migrate);
		groupbox.append(row, commandLine, buttons);
	},

	'library-locate': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let intro = document.createElementNS(HTML, 'label');
		intro.setAttribute('data-l10n-id', 'preferences-locate-library-lookup-intro');
		let separator = document.createXULElement('separator');
		separator.classList.add('thin');

		let resolverRow = document.createXULElement('hbox');
		resolverRow.setAttribute('align', 'center');
		let resolverLabel = document.createXULElement('label');
		resolverLabel.setAttribute('control', 'openurl-menu');
		resolverLabel.setAttribute('data-l10n-id', 'preferences-locate-resolver');
		let menu = document.createXULElement('menulist');
		menu.id = 'openurl-menu';
		menu.setAttribute('native', 'true');
		let popup = document.createXULElement('menupopup');
		popup.id = 'openurl-primary-popup';
		popup.addEventListener('popupshowing', event => {
			Zotero_Preferences.General.handleOpenURLPopupShowing(event);
		});
		popup.addEventListener('popuphidden', event => {
			Zotero_Preferences.General.handleOpenURLPopupHidden(event);
		});
		popup.addEventListener('command', event => {
			Zotero_Preferences.General.handleOpenURLSelected(event);
		});
		popup.append(document.createXULElement('menuitem'));
		menu.append(popup);
		resolverRow.append(resolverLabel, menu);

		let serverRow = document.createXULElement('hbox');
		serverRow.setAttribute('style', 'display: flex; align-items: center;');
		let serverLabel = document.createXULElement('label');
		serverLabel.setAttribute('control', 'openURLServerField');
		serverLabel.setAttribute('data-l10n-id', 'preferences-locate-base-url');
		let server = document.createElementNS(HTML, 'input');
		server.type = 'text';
		server.id = 'openURLServerField';
		server.setAttribute('style', 'flex: 1;');
		server.setAttribute('dir', 'ltr');
		server.setAttribute('preference', 'extensions.zotero.openURL.resolver');
		server.addEventListener('input', () => {
			Zotero_Preferences.General.onOpenURLCustomized();
		});
		serverRow.append(serverLabel, server);

		groupbox.append(intro, separator, resolverRow, serverRow);
	},

	'library-base-dir': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'attachment-base-message');
		let row = document.createXULElement('hbox');
		row.setAttribute('align', 'center');
		let label = document.createXULElement('label');
		label.id = 'baseAttachmentPathLabel';
		label.setAttribute('control', 'baseAttachmentPath');
		Zotero_Preferences._applyLabel(label, 'attachment-base-path-label', 'value');
		let input = document.createElementNS(HTML, 'input');
		input.type = 'text';
		input.id = 'baseAttachmentPath';
		input.readOnly = true;
		input.setAttribute('preference', 'extensions.zotero.baseAttachmentPath');
		input.setAttribute('flex', '1');
		input.setAttribute('tabindex', '0');
		input.setAttribute('aria-labelledby', 'baseAttachmentPathLabel');
		input.classList.add('directory-path');
		let choose = document.createXULElement('button');
		choose.id = 'baseAttachmentPathButton';
		choose.setAttribute('aria-describedby', 'baseAttachmentPathLabel');
		Zotero_Preferences._applyLabel(choose, 'attachment-base-choose');
		choose.addEventListener('command', () => CATALOG_ACTIONS['choose-base-path']());
		row.append(label, input, choose);
		let row2 = document.createXULElement('hbox');
		row2.classList.add('preferences-button-group');
		let reset = document.createXULElement('button');
		reset.id = 'resetBasePath';
		Zotero_Preferences._applyLabel(reset, 'attachment-base-revert');
		reset.addEventListener('command', () => CATALOG_ACTIONS['clear-base-path']());
		row2.append(reset);
		groupbox.append(description, row, row2);
	},

	'library-file-renaming': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let intro = document.createElementNS(HTML, 'label');
		Zotero_Preferences._applyText(intro, 'preferences-file-renaming-intro');
		let separator = document.createXULElement('separator');
		separator.classList.add('thin');
		let button = document.createXULElement('button');
		button.id = 'file-renaming-configure-button';
		Zotero_Preferences._applyLabel(button, 'preferences-file-renaming-configure-button');
		button.addEventListener('command', () => CATALOG_ACTIONS['open-file-renaming']());
		let box = document.createXULElement('vbox');
		box.setAttribute('align', 'start');
		box.append(intro, separator, button);
		groupbox.append(box);
	},

	'library-current': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let path = document.createXULElement('description');
		path.id = 'library-current-path';
		path.classList.add('library-path');
		let status = document.createXULElement('description');
		status.id = 'library-current-status';
		status.classList.add('library-muted');
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		for (let [id, labelKey, command] of [
			['library-open', 'library-open', 'open-library'],
			['library-move', 'library-move', 'move-library'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, labelKey);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row.append(button);
		}
		let description = document.createXULElement('description');
		description.classList.add('library-muted');
		Zotero_Preferences._applyText(description, 'library-current-description');
		groupbox.append(path, status, row, description);

		let locations = document.createXULElement('groupbox');
		let heading = document.createXULElement('label');
		let h2 = document.createElementNS(HTML, 'h2');
		Zotero_Preferences._applyText(h2, 'library-locations-title');
		heading.append(h2);
		let locDescription = document.createXULElement('description');
		locDescription.classList.add('library-muted');
		Zotero_Preferences._applyText(locDescription, 'library-locations-description');
		let list = document.createXULElement('vbox');
		list.id = 'library-locations';
		list.classList.add('library-locations');
		locations.append(heading, locDescription, list);
		groupbox.append(locations);
	},

	'general-appearance': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let schemeBox = document.createXULElement('groupbox');
		let schemeRow = document.createXULElement('hbox');
		schemeRow.setAttribute('align', 'center');
		let schemeLabel = document.createXULElement('label');
		Zotero_Preferences._applyLabel(schemeLabel, 'preferences-color-scheme', 'value');
		schemeLabel.id = 'color-scheme-label';
		let scheme = document.createXULElement('radiogroup');
		scheme.id = 'color-scheme';
		scheme.setAttribute('orient', 'horizontal');
		scheme.setAttribute('preference', 'browser.theme.toolbar-theme');
		for (let [key, value] of [
			['preferences-color-scheme-auto', '2'],
			['preferences-color-scheme-light', '1'],
			['preferences-color-scheme-dark', '0'],
		]) {
			let radio = document.createXULElement('radio');
			radio.setAttribute('value', value);
			Zotero_Preferences._applyLabel(radio, key);
			scheme.append(radio);
		}
		schemeRow.append(schemeLabel, scheme);
		schemeBox.append(schemeRow);
		groupbox.append(schemeBox);

		let localeRow = document.createXULElement('hbox');
		localeRow.setAttribute('align', 'center');
		let localeLabel = document.createXULElement('label');
		localeLabel.setAttribute('control', 'locale-menu');
		Zotero_Preferences._applyLabel(localeLabel, 'bibliography-locale-label', 'value');
		let localeMenu = document.createXULElement('menulist');
		localeMenu.id = 'locale-menu';
		localeMenu.setAttribute('native', 'true');
		let localePopup = document.createXULElement('menupopup');
		localePopup.addEventListener('popuphidden', () => {
			Zotero_Preferences.General.onLocaleChange();
		});
		localeMenu.append(localePopup);
		localeMenu.addEventListener('blur', () => {
			if (!Zotero.isMac) {
				Zotero_Preferences.General.onLocaleChange();
			}
		});
		localeRow.append(localeLabel, localeMenu);
		groupbox.append(localeRow);

		let headerRow = document.createXULElement('hbox');
		headerRow.setAttribute('align', 'center');
		let headerLabel = document.createXULElement('label');
		headerLabel.id = 'item-pane-header-label';
		headerLabel.setAttribute('control', 'item-pane-header-menulist');
		Zotero_Preferences._applyLabel(headerLabel, 'preferences-item-pane-header', 'value');
		let headerMenu = document.createXULElement('menulist');
		headerMenu.id = 'item-pane-header-menulist';
		headerMenu.setAttribute('aria-labelledby', 'item-pane-header-label');
		headerMenu.setAttribute('preference', 'extensions.zotero.itemPaneHeader');
		headerMenu.setAttribute('native', 'true');
		let headerPopup = document.createXULElement('menupopup');
		for (let [key, value] of [
			['item-pane-header-none', 'none'],
			['item-pane-header-title', 'title'],
			['item-pane-header-titleCreatorYear', 'titleCreatorYear'],
			['item-pane-header-bibEntry', 'bibEntry'],
		]) {
			let item = document.createXULElement('menuitem');
			item.setAttribute('value', value);
			Zotero_Preferences._applyLabel(item, key);
			headerPopup.append(item);
		}
		headerMenu.append(headerPopup);
		headerRow.append(headerLabel, headerMenu);
		groupbox.append(headerRow);

		let options = document.createXULElement('vbox');
		options.id = 'item-pane-header-bib-entry-options';
		options.classList.add('indented-pref');
		for (let [labelKey, menuID, pref, flex] of [
			['preferences-item-pane-header-style', 'item-pane-header-style-menu',
				'extensions.zotero.itemPaneHeader.bibEntry.style', '1'],
			['preferences-item-pane-header-locale', 'item-pane-header-locale-menu',
				'extensions.zotero.itemPaneHeader.bibEntry.locale', null],
		]) {
			let row = document.createXULElement('hbox');
			row.setAttribute('align', 'center');
			let label = document.createXULElement('label');
			label.setAttribute('control', menuID);
			Zotero_Preferences._applyLabel(label, labelKey, 'value');
			let menu = document.createXULElement('menulist');
			menu.id = menuID;
			menu.setAttribute('preference', pref);
			menu.setAttribute('native', 'true');
			if (flex) {
				menu.setAttribute('flex', flex);
			}
			menu.append(document.createXULElement('menupopup'));
			row.append(label, menu);
			options.append(row);
		}
		groupbox.append(options);
	},

	'agent-skill': groupbox => {
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'agent-skill-description');
		let row = document.createXULElement('hbox');
		let copy = document.createXULElement('button');
		copy.id = 'agent-skill-copy';
		Zotero_Preferences._applyLabel(copy, 'agent-skill-copy');
		copy.addEventListener('command', () => CATALOG_ACTIONS['copy-skill-link']());
		let open = document.createXULElement('button');
		open.id = 'agent-skill-open';
		Zotero_Preferences._applyLabel(open, 'agent-skill-open');
		open.addEventListener('command', () => CATALOG_ACTIONS['open-skill-link']());
		row.append(copy, open);
		let url = document.createXULElement('description');
		url.id = 'agent-skill-url';
		url.classList.add('agent-path');
		groupbox.append(description, row, url);
	},

	'agent-audit': groupbox => {
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'agent-audit-description');
		let path = document.createXULElement('description');
		path.id = 'agent-audit-path';
		path.classList.add('agent-path');
		groupbox.append(description, path);
	},

	'agent-setup': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'agent-setup-description');
		// A XUL description participates in box layout. A raw HTML textarea
		// painted beyond its allocated height and the buttons overlapped it.
		let textarea = document.createXULElement('description');
		textarea.id = 'agent-setup-code';
		textarea.classList.add('agent-snippet');
		textarea.style.whiteSpace = 'pre-wrap';
		let row = document.createXULElement('hbox');
		let copy = document.createXULElement('button');
		copy.id = 'agent-setup-copy';
		Zotero_Preferences._applyLabel(copy, 'agent-copy-setup');
		copy.addEventListener('command', () => CATALOG_ACTIONS['copy-setup']());
		let audit = document.createXULElement('button');
		audit.id = 'agent-audit-open';
		Zotero_Preferences._applyLabel(audit, 'agent-open-audit');
		audit.addEventListener('command', () => CATALOG_ACTIONS['open-audit-log']());
		row.append(copy, audit);
		let note = document.createXULElement('description');
		note.classList.add('agent-muted');
		Zotero_Preferences._applyText(note, 'agent-mcp-note');
		groupbox.append(description, textarea, row, note);
	},

	'agent-capabilities': groupbox => {
		let description = document.createXULElement('description');
		description.id = 'agent-capabilities-description';
		Zotero_Preferences._applyText(description, 'agent-capabilities-description');
		let note = document.createXULElement('description');
		note.classList.add('agent-muted');
		Zotero_Preferences._applyText(note, 'agent-protocol-note');
		groupbox.append(description, note);
	},

	'agent-access': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let description = document.createXULElement('description');
		description.id = 'agent-access-description';
		Zotero_Preferences._applyText(description, 'agent-access-description');
		let enabled = document.createXULElement('checkbox');
		enabled.id = 'agent-enabled';
		enabled.setAttribute('preference', 'extensions.zotero.agent.enabled');
		enabled.setAttribute('native', 'true');
		Zotero_Preferences._applyLabel(enabled, 'agent-enabled-label');
		let note = document.createXULElement('description');
		note.classList.add('agent-muted');
		Zotero_Preferences._applyText(note, 'agent-bridge-note');

		let connection = document.createXULElement('groupbox');
		let heading = document.createXULElement('label');
		let h2 = document.createElementNS(HTML, 'h2');
		Zotero_Preferences._applyText(h2, 'agent-connection-title');
		heading.append(h2);
		connection.append(heading);

		let row = document.createXULElement('hbox');
		row.classList.add('agent-token-row');
		let label = document.createXULElement('label');
		label.setAttribute('control', 'agent-token');
		Zotero_Preferences._applyLabel(label, 'agent-token-label', 'value');
		let input = document.createElementNS(HTML, 'input');
		input.id = 'agent-token';
		input.type = 'text';
		input.readOnly = true;
		input.setAttribute('flex', '1');
		input.classList.add('agent-token');
		let copy = document.createXULElement('button');
		copy.id = 'agent-token-copy';
		Zotero_Preferences._applyLabel(copy, 'agent-copy');
		copy.addEventListener('command', () => CATALOG_ACTIONS['copy-token']());
		let rotate = document.createXULElement('button');
		rotate.id = 'agent-token-rotate';
		Zotero_Preferences._applyLabel(rotate, 'agent-regenerate');
		rotate.addEventListener('command', () => CATALOG_ACTIONS['rotate-token']());
		row.append(label, input, copy, rotate);

		let path = document.createXULElement('description');
		path.id = 'agent-token-path';
		path.classList.add('agent-path');
		let tokenNote = document.createXULElement('description');
		tokenNote.classList.add('agent-muted');
		Zotero_Preferences._applyText(tokenNote, 'agent-token-note');

		connection.append(row, path, tokenNote);
		groupbox.append(description, enabled, note, connection);
	},

	'notes-migration': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'notes-description');
		let status = document.createXULElement('description');
		status.id = 'library-notes-status';
		status.classList.add('library-muted');
		let progress = document.createXULElement('progressmeter');
		progress.id = 'library-notes-progress';
		progress.setAttribute('mode', 'determined');
		progress.hidden = true;
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		let button = document.createXULElement('button');
		button.id = 'library-notes-migrate';
		Zotero_Preferences._applyLabel(button, 'notes-migrate');
		button.addEventListener('command', () => CATALOG_ACTIONS['migrate-notes']());
		row.append(button);
		groupbox.append(description, status, progress, row);
	},

	'annotations-export': groupbox => {
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'annotations-description');
		let status = document.createXULElement('description');
		status.id = 'library-annotations-status';
		status.classList.add('library-muted');
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		let button = document.createXULElement('button');
		button.id = 'library-annotations-export';
		Zotero_Preferences._applyLabel(button, 'annotations-export');
		button.addEventListener('command', () => CATALOG_ACTIONS['export-annotations']());
		row.append(button);
		groupbox.append(description, status, row);
	},

	'integrations-libreoffice': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'integrations-libreoffice-description');
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		for (let [id, labelKey, command] of [
			['citewell-lo-install', 'integrations-libreoffice-install', 'install-libreoffice'],
			['citewell-lo-repair-folder', 'integrations-libreoffice-backups', 'open-lo-backups'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, labelKey);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row.append(button);
		}
		let status = document.createXULElement('description');
		status.id = 'citewell-lo-status';
		status.classList.add('library-muted');
		groupbox.append(description, row, status);
	},

	'integrations-system': groupbox => {
		let description = document.createXULElement('description');
		Zotero_Preferences._applyText(description, 'integrations-system-description');
		let row = document.createXULElement('hbox');
		row.classList.add('library-button-row');
		for (let [id, labelKey, command] of [
			['citewell-integration-repair', 'integrations-system-repair', 'repair-system-integration'],
			['citewell-integration-remove', 'integrations-system-remove', 'remove-system-integration'],
		]) {
			let button = document.createXULElement('button');
			button.id = id;
			Zotero_Preferences._applyLabel(button, labelKey);
			button.addEventListener('command', () => CATALOG_ACTIONS[command]());
			row.append(button);
		}
		let status = document.createXULElement('description');
		status.id = 'citewell-integration-status';
		status.classList.add('library-muted');
		let paths = document.createXULElement('description');
		paths.id = 'citewell-integration-paths';
		paths.classList.add('library-muted');
		groupbox.setAttribute('data-integration-section', 'true');
		groupbox.append(description, row, status, paths);
	},

	'feeds': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let sortBox = document.createXULElement('groupbox');
		let sortRow = document.createXULElement('hbox');
		let sortLabel = document.createXULElement('label');
		Zotero_Preferences._applyLabel(sortLabel, 'feeds-sort-label', 'value');
		sortLabel.setAttribute('control', 'feed-sort');
		let menulist = document.createXULElement('menulist');
		menulist.id = 'feed-sort';
		menulist.setAttribute('preference', 'extensions.zotero.feeds.sortAscending');
		menulist.setAttribute('native', 'true');
		let popup = document.createXULElement('menupopup');
		for (let [value, key] of [['false', 'feeds-sort-newest'], ['true', 'feeds-sort-oldest']]) {
			let item = document.createXULElement('menuitem');
			item.setAttribute('value', value);
			Zotero_Preferences._applyLabel(item, key);
			popup.append(item);
		}
		menulist.append(popup);
		sortRow.append(sortLabel, menulist);
		sortBox.append(sortRow);
		groupbox.append(sortBox);

		let defaults = document.createXULElement('groupbox');
		defaults.id = 'zotero-prefpane-advanced-feeds-feedDefaults';
		let heading = document.createXULElement('label');
		let h2 = document.createElementNS(HTML, 'h2');
		Zotero_Preferences._applyText(h2, 'feeds-defaults-title');
		heading.append(h2);
		defaults.append(heading);
		const rows = [
			['zotero-prefpane-feeds-refresh-label1', 'feeds-refresh-before', 'feeds.defaultTTL',
				'zotero-prefpane-feeds-refresh-label2', 'feeds-refresh-after', '3'],
			['zotero-prefpane-feeds-readAfter-label1', 'feeds-read-before', 'feeds.defaultCleanupReadAfter',
				'zotero-prefpane-feeds-readAfter-label2', 'feeds-read-after', '2'],
			['zotero-prefpane-feeds-unreadAfter-label1', 'feeds-unread-before', 'feeds.defaultCleanupUnreadAfter',
				'zotero-prefpane-feeds-unreadAfter-label2', 'feeds-unread-after', '2'],
		];
		for (let [beforeID, beforeKey, pref, afterID, afterKey, size] of rows) {
			let outer = document.createXULElement('hbox');
			let inner = document.createXULElement('hbox');
			inner.setAttribute('align', 'center');
			let before = document.createXULElement('label');
			before.id = beforeID;
			Zotero_Preferences._applyLabel(before, beforeKey, 'value');
			let input = document.createElementNS(HTML, 'input');
			input.type = 'number';
			input.min = '1';
			input.step = '1';
			input.size = size;
			input.classList.add('html-input');
			input.setAttribute('data-preference', pref);
			input.setAttribute('aria-labelledby', beforeID + ' ' + afterID);
			let after = document.createElementNS(HTML, 'label');
			after.id = afterID;
			Zotero_Preferences._applyText(after, afterKey);
			inner.append(before, input, after);
			outer.append(inner);
			defaults.append(outer);
		}
		groupbox.append(defaults);
	},

	'search-index': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		let cache = document.createXULElement('groupbox');
		let heading = document.createXULElement('label');
		let h2 = document.createElementNS(HTML, 'h2');
		Zotero_Preferences._applyText(h2, 'search-fulltext-cache');
		heading.append(h2);
		cache.append(heading);
		let row = document.createXULElement('hbox');
		row.setAttribute('align', 'center');
		let label = document.createElementNS(HTML, 'label');
		label.setAttribute('for', 'fulltext-maxLength');
		Zotero_Preferences._applyText(label, 'search-max-length');
		let input = document.createElementNS(HTML, 'input');
		input.type = 'text';
		input.id = 'fulltext-maxLength';
		input.size = 10;
		input.setAttribute('preference', 'extensions.zotero.fulltext.textMaxLength');
		let note = document.createElementNS(HTML, 'label');
		Zotero_Preferences._applyText(note, 'search-default-note');
		row.append(label, input, note);
		cache.append(row);
		groupbox.append(cache);

		let stats = document.createXULElement('groupbox');
		stats.id = 'fulltext-stats';
		stats.setAttribute('tabindex', '0');
		let statsHeading = document.createXULElement('label');
		let statsH2 = document.createElementNS(HTML, 'h2');
		Zotero_Preferences._applyText(statsH2, 'search-index-stats');
		statsHeading.append(statsH2);
		let status = document.createXULElement('vbox');
		status.id = 'fulltext-stats-status';
		let progressBox = document.createXULElement('hbox');
		progressBox.id = 'fulltext-stats-progress-box';
		progressBox.setAttribute('align', 'center');
		progressBox.hidden = true;
		let progress = document.createElementNS(HTML, 'progress');
		progress.id = 'fulltext-stats-progress';
		progress.setAttribute('value', '0');
		progress.setAttribute('max', '1');
		let progressLabel = document.createXULElement('label');
		progressLabel.id = 'fulltext-stats-progress-label';
		progressBox.append(progress, progressLabel);
		let complete = document.createXULElement('label');
		complete.id = 'fulltext-stats-complete';
		complete.hidden = true;
		Zotero_Preferences._applyText(complete, 'fulltext-index-status-complete');
		status.append(progressBox, complete);
		let grid = document.createXULElement('vbox');
		grid.id = 'fulltext-stats-grid';
		const statRows = [
			['fulltext-stats-attachments-indexed', 'fulltext-stats-indexed'],
			['fulltext-stats-partially-indexed', 'fulltext-stats-partial'],
			['fulltext-stats-not-available', 'fulltext-stats-not-available'],
			['fulltext-stats-notes-indexed', 'fulltext-stats-notes'],
		];
		for (let [key, id] of statRows) {
			let statRow = document.createXULElement('hbox');
			let name = document.createXULElement('label');
			Zotero_Preferences._applyText(name, key);
			let value = document.createXULElement('label');
			value.id = id;
			statRow.append(name, value);
			grid.append(statRow);
		}
		stats.append(statsHeading, status, grid);
		groupbox.append(stats);
	},
	'keyboard-shortcuts': groupbox => {
		const HTML = 'http://www.w3.org/1999/xhtml';
		const rows = [
			['textbox-newItem', 'extensions.zotero.keys.newItem', 'keyboard-shortcuts-new-item'],
			['textbox-newCollection', 'extensions.zotero.keys.newCollection',
				'keyboard-shortcuts-new-collection'],
			['textbox-newNote', 'extensions.zotero.keys.newNote', 'keyboard-shortcuts-new-note'],
			['textbox-library', 'extensions.zotero.keys.library', 'keyboard-shortcuts-focus-libraries'],
			['textbox-quicksearch', 'extensions.zotero.keys.quicksearch', 'keyboard-shortcuts-quick-search'],
			['textbox-copySelectedItemCitationsToClipboard',
				'extensions.zotero.keys.copySelectedItemCitationsToClipboard',
				'keyboard-shortcuts-copy-item-citations', true],
			['textbox-copySelectedItemsToClipboard',
				'extensions.zotero.keys.copySelectedItemsToClipboard',
				'keyboard-shortcuts-copy-items', true],
			['textbox-toggleAllRead', 'extensions.zotero.keys.toggleAllRead',
				'keyboard-shortcuts-toggle-all-read'],
			['textbox-toggleRead', 'extensions.zotero.keys.toggleRead',
				'keyboard-shortcuts-toggle-read'],
			['textbox-saveToZotero', 'extensions.zotero.keys.saveToZotero',
				'keyboard-shortcuts-save-to-zotero'],
			['textbox-showTabsMenu', 'extensions.zotero.keys.showTabsMenu',
				'keyboard-shortcuts-show-tabs-menu'],
		];
		let grid = document.createElementNS(HTML, 'div');
		grid.id = 'zotero-keys-grid';
		for (let [id, pref, labelKey, updatesQuickCopy] of rows) {
			let label = document.createElementNS(HTML, 'label');
			label.setAttribute('for', id);
			Zotero_Preferences._applyText(label, labelKey);
			let modifier = document.createElementNS(HTML, 'label');
			modifier.classList.add('modifier');
			let input = document.createElementNS(HTML, 'input');
			input.type = 'text';
			input.id = id;
			input.maxLength = 32;
			input.size = 18;
			input.spellcheck = false;
			input.setAttribute('preference', pref);
			if (updatesQuickCopy) {
				input.addEventListener('input', () => {
					if (Zotero_Preferences.Export) {
						Zotero_Preferences.Export.updateQuickCopyInstructions();
					}
				});
			}
			grid.append(label, modifier, input);
		}
		let note = document.createElementNS(HTML, 'label');
		note.classList.add('statusLine');
		Zotero_Preferences._applyText(note, 'keyboard-shortcuts-changes-take-effect');
		groupbox.append(grid, note);
	},
};

const CATALOG_ACTIONS = {
	'open-connector-page': () => Zotero.launchURL(Zotero.CONNECTORS_URL),
	'check-database-integrity': checkDatabaseIntegrity,
	'apply-dns-resolver': value => Zotero_Preferences.DNS.choose(value),
	'update-translators': () => Zotero_Preferences.Advanced.updateTranslators(),
	'rescan-library': () => Zotero_Preferences.Library.rescan(),
	'choose-library-folder': () => Zotero_Preferences.Library.chooseFolder(),
	'check-library': () => Zotero_Preferences.Library.checkSelected(),
	'import-selected': () => Zotero_Preferences.Library.importSelected(),
	'merge-selected': () => Zotero_Preferences.Library.mergeSelected(),
	'replace-selected': () => Zotero_Preferences.Library.replaceSelected(),
	'cancel-import': () => Zotero_Preferences.Library.cancelImport(),
	'cancel-restore': () => Zotero_Preferences.Library.cancelRestore(),
	'open-backups': () => Zotero_Preferences.Library.openBackups(),
	'scan-duplicates': () => Zotero_Preferences.Library.scanDuplicates(),
	'open-duplicates': () => Zotero_Preferences.Library.openDuplicatesView(),
	'reset-styles': () => Zotero_Preferences.Cite.resetStyles(),
	'add-style': () => Zotero_Preferences.Cite.addStyle(),
	'open-styles-page': () => Zotero_Preferences.Cite.openStylesPage(),
	'open-style-editor': () => window.open('chrome://zotero/content/tools/csledit.xhtml', '_blank', 'chrome,width=950,height=700,resizable'),
	'open-style-preview': () => window.open('chrome://zotero/content/tools/cslpreview.xhtml', '_blank', 'chrome,width=950,height=700,resizable'),
	'change-data-dir': () => Zotero_Preferences.DataDirectory.dataDirUpdate(true),
	'reset-data-dir': () => Zotero_Preferences.DataDirectory.dataDirUpdate(false),
	'migrate-data-dir': () => Zotero_Preferences.DataDirectory.migrateDataDirectory(),
	'reveal-data-dir': () => Zotero.DataDirectory.reveal(),
	'choose-base-path': () => Zotero_Preferences.Attachment_Base_Directory.choosePath(),
	'clear-base-path': () => Zotero_Preferences.Attachment_Base_Directory.clearPath(),
	'open-file-renaming': () => Zotero_Preferences.General.openFileRenamingDialog(),
	'open-library': () => Zotero_Preferences.Library.openLibrary(),
	'move-library': () => Zotero_Preferences.Library.moveLibrary(),
	'copy-skill-link': () => Zotero_Preferences.Agent.copySkillLink(),
	'open-skill-link': () => Zotero_Preferences.Agent.openSkill(),
	'copy-setup': () => Zotero_Preferences.Agent.copySetup(),
	'open-audit-log': () => Zotero_Preferences.Agent.openAuditLog(),
	'copy-token': () => Zotero_Preferences.Agent.copyToken(),
	'rotate-token': () => Zotero_Preferences.Agent.rotateToken(),
	'migrate-notes': () => Zotero_Preferences.Notes.migrateNotes(),
	'export-annotations': () => Zotero_Preferences.Notes.exportAnnotations(),
	'install-libreoffice': () => Zotero_Preferences.Cite.installLibreOffice(),
	'open-lo-backups': () => Zotero_Preferences.Cite.openLibreOfficeRepairFolder(),
	'repair-system-integration': () => Zotero_Preferences.Cite.repairSystemIntegration(),
	'remove-system-integration': () => Zotero_Preferences.Cite.removeSystemIntegration(),
	'reset-translators': resetTranslators,
	'clear-local-api-authorizations': async () => {
		await Zotero.Server.LocalAPI.clearAuthorizations();
		Zotero_Preferences._refreshLocalAPI(
			document.getElementById('local-api').parentNode
		);
	},
	'enable-http-server': () => {
		Zotero.Prefs.set('httpServer.enabled', true);
		Zotero.Utilities.Internal.quit(true);
	},
};

const CATALOG_CONDITIONS = {
	'server-disabled': () => !Zotero.Prefs.get('httpServer.enabled'),
	'local-api-ready': () => Zotero.Prefs.get('httpServer.enabled')
		&& Zotero.Prefs.get('httpServer.localAPI.enabled'),
};

const CATALOG_INITIALIZERS = {
	'dns': () => Zotero_Preferences.DNS.init(),
	'keyboard-shortcuts': () => Zotero_Preferences.Keys.init(),
	'agent-init': () => {
		Zotero.Promise.delay().then(() => Zotero_Preferences.Agent.init()).catch(
			e => Zotero.logError(e)
		);
	},
	'import-library': () => {
		Zotero.Promise.delay().then(
			() => Zotero_Preferences.ImportExport.init()
		).catch(e => Zotero.logError(e));
	},
	'quick-copy': () => {
		Zotero.Promise.delay().then(() => Zotero_Preferences.Export.init()).catch(
			e => Zotero.logError(e)
		);
	},
	'cite-styles': () => {
		// Defer until the pane's load completes; a slow style list must not
		// block selecting the pane, and an init failure must stay local.
		Zotero.Promise.delay().then(() => Zotero_Preferences.Cite.init()).catch(
			e => Zotero.logError(e)
		);
	},
	'library-data-dir': () => Zotero_Preferences.DataDirectory.onDataDirLoad(),
	'library-base-dir': groupbox => {
		let field = groupbox.querySelector('#baseAttachmentPath');
		if (field) {
			field.addEventListener('syncfrompreference', () => {
				Zotero_Preferences.Attachment_Base_Directory.updateUI();
			});
		}
		Zotero_Preferences.Attachment_Base_Directory.updateUI();
	},
	'local-api': groupbox => {
		let url = groupbox.querySelector('#local-api-url');
		if (url) {
			document.l10n.setArgs(url, {
				url: `http://localhost:${Zotero.Server.port}/api/`
			});
		}
		let checkbox = groupbox.querySelector('#local-api-enabled');
		if (checkbox) {
			checkbox.addEventListener(
				'synctopreference',
				() => Zotero_Preferences._refreshLocalAPI(groupbox)
			);
		}
		Zotero_Preferences._refreshLocalAPI(groupbox);
	},
};

var Zotero_Preferences = {
	panes: new Map(),
	
	_firstPaneLoadDeferred: Zotero.Promise.defer(),
	
	_paneSelectDeferred: Zotero.Promise.defer(),
	
	_observerSymbols: new Map(),
	
	_mutationObservers: new Map(),

	init: async function () {
		this.navigation = document.getElementById('prefs-navigation');
		this.content = document.getElementById('prefs-content');
		this.helpContainer = document.getElementById('prefs-help-container');
		this.searchField = document.getElementById('prefs-search');

		this.navigation.addEventListener('mouseover', event => this._handleNavigationMouseOver(event));
		this.navigation.addEventListener('select', () => this._handleNavigationSelect());
		this.searchField.addEventListener('command', () => this._search(this.searchField.value.trim()));
		
		document.getElementById('prefs-subpane-back-button').addEventListener('command', () => {
			let parent = this.panes.get(this.navigation.value).parent;
			if (parent) {
				this.navigation.value = parent;
			}
		});

		this.searchField.focus();
		
		try {
			await Zotero.PreferencePanes.loadBuiltInPanes();
		}
		catch (e) {
			Zotero.logError(e);
		}
		Zotero.PreferencePanes.builtInPanes.forEach(pane => this._addPane(pane));
		if (Zotero.PreferencePanes.pluginPanes.length) {
			this.navigation.append(document.createElement('hr'));
			Zotero.PreferencePanes.pluginPanes
				.sort((a, b) => Zotero.localeCompare(a.rawLabel, b.rawLabel))
				.forEach(pane => this._addPane(pane));
		}

		if (window.arguments) {
			var io = window.arguments[0];
			io = io.wrappedJSObject || io;

			if (io.pane) {
				this.navigateToPane(io.pane, {
					scrollTo: io.scrollTo,
					action: io.action,
				});
			}
		}
		else if (document.location.hash == "#cite") {
			this.navigation.value = 'zotero-prefpane-cite';
		}

		if (!this.navigation.value) {
			// A saved pane can be one that was merged into another (DNS into Advanced),
			// so resolve it through the manifest instead of trusting the id.
			let last = Zotero.Prefs.get('lastSelectedPrefPane');
			this.navigation.value = Zotero.PreferencePanes.resolvePaneID(last)
				|| 'zotero-prefpane-general';
		}
	},
	
	onUnload: function () {
		for (let symbol of this._observerSymbols.values()) {
			Zotero.Prefs.unregisterObserver(symbol);
		}
		this._observerSymbols.clear();

		for (let [_key, pane] of this.panes) {
			for (let child of pane.container.children) {
				let event = new Event('unload');
				child.dispatchEvent(event);
			}
			if (pane.scope) {
				Cu.nukeSandbox(pane.scope);
				pane.scope = null;
			}
		}
	},
	
	waitForFirstPaneLoad: async function () {
		await this._firstPaneLoadDeferred.promise;
	},

	waitForPaneSelect: async function () {
		await this._paneSelectDeferred.promise;
	},

	/**
	 * Select a pane in the navigation sidebar, displaying its content.
	 * Clears the current search and hides all other panes' content.
	 *
	 * @param {String} paneID
	 * @param {Object} [options]
	 * @param {String} [options.scrollTo] Selector to scroll to after displaying the pane
	 * @returns {Promise<void>}
	 */
	async navigateToPane(paneID, { scrollTo, action } = {}) {
		let resolved = Zotero.PreferencePanes.resolvePaneID(paneID);
		if (!resolved) {
			throw new Error(`Unknown settings pane: ${paneID}`);
		}
		paneID = resolved;
		let isNewPane = this.navigation.value !== paneID;
		if (action) {
			this._pendingAction = action;
		}
		this.navigation.value = paneID;
		if (isNewPane) {
			await this.waitForPaneSelect();
		}
		if (scrollTo) {
			let elem = this.panes.get(paneID)?.container.querySelector(scrollTo);
			if (elem) {
				elem.scrollIntoView({ block: 'start' });
			}
		}
		// If the pane is already loaded, it won't call consumePendingAction()
		// again from init(), so dispatch an event
		if (action && !isNewPane) {
			let container = this.panes.get(paneID)?.container;
			if (container) {
				container.dispatchEvent(new Event('action'));
			}
		}
	},

	consumePendingAction: function () {
		let action = this._pendingAction;
		this._pendingAction = null;
		return action;
	},

	openHelpLink: function () {
		let helpURL = this.panes.get(this.navigation.value)?.helpURL;
		if (helpURL) {
			Zotero.launchURL(helpURL);
		}
	},

	/**
	 * Get the scope object for a pane by its ID.
	 * A pane's scope contains the top-level variables defined by its scripts.
	 *
	 * @param {string} paneID
	 * @returns {Cu.Sandbox | null}
	 */
	getScope(paneID) {
		return this.panes.get(paneID)?.scope ?? null;
	},

	async _handleNavigationMouseOver(event) {
		if (event.target.tagName === 'richlistitem') {
			await this._loadPane(event.target.value);
		}
	},

	async _handleNavigationSelect() {
		// A fast click can fire `select` while the list still reports the previous
		// pane as its value; reading it after the widget settles avoids showing the
		// old pane and then leaving it there ("click Cite, view does not change").
		await Zotero.Promise.delay();
		let paneID = this.navigation.value;
		try {
			if (paneID) {
				let pane = this.panes.get(paneID);
				this.searchField.value = '';
				await this._search('');
			
				await this._loadPane(paneID);
				if (this.navigation.value !== paneID) {
					// User navigated away from this pane while it was loading
					return;
				}
			
				await this._showPane(paneID);
				this.content.scrollTop = 0;

				this._paneSelectDeferred.resolve(pane);
				this._paneSelectDeferred = Zotero.Promise.defer();

				for (let child of this.content.children) {
					if (child !== this.helpContainer && child !== pane.container) {
						child.hidden = true;
					}
				}
				for (let navItem of this.navigation.children) {
					navItem.setAttribute('data-parent-selected', pane.parent && navItem.value === pane.parent);
				}

				this.helpContainer.hidden = !pane.helpURL;
				document.getElementById('prefs-subpane-back-button').hidden = !pane.parent;

				if (!pane.parent) {
					Zotero.Prefs.set('lastSelectedPrefPane', paneID);
				}
			}
			else {
				for (let navItem of this.navigation.children) {
					navItem.setAttribute('data-parent-selected', false);
				}
			
				this.helpContainer.hidden = true;
				document.getElementById('prefs-subpane-back-button').hidden = true;
			}
		}
		catch (e) {
			// A pane that throws while being shown must not leave two panes visible
			// with the selection on one of them.
			Zotero.logError(e);
		}
	},

	/**
	 * Add a pane to the left navigation sidebar. The pane source (`src`) is
	 * loaded as a fragment, not a full document.
	 *
	 * @param {Object} options
	 * @param {String} options.id Must be unique
	 * @param {String} [options.pluginID] ID of the plugin that registered the pane
	 * @param {String} [options.parent] ID of parent pane (if provided, pane is hidden from the sidebar)
	 * @param {String} [options.label] A DTD/.properties key (optional for panes with parents)
	 * @param {String} [options.rawLabel] A raw string to use as the label if options.label is not provided
	 * @param {String} [options.image] URI of an icon (displayed in the navigation sidebar)
	 * @param {String} options.src URI of an XHTML fragment
	 * @param {String[]} [options.scripts] Array of URIs of scripts to load along with the pane
	 * @param {String[]} [options.stylesheets] Array of URIs of CSS stylesheets to load along with the pane
	 * @param {Boolean} [options.defaultXUL] If true, parse the markup at `src` as XUL instead of XHTML:
	 * 		whitespace-only text nodes are ignored, XUL is the default namespace, and HTML tags are
	 * 		namespaced under `html:`. Default behavior is the opposite: whitespace nodes are preserved,
	 * 		HTML is the default namespace, and XUL tags are under `xul:`.
	 * @param {String} [options.helpURL] If provided, a help button will be displayed under the pane
	 * 		and the provided URL will open when it is clicked
	 */
	_addPane(options) {
		let { id, parent, label, rawLabel, l10nId, image } = options;

		let listItem = document.createXULElement('richlistitem');
		listItem.value = id;

		if (image) {
			let imageElem = document.createXULElement('image');
			imageElem.src = image;
			listItem.append(imageElem);
		}

		// We still add a hidden richlistitem even if this is a subpane,
		// so we can invisibly select it and prevent richlistbox from selecting
		// its first visible child on focus (which would hide the visible subpane)
		if (parent) {
			listItem.hidden = true;
		}
		else {
			let labelElem = document.createXULElement('label');
			if (!rawLabel) {
				if (Zotero.Intl.strings.hasOwnProperty(label)) {
					rawLabel = Zotero.Intl.strings[label];
				}
				else {
					rawLabel = Zotero.getString(label);
				}
			}
			labelElem.value = rawLabel;
			if (l10nId) {
				// Resolve the app-owned string directly. A XUL label renders its
				// value property, and DOM translation would leave that empty.
				document.l10n.formatValue(l10nId).then(value => {
					labelElem.value = value || rawLabel;
				}).catch(e => {
					Zotero.logError(e);
					labelElem.value = rawLabel;
				});
			}
			listItem.append(labelElem);
		}

		this.navigation.append(listItem);

		let container = document.createElement('div');
		container.classList.add('pane-container');
		container.hidden = true;
		this.helpContainer.before(container);

		this.panes.set(id, {
			...options,
			rawLabel,
			loaded: false,
			container,
		});
	},

	/**
	 * Load a pane if not already loaded.
	 *
	 * @param {String} id
	 * @return {Promise<void>}
	 */
	async _loadPane(id) {
		let pane = this.panes.get(id);
		if (pane.loaded) {
			return;
		}
		if (pane.loadPromise) {
			await pane.loadPromise;
			return;
		}
		
		let rest = async () => {
			// Hack - make sure the following code does not run synchronously so we can set loadPromise immediately
			await Zotero.Promise.delay();
			
			if (pane.scripts) {
				pane.scope = new Cu.Sandbox(window, {
					sandboxPrototype: window,
					sandboxName: pane.rawLabel || pane.id,
					sameZoneAs: window,
				});
				for (let script of pane.scripts) {
					Services.scriptloader.loadSubScript(script, pane.scope);
				}
			}
			if (pane.stylesheets) {
				for (let stylesheet of pane.stylesheets) {
					document.insertBefore(
						document.createProcessingInstruction('xml-stylesheet', `href="${stylesheet}"`),
						document.firstChild
					);
				}
			}
			let markup = Zotero.File.getContentsFromURL(pane.src);
			let dtdFiles = [
				'chrome://zotero/locale/zotero.dtd',
				'chrome://zotero/locale/preferences.dtd',
			];
			let contentFragment = pane.defaultXUL
				? MozXULElement.parseXULToFragment(markup, dtdFiles)
				: this._parseXHTMLToFragment(markup, dtdFiles);
			contentFragment = document.importNode(contentFragment, true);

			this._initImportedNodesPreInsert(contentFragment);
			
			let heading = document.createElement('h1');
			heading.textContent = pane.rawLabel;
			heading.setAttribute('data-pane-heading', 'true');
			pane.container.append(contentFragment);
			let paneRoot = pane.container.querySelector('#' + pane.id);
			if (pane.container.querySelector('.main-section')) {
				pane.container.querySelector('.main-section').prepend(heading);
			}
			else if (paneRoot) {
				paneRoot.prepend(heading);
			}
			else {
				pane.container.prepend(heading);
			}

			this._renderCatalogSections(pane.id, pane.container);

			await document.l10n.ready;
			try {
				await document.l10n.translateFragment(pane.container);
			}
			catch (e) {
				// Some element had invalid l10n attributes, but elements with valid l10n attributes were
				// translated successfully, so no need to treat this as fatal
				// The error will be undefined for some reason, so make our own
				Zotero.logError(new Error(`document.l10n.translateFragment() failed -- invalid data-l10n-id in pane '${pane.id}'?`));
			}
			await this._initImportedNodesPostInsert(pane.container);

			pane.loaded = true;
		};
		pane.loadPromise = rest();
		await pane.loadPromise;
	},

	/**
	 * Apply a localization key to a XUL attribute, preferring the legacy
	 * string table and falling back to Fluent. Shared by generated sections and
	 * catalog sections so both resolve text the same way while P6 migrates them.
	 */
	_applyCatalogConditions(root) {
		for (let element of root.querySelectorAll('[data-condition]')) {
			let name = element.getAttribute('data-condition');
			let condition = CATALOG_CONDITIONS[name];
			if (!condition) {
				throw new Error('Unknown catalog condition: ' + name);
			}
			element.hidden = !condition();
		}
		for (let element of root.querySelectorAll('[data-disabled-when]')) {
			let name = element.getAttribute('data-disabled-when');
			let condition = CATALOG_CONDITIONS[name];
			if (!condition) {
				throw new Error('Unknown catalog condition: ' + name);
			}
			element.disabled = !!condition();
		}
	},

	_refreshLocalAPI(groupbox) {
		if (!groupbox) return;
		this._applyCatalogConditions(groupbox);
		let button = groupbox.querySelector('#local-api-clear');
		if (!button) return;
		Zotero.Server.LocalAPI.getAuthorizationCount().then(count => {
			button.disabled = count === 0;
		});
	},

	_applyText(element, key) {
		let text = null;
		try {
			text = Zotero.getString(key);
		}
		catch (e) {
			// Fluent-only messages have no value to fetch this way.
		}
		if (text && text !== key) {
			element.textContent = text;
		}
		else {
			element.setAttribute('data-l10n-id', key);
		}
	},

	_applyLabel(element, key, attribute = 'label') {
		let text = null;
		try {
			text = Zotero.getString(key);
		}
		catch (e) {
			// Attribute-only Fluent messages have no value to fetch this way.
		}
		if (text && text !== key) {
			element.setAttribute(attribute, text);
			return;
		}
		element.setAttribute('data-l10n-id', key);
		element.setAttribute('data-l10n-attrs', attribute);
	},

	/**
	 * Render the settings catalog's sections for a pane. The catalog is data: a
	 * section that moves to another pane is mounted there with no markup move.
	 * Only the item kinds the pilot needs are supported; anything else throws
	 * rather than rendering half a section.
	 */
	_renderCatalogSections(paneId, container) {
		let sections = Zotero.PreferencePanes.sections
			.filter(section => section.paneId === paneId)
			.sort((a, b) => (a.order || 0) - (b.order || 0));
		for (let section of sections) {
			let groupbox = document.createXULElement('groupbox');
			groupbox.id = section.id;
			groupbox.classList.add('main-section');
			groupbox.setAttribute('data-catalog-section', 'true');
			let heading = document.createXULElement('label');
			let h2 = document.createElementNS('http://www.w3.org/1999/xhtml', 'h2');
			h2.id = section.id + '-title';
			this._applyText(h2, section.titleKey);
			heading.append(h2);
			groupbox.append(heading);
			groupbox.setAttribute('aria-labelledby', h2.id);
			let aliases = [
				...(section.searchAliases || []),
				...(section.items || []).flatMap(item => item.searchAliases || []),
			];
			if (aliases.length) {
				groupbox.setAttribute('data-search-strings-raw', aliases.join(','));
			}
			if (section.descriptionKey) {
				let description = document.createXULElement('description');
				this._applyText(description, section.descriptionKey);
				groupbox.append(description);
			}

			if (section.component) {
				let factory = CATALOG_COMPONENTS[section.component];
				if (!factory) {
					throw new Error('Unknown catalog component: ' + section.component);
				}
				factory(groupbox);
			}

			for (let item of section.items || []) {
				let element;
				if (item.kind === 'text') {
					element = document.createXULElement('description');
					this._applyText(element, item.textKey);
				}
				else if (item.kind === 'display') {
					element = document.createXULElement('label');
					element.setAttribute('data-l10n-id', item.labelKey);
					if (item.value === 'server-url') {
						let code = document.createElementNS(
							'http://www.w3.org/1999/xhtml', 'code'
						);
						code.setAttribute('data-l10n-name', 'url');
						code.classList.add('local-api-url');
						element.append(code);
					}
				}
				else if (item.kind === 'action') {
					element = document.createXULElement('button');
					element.id = item.id;
					this._applyLabel(element, item.labelKey);
					let action = CATALOG_ACTIONS[item.command];
					if (!action) {
						throw new Error('Unknown catalog action: ' + item.command);
					}
					element.addEventListener('command', action);
				}
				else if (item.kind === 'setting' && item.control === 'checkbox') {
					element = document.createXULElement('checkbox');
					element.id = item.id;
					element.setAttribute('preference', item.pref);
					element.setAttribute('native', 'true');
					this._applyLabel(element, item.labelKey);
					if (item.disabledWhen) {
						element.setAttribute('data-disabled-when', item.disabledWhen);
					}
				}
				else if (item.kind === 'setting' && item.control === 'number') {
					element = document.createXULElement('hbox');
					element.setAttribute('align', 'center');
					let before = document.createXULElement('label');
					this._applyLabel(before, item.beforeKey, 'value');
					let input = document.createElementNS(
						'http://www.w3.org/1999/xhtml', 'input'
					);
					input.type = 'text';
					input.id = item.id;
					input.size = String(item.size || 4);
					input.setAttribute('preference', item.pref);
					let after = document.createXULElement('label');
					this._applyLabel(after, item.afterKey, 'value');
					element.append(before, input, after);
				}
				else if (item.kind === 'setting' && item.control === 'radio') {
					element = document.createXULElement('radiogroup');
					element.id = item.id;
					element.setAttribute('native', 'true');
					if (item.pref) {
						element.setAttribute('preference', item.pref);
					}
					for (let option of item.options) {
						let radio = document.createXULElement('radio');
						radio.setAttribute('value', option.value);
						this._applyLabel(radio, option.labelKey);
						element.append(radio);
					}
					if (item.change) {
						let change = CATALOG_ACTIONS[item.change];
						if (!change) {
							throw new Error('Unknown catalog action: ' + item.change);
						}
						element.addEventListener('command', () => change(element.value));
					}
				}
				else {
					throw new Error(
						`Unsupported catalog item ${item.id}: ${item.kind}/${item.control}`
					);
				}
				if (!element.id && !(item.kind === 'setting' && item.control === 'number')) {
					element.id = item.id;
				}
				if (item.condition) {
					element.setAttribute('data-condition', item.condition);
				}
				groupbox.append(element);
			}
			// Place inside the pane document, not beside it. `before`/`after`
			// are transition anchors to hand-written content; they disappear
			// once a pane is fully catalog-owned.
			let root = container.querySelector('#' + section.paneId)
				|| container.firstElementChild
				|| container;
			let anchor = section.before && root.querySelector(section.before);
			if (!anchor && section.after) {
				anchor = root.querySelector(section.after);
			}
			// An anchor may be nested; place relative to its top-level ancestor.
			while (anchor && anchor.parentNode && anchor.parentNode !== root) {
				anchor = anchor.parentNode;
			}
			if (anchor && anchor.parentNode === root) {
				if (section.before) {
					anchor.parentNode.insertBefore(groupbox, anchor);
				}
				else {
					anchor.parentNode.insertBefore(groupbox, anchor.nextSibling);
				}
			}
			else {
				// No transition anchor: keep catalog sections ahead of whatever
				// hand-written content remains, in catalog order.
				let handWritten = [...root.children].find(
					child => !child.hasAttribute('data-catalog-section')
						&& !child.hasAttribute('data-pane-heading')
				);
				if (handWritten) {
					root.insertBefore(groupbox, handWritten);
				}
				else {
					root.append(groupbox);
				}
			}

			// Run the initializer after the section is in the document, so it can
			// use document.getElementById() as pane modules do.
			if (section.init) {
				let init = CATALOG_INITIALIZERS[section.init];
				if (!init) {
					throw new Error('Unknown catalog initializer: ' + section.init);
				}
				init(groupbox);
			}
		}
	},

	_showPane(id) {
		let pane = this.panes.get(id);
		if (!pane.loaded) {
			throw new Error(`Pane '${id}' not loaded`);
		}
		pane.container.hidden = false;
		for (let child of pane.container.children) {
			let event = new Event('showing');
			child.dispatchEvent(event);
		}
	},
	
	_parseXHTMLToFragment(str, entities = []) {
		// Adapted from MozXULElement.parseXULToFragment

		/* eslint-disable indent */
		let parser = new DOMParser();
		parser.forceEnableXULXBL();
		let doc = parser.parseFromSafeString(
			`
${entities.length
		? `<!DOCTYPE bindings [ ${entities.reduce((preamble, url, index) => {
				return preamble + `<!ENTITY % _dtd-${index} SYSTEM "${url}"> %_dtd-${index}; `;
			}, '')}]>`
		: ""}
<div xmlns="http://www.w3.org/1999/xhtml"
		xmlns:xul="http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul">
${str}
</div>`, "application/xml");
		/* eslint-enable indent */

		if (doc.documentElement.localName === 'parsererror') {
			throw new Error('not well-formed XHTML');
		}

		// We use a range here so that we don't access the inner DOM elements from
		// JavaScript before they are imported and inserted into a document.
		let range = doc.createRange();
		range.selectNodeContents(doc.querySelector('div'));
		return range.extractContents();
	},

	/**
	 * To be called before insertion into the document tree:
	 * Move all processing instructions (XML <?...?>) found in the imported fragment into the document root
	 * so that they actually have an effect. This essentially "activates" <?xml-stylesheet?> nodes.
	 *
	 * @param {DocumentFragment} fragment
	 * @private
	 */
	_initImportedNodesPreInsert(fragment) {
		let processingInstrWalker = document.createTreeWalker(fragment, NodeFilter.SHOW_PROCESSING_INSTRUCTION);
		let processingInstr = processingInstrWalker.currentNode;
		while (processingInstr) {
			document.insertBefore(
				document.createProcessingInstruction(processingInstr.target, processingInstr.data),
				document.firstChild
			);
			if (processingInstr.parentNode) {
				processingInstr.parentNode.removeChild(processingInstr);
			}
			processingInstr = processingInstrWalker.nextNode();
		}
	},

	_useChecked(elem) {
		return (elem instanceof HTMLInputElement && elem.type == 'checkbox')
			|| elem.tagName == 'checkbox';
	},

	_syncFromPref(elem, preference, force = false) {
		let value = Zotero.Prefs.get(preference, true);
		if (this._useChecked(elem)) {
			value = !!value;
			if (!force && elem.checked === value) {
				return;
			}
			elem.checked = value;
		}
		else {
			value = String(value);
			if (!force && elem.value === value) {
				return;
			}
			elem.value = value;
		}
		elem.dispatchEvent(new Event('syncfrompreference'));
	},

	_syncToPrefOnModify(elem, preference) {
		let value;
		if (this._useChecked(elem)) {
			value = elem.checked;
		}
		else {
			value = elem.value;
		}
		elem.dispatchEvent(new Event('beforesynctopreference'));
		Zotero.Prefs.set(preference, value, true);
		elem.dispatchEvent(new Event('synctopreference'));
	},

	/**
	 * To be called after insertion into the document tree:
	 * Activates `preference` attributes and inline oncommand handlers and dispatches a load event at the end.
	 *
	 * @param {Element} container
	 * @private
	 */
	async _initImportedNodesPostInsert(container) {
		let attachToPreference = (elem) => {
			if (this._observerSymbols.has(elem)) {
				return Promise.resolve();
			}
			
			let preference = elem.getAttribute('preference');
			try {
				if (container.querySelector('preferences > preference#' + preference)) {
					Zotero.warn('<preference> is deprecated -- `preference` attribute values '
						+ 'should be full preference keys, not <preference> IDs');
					preference = container.querySelector('preferences > preference#' + preference)
						.getAttribute('name');
					elem.setAttribute('preference', preference);
				}
				else if (!preference.includes('.')) {
					Zotero.warn('`preference` attribute value `' + preference + '` looks like a <preference> ID, '
						+ 'although no element with that ID exists. Its value should be a preference key.');
				}
			}
			catch (e) {
				// Ignore
			}

			let symbol = Zotero.Prefs.registerObserver(
				preference,
				() => this._syncFromPref(elem, preference),
				true
			);
			this._observerSymbols.set(elem, symbol);
			
			if (elem.tagName === 'menulist') {
				// Set up an observer to resync if this menulist has items added later
				// (If we set elem.value before the corresponding item is added, the label won't be updated when it
				//  does get added, unless we do this)
				let mutationObserver = new MutationObserver((mutations) => {
					let value = Zotero.Prefs.get(preference, true);
					for (let mutation of mutations) {
						for (let node of mutation.addedNodes) {
							if (node.tagName === 'menuitem' && node.value === value) {
								Zotero.debug(`Preferences: menulist attached to ${preference} has new item matching current pref value '${value}'`);
								// Set selectedItem so the menulist updates its label, icon, and description
								// The selectedItem setter fires select and ValueChange, but we don't listen to either
								// of those events
								elem.selectedItem = node;
								return;
							}
						}
					}
				});
				mutationObserver.observe(elem, {
					childList: true,
					subtree: true
				});
				this._mutationObservers.set(elem, mutationObserver);
			}

			let syncToPref = () => this._syncToPrefOnModify(elem, preference);
			elem.addEventListener('command', syncToPref);
			elem.addEventListener('input', syncToPref);
			elem.addEventListener('change', syncToPref);

			// Set timeout before populating the value so the pane can add listeners first
			return new Promise(resolve => setTimeout(() => {
				this._syncFromPref(elem, preference, true);
				resolve();
			}));
		};
		
		let detachFromPreference = (elem) => {
			if (this._observerSymbols.has(elem)) {
				Zotero.Prefs.unregisterObserver(this._observerSymbols.get(elem));
				this._observerSymbols.delete(elem);
			}
			if (this._mutationObservers.has(elem)) {
				this._mutationObservers.get(elem).disconnect();
				this._mutationObservers.delete(elem);
			}
		};

		let awaitBeforeShowing = [];

		// Activate `preference` attributes
		// Do not await anything between here and the 'load' event dispatch below! That would cause 'syncfrompreference'
		// events to be fired before 'load'!
		for (let elem of container.querySelectorAll('[preference]')) {
			awaitBeforeShowing.push(attachToPreference(elem));
		}
		
		new MutationObserver((mutations) => {
			for (let mutation of mutations) {
				if (mutation.type == 'attributes') {
					let target = mutation.target;
					detachFromPreference(target);
					if (target.hasAttribute('preference')) {
						// Don't bother awaiting these
						attachToPreference(target);
					}
				}
				else if (mutation.type == 'childList') {
					for (let node of mutation.removedNodes) {
						detachFromPreference(node);
						if (node.nodeType == Node.ELEMENT_NODE) {
							for (let subElem of node.querySelectorAll('[preference]')) {
								detachFromPreference(subElem);
							}
						}
					}
					for (let node of mutation.addedNodes) {
						if (node.nodeType == Node.ELEMENT_NODE) {
							if (node.hasAttribute('preference')) {
								attachToPreference(node);
							}
							for (let subElem of node.querySelectorAll('[preference]')) {
								attachToPreference(subElem);
							}
						}
					}
				}
			}
		}).observe(container, {
			childList: true,
			subtree: true,
			attributeFilter: ['preference']
		});

		for (let child of container.children) {
			let event = new Event('load');
			event.waitUntil = (promise) => {
				awaitBeforeShowing.push(promise);
			};
			child.dispatchEvent(event);
		}

		await Promise.allSettled(awaitBeforeShowing);

		// If this is the first pane to be loaded, notify anyone waiting
		// (for tests)
		this._firstPaneLoadDeferred.resolve();
	},

	/**
	 * If term is falsy, clear the current search and show the first pane.
	 * If term is truthy, execute a search:
	 *   - Deselect the selected section
	 *   - Show all preferences from all sections
	 *   - Hide those not matching the search term (by full text and data-search-strings[-raw])
	 *   - Highlight full-text matches and show tooltips by search string matches
	 *
	 * @param {String} [term]
	 */
	_search: Zotero.Utilities.Internal.serial(async function (term) {
		// Initial housekeeping:

		// Clear existing highlights
		this._getSearchSelection().removeAllRanges();

		// Remove existing tooltips
		// Need to convert to array before iterating so elements being removed from the
		// live collection doesn't mess with the iteration
		for (let oldTooltipParent of [...this.content.getElementsByClassName('search-tooltip-parent')]) {
			oldTooltipParent.replaceWith(oldTooltipParent.firstElementChild);
		}

		// Show hidden sections
		for (let hidden of [...this.content.getElementsByClassName('hidden-by-search')]) {
			hidden.classList.remove('hidden-by-search');
			hidden.ariaHidden = false;
		}

		// Hide help button by default - _handleNavigationSelect() will show it when appropriate
		this.helpContainer.hidden = true;

		if (!term) {
			if (this.navigation.selectedIndex == -1) {
				this.navigation.selectedIndex = 0;
			}
			return;
		}

		// Clear pane selection
		this.navigation.clearSelection();
		
		// Don't show help button when searching
		this.helpContainer.hidden = true;

		// Make sure all panes are loaded into the DOM and show top-level ones
		for (let [id, pane] of this.panes) {
			if (pane.parent) {
				pane.container.hidden = true;
			}
			else {
				await this._loadPane(id);
				await this._showPane(id);
			}
		}

		// Replace <label value="abc"/> with <label>abc</label>
		// This renders exactly the same and enables highlighting using ranges
		for (let label of document.getElementsByTagNameNS('http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul', 'label')) {
			if (label.getAttribute('value') && !label.textContent) {
				label.textContent = label.getAttribute('value');
				label.removeAttribute('value');
			}
		}

		// Clean the search term but keep the original -
		//displaying with diacritics removed is confusing
		let termForDisplay = Zotero.Utilities.trimInternal(term).toLowerCase();
		term = this._normalizeSearch(term);

		let scrolled = false;
		for (let paneContainer of this.content.querySelectorAll(':scope > .pane-container')) {
			let roots = paneContainer.children;
			while (roots.length === 1 && roots[0].childElementCount) {
				roots = roots[0].children;
			}
			for (let root of roots) {
				let matches = await this._findNodesMatching(root, term);
				if (matches.length) {
					let touchedTabPanels = new Set();
					for (let node of matches) {
						if (node.nodeType === Node.TEXT_NODE) {
							// For text nodes, add a native highlight on the matched range
							let value = node.nodeValue.toLowerCase();
							let index = value.indexOf(term);
							if (index == -1) continue; // Should not happen

							let range = document.createRange();
							range.setStart(node, index);
							range.setEnd(node, index + term.length);
							this._getSearchSelection().addRange(range);
							
							if (!scrolled) {
								node.parentElement?.scrollIntoView({ block: 'center' });
								scrolled = true;
							}
						}
						else if (node.nodeType == Node.ELEMENT_NODE) {
							// For element nodes, wrap the element and add a tooltip
							// (So please don't use .parentElement etc. in event listeners)

							// Structure:
							// hbox.search-tooltip-parent
							//   | <node>
							//   | span.search-tooltip
							//       | span
							//           | <termForDisplay>
							let tooltipParent = document.createXULElement('hbox');
							tooltipParent.className = 'search-tooltip-parent';
							node.replaceWith(tooltipParent);
							let tooltip = document.createElement('span');
							tooltip.className = 'search-tooltip';
							let tooltipText = document.createElement('span');
							tooltipText.append(termForDisplay);
							tooltip.append(tooltipText);
							tooltipParent.append(node, tooltip);

							// https://searchfox.org/mozilla-central/rev/703391c381f92a73d9a938cbe0d33ca64d94583b/browser/components/preferences/findInPage.js#689-691
							let tooltipRect = tooltip.getBoundingClientRect();
							tooltip.style.left = `calc(50% - ${tooltipRect.width / 2}px)`;
							
							if (!scrolled) {
								node.scrollIntoView({ block: 'center' });
								scrolled = true;
							}
						}

						let tabPanel = this._closest(node, 'tabpanels > tabpanel');
						let tabPanels = tabPanel?.parentElement;
						if (tabPanels && !touchedTabPanels.has(tabPanels)) {
							let tab = tabPanels.getRelatedElement(tabPanel);
							if (tab.control) {
								tab.control.selectedItem = tab;
								touchedTabPanels.add(tabPanels);
							}
						}
					}
				}
				else {
					root.classList.add('hidden-by-search');
					root.ariaHidden = true;
				}
			}
			if (Array.from(roots).every(root => root.classList.contains('hidden-by-search'))) {
				paneContainer.classList.add('hidden-by-search');
				paneContainer.ariaHidden = true;
			}
		}
	}),

	/**
	 * Search for the given term (case-insensitive) in the tree.
	 *
	 * @param {Element} root
	 * @param {String} term Must be normalized (normalizeSearch())
	 * @return {Promise<Node[]>}
	 */
	async _findNodesMatching(root, term) {
		const EXCLUDE_SELECTOR = 'input, [hidden], [no-highlight]';

		let matched = new Set();
		let treeWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		let currentNode;
		while ((currentNode = treeWalker.nextNode())) {
			if (this._closest(currentNode, EXCLUDE_SELECTOR)
					|| !currentNode.nodeValue
					|| currentNode.length < term.length) {
				continue;
			}
			if (this._normalizeSearch(currentNode.nodeValue).includes(term)) {
				let unhighlightableParent = this._closest(currentNode, 'menulist');
				if (unhighlightableParent) {
					matched.add(unhighlightableParent);
				}
				else {
					matched.add(currentNode);
				}
			}
		}

		for (let elem of root.querySelectorAll('[data-search-strings-raw], [data-search-strings]')) {
			if (elem.closest(EXCLUDE_SELECTOR)) {
				continue;
			}

			let strings = [];
			if (elem.hasAttribute('data-search-strings-parsed')) {
				strings = JSON.parse(elem.getAttribute('data-search-strings-parsed'));
			}
			else {
				if (elem.hasAttribute('data-search-strings-raw')) {
					let rawStrings = elem.getAttribute('data-search-strings-raw')
						.split(',')
						.map(this._normalizeSearch)
						.filter(Boolean);
					strings.push(...rawStrings);
				}

				if (elem.hasAttribute('data-search-strings')) {
					let stringKeys = elem.getAttribute('data-search-strings')
						.split(',')
						.map(s => s.trim())
						.filter(Boolean);
					// Get strings from Fluent
					let localizedStrings = await document.l10n.formatMessages(stringKeys);
					localizedStrings = localizedStrings.flatMap((message, i) => {
						// If we got something from Fluent, use the value and relevant attributes
						if (message) {
							let attributeValues = (message.attributes ?? [])
								.filter(attr => attr.name === 'title' || attr.name === 'label')
								.map(attr => attr.value);
							return [message.value, ...attributeValues];
						}

						// If we didn't, try strings from DTDs and properties
						let key = stringKeys[i];
						if (Zotero.Intl.strings.hasOwnProperty(key)) {
							return [Zotero.Intl.strings[key]];
						}
						try {
							return [Zotero.getString(key)];
						}
						catch (e) {
							// Don't let one missing string abort the entire search
							Zotero.logError(e);
							return [];
						}
					}).filter(Boolean)
						.map(this._normalizeSearch)
						.filter(Boolean);
					strings.push(...localizedStrings);
				}

				elem.setAttribute('data-search-strings-parsed', JSON.stringify(strings));
			}

			if (strings.some(s => s.includes(term))) {
				matched.add(elem);
			}
		}

		return [...matched];
	},

	/**
	 * @param {String} s
	 * @return {String}
	 */
	_normalizeSearch(s) {
		return Zotero.Utilities.removeDiacritics(
			Zotero.Utilities.trimInternal(s).toLowerCase(),
			true);
	},

	/**
	 * @return {Selection}
	 */
	_getSearchSelection() {
		// https://searchfox.org/mozilla-central/rev/703391c381f92a73d9a938cbe0d33ca64d94583b/browser/components/preferences/findInPage.js#226-239
		let controller = window.docShell
			.QueryInterface(Ci.nsIInterfaceRequestor)
			.getInterface(Ci.nsISelectionDisplay)
			.QueryInterface(Ci.nsISelectionController);
		let selection = controller.getSelection(
			Ci.nsISelectionController.SELECTION_FIND
		);
		selection.setColors('currentColor', '#ffe900', 'currentColor', '#003eaa');
		return selection;
	},

	/**
	 * Like {@link Element#closest} for all nodes.
	 *
	 * @param {Node} node
	 * @param {String} selector
	 * @return {Element | null}
	 */
	_closest(node, selector) {
		while (node && node.nodeType != Node.ELEMENT_NODE) {
			node = node.parentNode;
		}
		return node?.closest(selector);
	},
	
	/**
	 * @deprecated Use {@link Zotero.launchURL}
	 */
	openURL: function (url) {
		Zotero.warn("Zotero_Preferences.openURL() is deprecated -- use Zotero.launchURL()");
		Zotero.launchURL(url);
	}
};

Zotero_Preferences.DataDirectory = {
async migrateDataDirectory() {
		var currentDir = Zotero.DataDirectory.dir;
		var defaultDir = Zotero.DataDirectory.defaultDir;
		if (currentDir == defaultDir) {
			Zotero.debug("Already using default directory");
			return;
		}
		
		var ps = Services.prompt;
		
		// If there's a migration marker, point data directory back to the current location and remove
		// it to trigger the migration again
		var marker = PathUtils.join(defaultDir, Zotero.DataDirectory.MIGRATION_MARKER);
		if (await IOUtils.exists(marker)) {
			Zotero.Prefs.clear('dataDir');
			Zotero.Prefs.clear('useDataDir');
			await IOUtils.remove(marker);
			try {
				await IOUtils.remove(PathUtils.join(defaultDir, '.DS_Store'));
			}
			catch (e) {}
		}
		
		// ~/Zotero exists and is non-empty
		if (((await IOUtils.exists(defaultDir))) && !((await Zotero.File.directoryIsEmpty(defaultDir)))) {
			let buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
				+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_CANCEL);
			let index = ps.confirmEx(
				window,
				Zotero.getString('general.error'),
				Zotero.getString('zotero.preferences.advanced.migrateDataDir.directoryExists1', defaultDir)
					+ "\n\n"
					+ Zotero.getString('zotero.preferences.advanced.migrateDataDir.directoryExists2'),
				buttonFlags,
				Zotero.getString('general.showDirectory'),
				null, null, null, {}
			);
			if (index == 0) {
				await Zotero.File.reveal(
					// Windows opens the directory, which might be confusing here, so open parent instead
					Zotero.isWin ? PathUtils.parent(defaultDir) : defaultDir
				);
			}
			return;
		}
		
		var additionalText = '';
		if (Zotero.isWin) {
			try {
				let numItems = await Zotero.DB.valueQueryAsync(
					"SELECT COUNT(*) FROM itemAttachments WHERE linkMode IN (?, ?)",
					[Zotero.Attachments.LINK_MODE_IMPORTED_FILE, Zotero.Attachments.LINK_MODE_IMPORTED_URL]
				);
				if (numItems > 100) {
					additionalText = '\n\n' + Zotero.getString(
						'zotero.preferences.advanced.migrateDataDir.manualMigration',
						[Zotero.appName, defaultDir, ZOTERO_CONFIG.CLIENT_NAME]
					);
				}
			}
			catch (e) {
				Zotero.logError(e);
			}
		}
		
		// Prompt to restart
		var buttonFlags = (ps.BUTTON_POS_0) * (ps.BUTTON_TITLE_IS_STRING)
					+ (ps.BUTTON_POS_1) * (ps.BUTTON_TITLE_CANCEL);
		var index = ps.confirmEx(window,
			Zotero.getString('zotero.preferences.advanced.migrateDataDir.title'),
			Zotero.getString(
				'zotero.preferences.advanced.migrateDataDir.directoryWillBeMoved',
				[ZOTERO_CONFIG.CLIENT_NAME, defaultDir]
			) + '\n\n'
			+ Zotero.getString(
				'zotero.preferences.advanced.migrateDataDir.appMustBeRestarted', Zotero.appName
			) + additionalText,
			buttonFlags,
			Zotero.getString('general.continue'),
			null, null, null, {}
		);
		
		if (index == 0) {
			await Zotero.DataDirectory.markForMigration(currentDir);
			Zotero.Utilities.Internal.quitZotero(true);
		}
	},
	
	
onDataDirLoad() {
		var currentDir = Zotero.DataDirectory.dir;
		
		if (Zotero.forceDataDir) {
			document.getElementById('command-line-data-dir-path').textContent = currentDir;
			document.getElementById('command-line-data-dir').hidden = false;
		}
		
		document.getElementById('migrate-data-dir').setAttribute(
			'hidden', !Zotero.DataDirectory.canMigrate()
		);

		let changeDataDir = document.getElementById("change-data-dir");
		changeDataDir.hidden = this._usingDefaultDataDir();

		let customDataDir = document.getElementById("custom-data-dir");
		customDataDir.hidden = !this._usingDefaultDataDir();

		let revertToDefaultDir = document.getElementById("reset-data-dir");
		let revertToDefaultDirLabel = document.getElementById("default-data-dir");
		revertToDefaultDir.hidden = this._usingDefaultDataDir();
		revertToDefaultDirLabel.hidden = this._usingDefaultDataDir();
		document.l10n.setArgs(revertToDefaultDirLabel, { directory: Zotero.DataDirectory.defaultDir });
		this.setDataDirInput();
	},
	
	
async dataDirUpdate(isCustomSelection) {
		if (!isCustomSelection && this._usingDefaultDataDir()) return;
		
		// This call shows a filepicker if needed, forces a restart if required, and does nothing if
		// cancel was pressed or value hasn't changed
		await Zotero.DataDirectory.choose(true, !isCustomSelection);
	},
	
	
async setDataDirInput() {
		var filefield = document.getElementById('data-dir-path');
		var path = Zotero.Prefs.get('dataDir');
		if (path && (await IOUtils.exists(path))) {
			filefield.style.backgroundImage = 'url(moz-icon://' + Zotero.File.pathToFileURI(path) + '?size=16)';
			filefield.value = path;
		}
		else {
			filefield.value = '';
		}
	},
	
	
getDataDirPath() {
		// TEMP: lastDataDir can be removed once old persistent descriptors have been
		// converted, which they are in getZoteroDirectory() in 5.0
		var prefValue = Zotero.Prefs.get('lastDataDir') || Zotero.Prefs.get('dataDir');
		
		// Don't show path if the default
		if (prefValue == Zotero.DataDirectory.defaultDir) {
			return '';
		}
		
		return prefValue || '';
	},
	
	
_usingDefaultDataDir() {
		// Legacy profile directory location
		if (!Zotero.Prefs.get('useDataDir')) {
			return true;
		}
		
		var dataDir = Zotero.Prefs.get('lastDataDir') || Zotero.Prefs.get('dataDir');
		// Default home directory location
		if (dataDir == Zotero.DataDirectory.defaultDir) {
			return true;
		}
		
		return false;
	}
};
