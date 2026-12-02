/*
	***** BEGIN LICENSE BLOCK *****
	
	Copyright © 2018 Center for History and New Media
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
Zotero.Intl = new function () {
	let bundle;
	let collation;
	let intlProps;
	let pluralFormGet;
	let pluralFormNumForms;
	let ftl;

	// Get settings from language pack (extracted by zotero-build/locale/merge_mozilla_files)
	this.init = function () {
		var prevMatchOS = Zotero.Prefs.get('intl.locale.matchOS', true);
		var prevLocale = Zotero.Prefs.get('general.useragent.locale', true);
		
		if (prevMatchOS !== undefined || prevLocale !== undefined) {
			let restart = false;
			if (prevMatchOS === false && prevLocale) {
				try {
					Services.locale.requestedLocales = [prevLocale];
					restart = true;
				}
				catch (e) {
					// Don't panic if the value is not a valid locale code
				}
			}
			Zotero.Prefs.clear('intl.locale.matchOS', true);
			Zotero.Prefs.clear('general.useragent.locale', true);
			if (restart) {
				Zotero.Utilities.Internal.quitZotero(true);
				return;
			}
		}
		
		const { PluralForm } = ChromeUtils.importESModule("resource://zotero/PluralForm.mjs");

		// Exposed for tests
		this._bundle = bundle = Services.strings.createBundle('chrome://zotero/locale/zotero.properties');
		intlProps = Services.strings.createBundle('chrome://zotero/locale/mozilla/intl.properties');

		[pluralFormGet, pluralFormNumForms] = PluralForm.makeGetter(parseInt(getIntlProp('pluralRule', 1)));
		setOrClearIntlPref('intl.accept_languages', 'string');

		// Only the maintained set is shipped (D64). A requested locale outside it
		// falls back instead of loading a half-present translation.
		let available = Zotero.Locale && Zotero.Locale.availableLocales
			? Object.keys(Zotero.Locale.availableLocales)
			: Services.locale.availableLocales;
		Zotero.locale = Zotero.Utilities.Internal.resolveLocale(
			Services.locale.requestedLocale,
			available
		);

		// Also load the brand as appName
		Zotero.appName = Services.strings
			.createBundle('chrome://branding/locale/brand.properties')
			.GetStringFromName('brandShortName');
		
		// Set the locale direction to Zotero.dir
		Zotero.dir = Zotero.Locale.defaultScriptDirection(Zotero.locale);
		Zotero.rtl = (Zotero.dir === 'rtl');
		Zotero.arrowPreviousKey = Zotero.rtl ? 'ArrowRight' : 'ArrowLeft';
		Zotero.arrowNextKey = Zotero.rtl ? 'ArrowLeft' : 'ArrowRight';
		
		// Provide synchronous access to Fluent strings for getString()
		ftl = new Localization([
			'branding/brand.ftl',
			'zotero.ftl',
			'reader.ftl',
			'integration.ftl',
			'note-editor.ftl',
			'preferences.ftl',
			// More FTL files can be hardcoded here, or added later with
			// Zotero.ftl.addResourceIds(['...'])
		], true);
		Zotero.ftl = ftl;

		// App-owned strings are resolved explicitly, not added to the global
		// getString() fallback chain. That keeps CiteWell copy from shadowing
		// an upstream key by accident.
		let citewellFtl;
		try {
			citewellFtl = new Localization(['citewell.ftl'], true);
		}
		catch (e) {
			Zotero.logError(e);
		}
		Zotero.CiteWell = {
			setWindowTitle: function (win, name) {
				let title = this.getString(name);
				if (title) {
					win.document.documentElement.setAttribute("title", title);
				}
			},
			getString: function (name, fallbackName, params) {
				if (citewellFtl) {
					try {
						let ftlParams;
						if (params != undefined) {
							if (typeof params != 'object') {
								ftlParams = { arg1: params };
							}
							else if (Array.isArray(params)) {
								ftlParams = {};
								params.forEach((value, index) => {
									ftlParams['arg' + (index + 1)] = value;
								});
							}
							else {
								ftlParams = params;
							}
						}
						let value = ftlParams == undefined
							? citewellFtl.formatValueSync(name)
							: citewellFtl.formatValueSync(name, ftlParams);
						if (value) {
							return value;
						}
					}
					catch (e) {
						// Missing app-owned key: use the legacy string.
					}
				}
				if (fallbackName) {
					return Zotero.getString(fallbackName, params);
				}
				return null;
			}
		};
	};


	ChromeUtils.defineLazyGetter(this, 'strings', () => {
		const intlFiles = ['zotero.dtd', 'preferences.dtd', 'mozilla/editMenuOverlay.dtd'];

		let strings = [];
		let { documentElement: elem } = new DOMParser().parseFromString('<root></root>', 'application/xml');
		for (let intlFile of intlFiles) {
			let localeXML = Zotero.File.getContentsFromURL(`chrome://zotero/locale/${intlFile}`);
			let regexp = /<!ENTITY ([^\s]+)\s+"([^"]+)/g;
			let regexpResult;
			while ((regexpResult = regexp.exec(localeXML))) {
				let key = regexpResult[1];
				let value = regexpResult[2];
				// Resolve XML entities
				elem.innerHTML = value;
				value = elem.textContent;

				strings[key] = value;
			}
		}
		return strings;
	});


	/**
	 * Substitute legacy `%S` placeholders left in a Fluent message.
	 *
	 * Fluent messages with names like `arg1` do not interpolate a bare `%S`, and the
	 * legacy bundle is not consulted when a Fluent message exists. A handful of
	 * strings still use the old form, so fill them from the supplied params.
	 */
	function substituteLegacyParams(str, params) {
		if (params == undefined) {
			return str;
		}
		if (typeof params == 'object' && !Array.isArray(params)) {
			return str;
		}
		let values = Array.isArray(params) ? params : [params];
		let index = 0;
		str = str.replace(/%S/g, () => {
			if (index >= values.length) {
				return '%S';
			}
			return values[index++];
		});
		// Some Fluent messages still use the raw `{$arg1}` form, which
		// formatValueSync() leaves untouched
		return str.replace(/\{\s*\$arg(\d+)\s*\}/g, (match, number) => {
			let value = values[number - 1];
			return value === undefined ? match : value;
		});
	}
	
	
	/**
	 * @param {String} name
	 * @param {String[]} [params=[]] - Strings to substitute for placeholders
	 * @param {Number} [num] - Number (also appearing in `params`) to use when determining which plural
	 *     form of the string to use; localized strings should include all forms in the order specified
	 *     in https://developer.mozilla.org/en-US/docs/Mozilla/Localization/Localization_and_Plurals,
	 *     separated by semicolons
	 */
	this.getString = function (name, params, num) {
		try {
			var l10n;
			// Fluent first, for parameters too. FTL message ids cannot contain dots,
			// so a dotted legacy key is also tried with hyphens.
			let ftlParams = params;
			if (params != undefined && typeof params != 'object') {
				ftlParams = { arg1: params };
			}
			else if (Array.isArray(params)) {
				ftlParams = {};
				params.forEach((value, index) => {
					ftlParams['arg' + (index + 1)] = value;
				});
			}
			for (let ftlName of [name, name.replace(/\./g, '-')]) {
				try {
					let ftlString = ftlParams == undefined
						? ftl.formatValueSync(ftlName)
						: ftl.formatValueSync(ftlName, ftlParams);
					if (ftlString) {
						return substituteLegacyParams(ftlString, params);
					}
				}
				catch (e) {
					// Not a Fluent message; fall through to the legacy bundle.
				}
			}
			if (params != undefined) {
				if (typeof params != 'object') {
					params = [params];
				}
				l10n = bundle.formatStringFromName(name, params, params.length);
			}
			else {
				let ftlString = ftl.formatValueSync(name);
				if (ftlString) {
					return ftlString;
				}
				// TEMP: The this.strings check prevents "TypeError: this.strings is undefined"
				// from an early Zotero.getString() call, but I'm not sure why. this.strings is
				// set using defineLazyGetter, but lazy doesn't mean asynchronous...
				//
				// https://forums.zotero.org/discussion/117812/issue-with-installing-zotero-7
				else if (this.strings && this.strings[name]) {
					return this.strings[name];
				}
				else {
					l10n = bundle.GetStringFromName(name);
				}
			}
			if (num !== undefined) {
				let availableForms = l10n.split(/;/);
				// If not enough available forms, use last one -- PluralForm.get() uses first by
				// default, but it's more likely that a localizer will translate the two English
				// strings with some plural form as the second one, so we might as well use that
				if (availableForms.length < pluralFormNumForms()) {
					l10n = availableForms[availableForms.length - 1];
				}
				else {
					l10n = pluralFormGet(num, l10n);
				}
			}
		}
		catch (e){
			if (e.name == 'NS_ERROR_ILLEGAL_VALUE') {
				Zotero.debug(params, 1);
			}
			else if (e.name != 'NS_ERROR_FAILURE') {
				Zotero.logError(e);
			}
			let msg = 'Localized string not available for ' + name;
			if (Zotero.locale == 'en-US') {
				throw new Error(msg);
			}
			// In non-English locales, just return key if string is unavailable
			Zotero.debug(msg, 1);
			return name;
		}
		return substituteLegacyParams(l10n, params);
	};

	/**
	 * Get all strings with a specified prefix
	 *
	 * @param {String} prefix
	 * @return {Object}
	 */
	this.getPrefixedStrings = function (prefix) {
		let strings = [];
		let enumerator = bundle.getSimpleEnumeration();
		while (enumerator.hasMoreElements()) {
			let entity = enumerator.getNext().QueryInterface(Ci.nsIPropertyElement);
			if (entity.key.startsWith(prefix)) {
				strings[entity.key] = entity.value;
			}
		}
		return strings;
	};

	/*
	 * Compares two strings based on the current collator.
	 * @param {String} string1
	 * @param {String} string2
	 * @return {Number} a number indicating how string1 and string2 compare to
	 *     each other according to the sort order of this Collator object: a
	 *     negative value if string1 comes before string2; a positive value if
	 *     string1 comes after string2; 0 if they are considered equal.
	 */
	this.compare = function (...args) {
		return this.collation.compareString(1, ...args);
	};

	Object.defineProperty(this, 'collation', {
		get() {
			if (collation == null) {
				collation = getLocaleCollation();
			}
			return collation;
		}
	});


	function getIntlProp(name, fallback = null) {
		try {
			return intlProps.GetStringFromName(name);
		}
		catch (e) {
			Zotero.logError(`Couldn't load ${name} from intl.properties`);
			return fallback;
		}
	}

	function setOrClearIntlPref(name, type) {
		var val = getIntlProp(name);
		if (val !== null) {
			if (type == 'boolean') {
				val = val == 'true';
			}
			Zotero.Prefs.set(name, val, true);
		}
		else {
			Zotero.Prefs.clear(name, true);
		}
	}

	function getLocaleCollation() {
		var naturalSorting = Zotero.Prefs.get('naturalSorting');
		
		try {
			// DEBUG: Is this necessary, or will Intl.Collator just default to the same locales we're
			// passing manually?
			let locales = Services.locale.appLocalesAsBCP47;
			var collator = new Intl.Collator(locales, {
				numeric:  naturalSorting,
				sensitivity: 'base'
			});
		}
		catch (e) {
			Zotero.logError(e);

			// Fall back to en-US sorting
			try {
				Zotero.logError("Falling back to en-US sorting");
				collator = new Intl.Collator(['en-US'], {
					numeric: naturalSorting,
					sensitivity: 'base'
				});
			}
			catch (e) {
				Zotero.logError(e);

				// If there's still an error, just skip sorting
				collator = {
					compare: function (a, b) {
						return 0;
					}
				};
			}
		}

		// Grab all ASCII punctuation and space at the beginning of string
		var initPunctuationRE = /^[\x20-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]+/;
		// Punctuation that should be ignored when sorting
		var ignoreInitRE = /["'[{(]+$/;

		// Until old code is updated, pretend we're returning an nsICollation
		return this.collation = {
			compareString: function (_, a, b) {
				if (!a && !b) return 0;
				if (!a || !b) return b ? -1 : 1;

				// Compare initial punctuation
				var aInitP = initPunctuationRE.exec(a) || '';
				var bInitP = initPunctuationRE.exec(b) || '';

				var aWordStart = 0, bWordStart = 0;
				if (aInitP) {
					aWordStart = aInitP[0].length;
					aInitP = aInitP[0].replace(ignoreInitRE, '');
				}
				if (bInitP) {
					bWordStart = bInitP.length;
					bInitP = bInitP[0].replace(ignoreInitRE, '');
				}

				// If initial punctuation is equivalent, use collator comparison
				// that ignores all punctuation
				//
				// Update: Intl.Collator's ignorePunctuation also ignores whitespace, so we're
				// no longer using it, meaning we could take out most of the code to handle
				// initial punctuation separately, unless we think we'll at some point switch to
				// a collation function that ignores punctuation but not whitespace.
				if (aInitP == bInitP || !aInitP && !bInitP) return collator.compare(a, b);

				// Otherwise consider "attached" words as well, e.g. the order should be
				// "__ n", "__z", "_a"
				// We don't actually care what the attached word is, just whether it's
				// there, since at this point we're guaranteed to have non-equivalent
				// initial punctuation
				if (aWordStart < a.length) aInitP += 'a';
				if (bWordStart < b.length) bInitP += 'a';

				return aInitP.localeCompare(bInitP);
			}
		};
	}
};
