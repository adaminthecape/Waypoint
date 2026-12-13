import {
	extractHeadingTitle,
	extractIntentSection,
	extractContentSection,
	type InstanceMeta,
	parseMetadataBlock,
	HEADER_BLOCK_PATTERN,
	appendLinesToSection,
	setChecklistItemState,
	removeChecklistItem,
	resetChecklistItems,
	getChecklistEntries,
	type ChecklistEntry,
	getNotes,
	getLatestNoteId,
	addNote as addNoteToText,
	updateNote as updateNoteInText,
	type NoteEntry,
	addContentSection,
	formatTimelineEntry,
	getTimelineRepeats,
	logRepeatEntry,
	type RepeatTimelineEntry,
} from "./document-helpers.js";
import { Stage } from "../utils.js";
import { InstanceFile } from "./types.js";

/**
 * Functions to deal with the actual text of an Instance file.
 */
export class InstanceDocument {
	private ref?: InstanceFile;
	private text: string;

	constructor(ref: InstanceFile | undefined, text: string) {
		this.ref = ref;
		this.text = text;
	}

	static fromText(ref: InstanceFile | undefined, text: string): InstanceDocument {
		return new InstanceDocument(ref, text);
	}

	getText(): string {
		return this.text;
	}

	setText(text: string): void {
		this.text = text;
	}

	extractHeadingTitle(): string {
		return extractHeadingTitle(this.text);
	}

	extractIntentSection(): string {
		return extractIntentSection(this.text);
	}

	extractContentSection(): string {
		return extractContentSection(this.text);
	}

	parseMetadata(): InstanceMeta {
		return parseMetadataBlock(this.text, this.ref?.id ?? '<unknown file>');
	}

	/**
	 * Writes the parsed metadata record back into the document as a JSON metadata block.
	 */
	setMetadata(meta: InstanceMeta, stage: Stage): this {
		const jsonData = JSON.stringify({ ...meta, status: stage });
		this.text = this.getText().replace(HEADER_BLOCK_PATTERN, () => '```json\n' + jsonData + '\n```');
		return this;
	}

	/**
	 * Inserts `lines` at the end of the `## heading` section, creating the section at the end of the
	 * document if it is missing. Keeps the file's line endings.
	 */
	appendLinesToSection(heading: string, lines: string[]) {
		this.text = appendLinesToSection(this.text, heading, lines);
		return this;
	}

	setChecklistItemState(item: string, done: boolean) {
		this.text = setChecklistItemState(this.text, item, done);
		return this;
	}

	/** Ticks the one unchecked Checklist item whose text is `item`. */
	markChecklistItemDone(item: string) {
		return this.setChecklistItemState(item, true);
	}

	/** Unticks the one checked Checklist item whose text is `item`. */
	unmarkChecklistItemDone(item: string) {
		return this.setChecklistItemState(item, false);
	}

	removeChecklistItem(item: string) {
		this.text = removeChecklistItem(this.text, item);
		return this;
	}

	resetChecklist() {
		this.text = resetChecklistItems(this.text);
		return this;
	}

	getChecklistEntries(): ChecklistEntry[] {
		return getChecklistEntries(this.text);
	}

	getNotes(): NoteEntry[] {
		return getNotes(this.text);
	}

	getLatestNoteId(): number {
		return getLatestNoteId(this.text);
	}

	addNote(noteText: string, now: Date = new Date()): NoteEntry {
		const result = addNoteToText(this.text, noteText, now);
		this.text = result.text;
		return result.note;
	}

	updateNote(id: number, noteText: string, now: Date = new Date()): NoteEntry {
		const result = updateNoteInText(this.text, id, noteText, now);
		this.text = result.text;
		return result.note;
	}

	addContentSection() {
		this.text = addContentSection(this.text);
		return this;
	}

	addRemark(note: string, now: Date = new Date()) {
		this.text = appendLinesToSection(this.text, 'Remarks', [formatTimelineEntry(note, now)]);
		return this;
	}

	ensureTimeline(): this {
		this.text = appendLinesToSection(this.text, 'Timeline', []);
		return this;
	}

	addTimelineEntry(note: string, now: Date = new Date()) {
		this.text = appendLinesToSection(this.text, 'Timeline', [formatTimelineEntry(note, now)]);
		return this;
	}

	getTimelineRepeats(): RepeatTimelineEntry[] {
		return getTimelineRepeats(this.text);
	}

	logRepeat(now: Date = new Date()): { repeatNumber: number; completedItems: string[]; timestamp: string } {
		const result = logRepeatEntry(this.text, now);
		this.text = result.text;
		return {
			repeatNumber: result.repeatNumber,
			completedItems: result.completedItems,
			timestamp: result.timestamp,
		};
	}

}
