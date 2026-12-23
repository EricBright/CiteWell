"use strict";

describe("Zotero.ItemFields", function () {
	describe("#getBaseIDFromTypeAndField()", function () {
		it("should return the base field id for an item type and base-mapped field", async function () {
			assert.equal(
				Zotero.ItemFields.getBaseIDFromTypeAndField('audioRecording', 'label'),
				Zotero.ItemFields.getID('publisher')
			);
			
			// Accept ids too
			assert.equal(
				Zotero.ItemFields.getBaseIDFromTypeAndField(
					Zotero.ItemTypes.getID('audioRecording'),
					Zotero.ItemFields.getID('label')
				),
				Zotero.ItemFields.getID('publisher')
			);
		})
		
		it("should return the base field id for an item type and base field", async function () {
			assert.equal(
				Zotero.ItemFields.getBaseIDFromTypeAndField('book', 'publisher'),
				Zotero.ItemFields.getID('publisher')
			);
		});
		
		it("should return the base field id for an item type and base field when type has a base-mapped field", function () {
			assert.equal(
				Zotero.ItemFields.getBaseIDFromTypeAndField('hearing', 'number'),
				Zotero.ItemFields.getID('number')
			);
		});
		
		it("should return false for an item type and non-base-mapped field", async function () {
			assert.isFalse(
				Zotero.ItemFields.getBaseIDFromTypeAndField('audioRecording', 'runningTime')
			);
		});
		
		it("should return false for invalid type-field combination", function () {
			assert.isFalse(
				Zotero.ItemFields.getBaseIDFromTypeAndField('note', 'runningTime')
			);
		});
	});
	
	describe("#isDate()", function () {
		it("should treat date metadata and base-mapped date fields as dates", function () {
			for (let [fieldName, meta] of Object.entries(Zotero.Schema.globalSchemaMeta.fields)) {
				assert.equal(
					Zotero.ItemFields.isDate(fieldName),
					meta.type == 'date',
					`${fieldName} should${meta.type == 'date' ? '' : ' not'} be a date field`
				);
				if (meta.type == 'date') {
					for (let typeFieldID of Zotero.ItemFields.getTypeFieldsFromBase(fieldName) || []) {
						assert.isTrue(
							Zotero.ItemFields.isDate(typeFieldID),
							`${Zotero.ItemFields.getName(typeFieldID)} should be a date field`
						);
					}
				}
			}
			
			assert.isTrue(Zotero.ItemFields.isDate('date'));
			assert.isTrue(Zotero.ItemFields.isDate('dateDecided'));
			assert.isTrue(Zotero.ItemFields.isDate('originalDate'));
			assert.isTrue(Zotero.ItemFields.isDate('priorityDate'));
			assert.isFalse(Zotero.ItemFields.isDate('title'));
		});
	});
	
	describe("#getDirection()", function () {
		it("should follow app locale for primary field", function () {
			assert.equal(Zotero.ItemFields.getDirection('book', 'dateAdded', ''), Zotero.dir)
		});
		
		it("should use item language for non-field", function () {
			assert.equal(Zotero.ItemFields.getDirection('book', 'creator-0-lastName', 'ar'), 'rtl');
		});
	});
})
