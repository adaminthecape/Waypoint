import z from "zod";
import { formatZodIssues, PipelineError } from "../../utils/errors.js";
import { localTimestamp } from "../../utils/time.js";
import { parseJson } from "../../utils/json.js";

export const INSTANCE_ID_PATTERN = /^\d{4}-\d{2}-\d{2}_\d{6}(?:-\d+)?$/;
export const ID_QUERY_PATTERN = /^[0-9_-]+$/;
export const HEADER_BLOCK_PATTERN = /^```json\r?\n([\s\S]*?)\r?\n```/m;
export const TITLE_PATTERN = /^# (.+)$/m;
export const TIMELINE_HEADING_PATTERN = /^## Timeline[ \t]*$/m;

const instanceHeaderSchema = z.object({
	id: z.string(),
	category: z.string(),
	status: z.string().min(1),
	created_at: z.string(),
});

export type InstanceMeta = z.infer<typeof instanceHeaderSchema>;

/**
 * Parses the JSON metadata block at the beginning of a document and validates it against the expected schema.
 * Throws a PipelineError if the header is missing or invalid.
 * @param text The full text of the document.
 * @param file The name of the file being parsed, used for error messages.
 * @returns The parsed and validated instance metadata.
 */
export function parseMetadataBlock(text: string, file: string): InstanceMeta {
	const match = HEADER_BLOCK_PATTERN.exec(text);
	if (!match) {
		throw new PipelineError(`No JSON metadata found in ${file}.`);
	}
	const parsed = instanceHeaderSchema.safeParse(parseJson(match[1], file));
	if (!parsed.success) {
		throw new PipelineError(`Invalid metadata in ${file}: ${formatZodIssues(parsed.error)}`);
	}
	return parsed.data;
}

/**
 * Extracts the title from the first-level heading (`# Title`) in the document.
 * Returns an empty string if no title is found.
 * @param text The full text of the document.
 * @returns The extracted title, or an empty string if not found.
 */
export function extractHeadingTitle(text: string): string {
	return TITLE_PATTERN.exec(text)?.[1].trim() ?? '';
}

/**
 * Extracts the trimmed body of a `## heading` section from the document.
 * Returns an empty string if the section is not found.
 * @param text The full text of the document.
 * @param heading The section heading to extract (without `## `).
 * @returns The trimmed section content, or an empty string if not found.
 */
export function extractSection(text: string, heading: string): string {
	const { lines } = getEolAndLines(text);
	const section = findSection(lines, heading);
	if (!section) {
		return '';
	}
	return lines.slice(section.start + 1, section.end).join('\n').trim();
}

/**
 * Extracts the content of the `## Intent` section from the document.
 * Returns an empty string if the section is not found.
 * @param text The full text of the document.
 * @returns The content of the Intent section, or an empty string if not found.
 */
export function extractIntentSection(text: string): string {
	return extractSection(text, 'Intent');
}

/**
 * Extracts the content of the `## Content` section from the document.
 * Returns an empty string if the section is not found.
 * @param text The full text of the document.
 * @returns The content of the Content section, or an empty string if not found.
 */
export function extractContentSection(text: string): string {
	return extractSection(text, 'Content');
}

/**
 * Determines the appropriate end-of-line character and splits the text into lines.
 * @param text The full text of the document.
 * @returns An object containing the detected EOL character and the array of lines.
 */
function getEolAndLines(text: string): { eol: string; lines: string[] } {
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const lines = text.split(/\r?\n/);
	return { eol, lines };
}

/**
 * Appends the specified lines to the section with the given heading. If the section does not exist, it is created just above the `## Timeline` section or at the end of the document if no Timeline section is found.
 * Maintains the original line endings of the document.
 * @param text The full text of the document.
 * @param heading The heading of the section to append lines to.
 * @param lines The lines to append to the section.
 * @returns The updated document text with the lines appended to the specified section.
 */
export function appendLinesToSection(text: string, heading: string, lines: string[]): string {
	const { eol, lines: all } = getEolAndLines(text);
	const headingLine = `## ${heading}`;
	const section = findSection(all, heading);

	if (!section) {
		const timeline = findSection(all, 'Timeline')?.start ?? -1;
		if (timeline !== -1) {
			const block = [headingLine, ...lines, ''];
			if (timeline > 0 && all[timeline - 1].trim() !== '') {
				block.unshift('');
			}
			all.splice(timeline, 0, ...block);
			return all.join(eol);
		}
		while (all.length > 0 && all[all.length - 1].trim() === '') {
			all.pop();
		}
		if (all.length > 0) {
			all.push('');
		}
		all.push(headingLine, ...lines, '');
		return all.join(eol);
	}

	let insertAt = section.start + 1;
	for (let i = section.start + 1; i < section.end; i++) {
		if (all[i].trim() !== '') {
			insertAt = i + 1;
		}
	}
	all.splice(insertAt, 0, ...lines);
	return all.join(eol);
}

/**
 * Sets the state of a Checklist item identified by its text.
 * Throws a PipelineError if the item is not found or already in the desired state.
 * @param text The full text of the document.
 * @param item The text of the Checklist item to update.
 * @param done Whether the item should be marked as done (true) or not done (false).
 * @returns The updated document text.
 */
export function setChecklistItemState(text: string, item: string, done: boolean): string {
	const { eol, lines } = getEolAndLines(text);
	const from = done ? '- [ ]' : '- [x]';
	const to = done ? '- [x]' : '- [ ]';
	const index = findChecklistItem(lines, item, !done);
	if (index === -1) {
		const alreadySet = findChecklistItem(lines, item, done) !== -1;
		if (alreadySet) {
			throw new PipelineError(
				`Checklist item "${item}" is already ${done ? 'done' : 'open'}.`,
				'not_found',
			);
		}
		throw new PipelineError(
			`No ${done ? 'unchecked' : 'checked'} Checklist item matches "${item}".`,
			'not_found',
		);
	}
	lines[index] = lines[index].replace(from, to);
	return lines.join(eol);
}
/**
 * Marks the specified Checklist item as done.
 * Throws a PipelineError if the item is not found or already marked as done.
 * @param text The full text of the document.
 * @param item The text of the Checklist item to mark as done.
 * @returns The updated document text with the specified item marked as done.
 */
export function markChecklistItemDone(text: string, item: string): string {
	return setChecklistItemState(text, item, true);
}

/**
 * Marks the specified Checklist item as not done (unchecked).
 * Throws a PipelineError if the item is not found or already unchecked.
 * @param text The full text of the document.
 * @param item The text of the Checklist item to unmark as done.
 * @returns The updated document text with the specified item unchecked.
 */
export function unmarkChecklistItemDone(text: string, item: string): string {
	return setChecklistItemState(text, item, false);
}

/**
 * Removes the Checklist item identified by its text.
 * Throws a PipelineError if the item is not found.
 * @param text The full text of the document.
 * @param item The text of the Checklist item to remove.
 * @returns The updated document text.
 */
export function removeChecklistItem(text: string, item: string): string {
	const { eol, lines } = getEolAndLines(text);
	const index = findChecklistItem(lines, item, true) !== -1 ? findChecklistItem(lines, item, true) : findChecklistItem(lines, item, false);
	if (index === -1) {
		throw new PipelineError(`No Checklist item matches "${item}".`, 'not_found');
	}
	lines.splice(index, 1);
	return lines.join(eol);
}

export interface ChecklistEntry {
	text: string;
	done: boolean;
}

/**
 * Retrieves all Checklist items within the document with their checked state.
 * @param text The full text of the document.
 * @returns An array of checklist entries with text and done status.
 */
export function getChecklistEntries(text: string): ChecklistEntry[] {
	const { lines } = getEolAndLines(text);
	const section = findSection(lines, 'Checklist');
	if (!section) {
		return [];
	}
	const items: ChecklistEntry[] = [];
	for (let i = section.start + 1; i < section.end; i++) {
		const match = lines[i].trim().match(/^- \[([ x])\] (.+)$/);
		if (match) {
			items.push({
				done: match[1] === 'x',
				text: match[2],
			});
		}
	}
	return items;
}

/**
 * Retrieves the text of all Checklist items within the document. Returns an array of strings representing each item's text.
 * @param text The full text of the document.
 * @returns An array of strings, each representing a Checklist item's text.
 */
export function getChecklistItems(text: string): string[] {
	return getChecklistEntries(text).map((entry) => entry.text);
}

/**
 * Resets all Checklist items within the document to an unchecked state.
 * @param text The full text of the document.
 * @returns The updated document text with all Checklist items unchecked.
 */
export function resetChecklistItems(text: string): string {
	const { eol, lines } = getEolAndLines(text);
	const section = findSection(lines, 'Checklist');
	if (!section) {
		return text;
	}
	for (let i = section.start + 1; i < section.end; i++) {
		const match = lines[i].trim().match(/^- \[[ x]\] (.+)$/);
		if (match) {
			lines[i] = `- [ ] ${match[1]}`;
		}
	}
	return lines.join(eol);
}

export interface NoteEntry {
	id: number;
	text: string;
}

export const NOTE_ENTRY_PATTERN = /^- \[(\d+)\] (.+)$/;
export const TIMELINE_NOTE_ID_PATTERN = /\bnote \[(\d+)\]:/;

function validateNoteText(noteText: string): string {
	const trimmed = noteText.trim();
	if (trimmed === '') {
		throw new PipelineError('Note text cannot be empty.', 'invalid');
	}
	if (/[\r\n]/.test(trimmed)) {
		throw new PipelineError('Note text must be a single line.', 'invalid');
	}
	return trimmed;
}

/**
 * Extracts all note entries from the `## Notes` section of the document.
 * @param text The full text of the document.
 * @returns An array of note entries with numerical id and text.
 */
export function getNotes(text: string): NoteEntry[] {
	const { lines } = getEolAndLines(text);
	const section = findSection(lines, 'Notes');
	if (!section) {
		return [];
	}
	const notes: NoteEntry[] = [];
	for (let i = section.start + 1; i < section.end; i++) {
		const match = NOTE_ENTRY_PATTERN.exec(lines[i].trim());
		if (match) {
			notes.push({ id: Number(match[1]), text: match[2] });
		}
	}
	return notes;
}

/**
 * Returns the highest note ID present in `## Notes` or `## Timeline` note events, or 0 if none exist.
 * @param text The full text of the document.
 * @returns The latest (highest) numerical note ID, or 0.
 */
export function getLatestNoteId(text: string): number {
	const { lines } = getEolAndLines(text);
	let maxId = 0;
	const notesSection = findSection(lines, 'Notes');
	if (notesSection) {
		for (let i = notesSection.start + 1; i < notesSection.end; i++) {
			const match = NOTE_ENTRY_PATTERN.exec(lines[i].trim());
			if (match) {
				maxId = Math.max(maxId, Number(match[1]));
			}
		}
	}
	const timelineSection = findSection(lines, 'Timeline');
	if (timelineSection) {
		for (let i = timelineSection.start + 1; i < timelineSection.end; i++) {
			const match = TIMELINE_NOTE_ID_PATTERN.exec(lines[i]);
			if (match) {
				maxId = Math.max(maxId, Number(match[1]));
			}
		}
	}
	return maxId;
}

/**
 * Adds a new note to the `## Notes` section with the next sequential numerical ID,
 * and records its creation timestamp in `## Timeline`.
 * @param text The full text of the document.
 * @param noteText The note content (single line, non-empty).
 * @param now The timestamp for the Timeline entry. Defaults to the current date and time.
 * @returns The updated document text and the created note entry.
 */
export function addNote(
	text: string,
	noteText: string,
	now: Date = new Date(),
): { text: string; note: NoteEntry } {
	const trimmed = validateNoteText(noteText);
	const id = getLatestNoteId(text) + 1;
	const withNote = appendLinesToSection(text, 'Notes', [`- [${id}] ${trimmed}`]);
	const updated = appendLinesToSection(withNote, 'Timeline', [
		formatTimelineEntry(`note [${id}]: added`, now),
	]);
	return { text: updated, note: { id, text: trimmed } };
}

/**
 * Updates an existing note in `## Notes` by its ID, and records the update timestamp in `## Timeline`.
 * Throws a PipelineError if the note ID is not found or the new text is invalid.
 * @param text The full text of the document.
 * @param id The numerical ID of the note to update.
 * @param noteText The updated note content (single line, non-empty).
 * @param now The timestamp for the Timeline entry. Defaults to the current date and time.
 * @returns The updated document text and the updated note entry.
 */
export function updateNote(
	text: string,
	id: number,
	noteText: string,
	now: Date = new Date(),
): { text: string; note: NoteEntry } {
	if (!Number.isInteger(id) || id < 1) {
		throw new PipelineError(`Invalid note id "${id}".`, 'invalid');
	}
	const trimmed = validateNoteText(noteText);
	const { eol, lines } = getEolAndLines(text);
	const section = findSection(lines, 'Notes');
	if (!section) {
		throw new PipelineError(`Note [${id}] not found.`, 'not_found');
	}
	let foundIndex = -1;
	for (let i = section.start + 1; i < section.end; i++) {
		const match = NOTE_ENTRY_PATTERN.exec(lines[i].trim());
		if (match && Number(match[1]) === id) {
			foundIndex = i;
			break;
		}
	}
	if (foundIndex === -1) {
		throw new PipelineError(`Note [${id}] not found.`, 'not_found');
	}
	lines[foundIndex] = `- [${id}] ${trimmed}`;
	const updated = appendLinesToSection(lines.join(eol), 'Timeline', [
		formatTimelineEntry(`note [${id}]: updated`, now),
	]);
	return { text: updated, note: { id, text: trimmed } };
}

/**
 * Finds the section with the specified heading in the given lines.
 * @param lines The array of lines representing the document.
 * @param heading The heading text to search for (without the `##` prefix).
 * @returns An object containing the start and end line indices of the section, or undefined if the section is not found.
 */
function findSection(lines: string[], heading: string): { start: number; end: number } | undefined {
	const start = lines.findIndex((value) => value.trim() === `## ${heading}`);
	return start === -1 ? undefined : { start, end: findSectionEnd(lines, start) };
}

/**
 * Finds the line index of the specified Checklist item in the given state (checked or unchecked).
 * @param lines The array of lines representing the document.
 * @param item The text of the Checklist item to search for.
 * @param checked Whether to search for the item in the checked state (`true`) or unchecked state (`false`).
 * @returns The line index of the Checklist item if found, or -1 if not found.
 */
function findChecklistItem(lines: string[], item: string, checked: boolean): number {
	const section = findSection(lines, 'Checklist');
	if (!section) {
		return -1;
	}
	const marker = checked ? '- [x]' : '- [ ]';
	for (let i = section.start + 1; i < section.end; i++) {
		if (lines[i].trim() === `${marker} ${item}`) {
			return i;
		}
	}
	return -1;
}

/**
 * Finds the line index of the first line after the section that starts at the specified line index.
 * @param lines The array of lines representing the document.
 * @param start The line index where the section starts (the heading line).
 * @returns The line index of the first line after the section.
 */
export function findSectionEnd(lines: string[], start: number): number {
	let end = start + 1;
	while (end < lines.length && !lines[end].startsWith('## ')) {
		end++;
	}
	return end;
}

/**
 * Promotes all `##` headings in the given Markdown text to `###`, and trims leading and trailing blank lines.
 * @param text The Markdown text to which the section heading promotion should be applied.
 * @returns An array of lines with promoted headings and without leading or trailing blank lines.
 */
export function promoteSectionHeadings(text: string): string[] {
	const { eol, lines: rawLines } = getEolAndLines(text);
	const lines = [...rawLines];
	while (lines.length > 0 && lines[0].trim() === '') {
		lines.shift();
	}
	while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
		lines.pop();
	}
	return lines.map((line) => line.replace(/^##(?=\s|$)/, '###'));
}

/**
 * Adds an empty `## Content` section to the Markdown text if it does not already exist.
 * The section is inserted before the first later standard section (`Checklist`, `Achieved`, `Problems`, `Remarks`, `Timeline`), or at the end if no such section is found.
 * @param text The Markdown text to which the `## Content` section should be added if missing.
 * @returns The updated Markdown text with the `## Content` section added if it was missing.
 */
export function addContentSection(text: string): string {
	const { eol, lines } = getEolAndLines(text);
	if (findSection(lines, 'Content')) {
		return text;
	}
	const later = lines.findIndex((line) => /^## (Checklist|Achieved|Problems|Remarks|Notes|Timeline)\s*$/.test(line));
	lines.splice(later === -1 ? lines.length : later, 0, '## Content', '');
	return lines.join(eol);
}

/**
 * Formats a single timeline entry with a local timestamp followed by the note.
 * @param note The content of the timeline entry.
 * @param now The date and time to use for the timestamp. Defaults to the current date and time.
 * @returns A formatted timeline entry as a Markdown list item.
 */
export function formatTimelineEntry(note: string, now: Date = new Date()): string {
	return `- ${localTimestamp(now)} ${note}`;
}

export const TIMELINE_REPEAT_PATTERN = /^-\s+(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2}:\d{2})(?:[+-]\d{2}:\d{2}|Z)?\s+repeat \[(\d+)\]:\s*(.*)$/;

export interface RepeatTimelineEntry {
	id: number;
	date: string;
	time: string;
	timestamp: string;
	summary: string;
	completedItems: string[];
}

/**
 * Returns all enumerated `repeat [N]: ...` entries from `## Timeline`, including any
 * indented checklist items recorded beneath each repeat entry.
 */
export function getTimelineRepeats(text: string): RepeatTimelineEntry[] {
	const { lines } = getEolAndLines(text);
	const section = findSection(lines, 'Timeline');
	if (!section) {
		return [];
	}
	const entries: RepeatTimelineEntry[] = [];
	for (let i = section.start + 1; i < section.end; i++) {
		const match = TIMELINE_REPEAT_PATTERN.exec(lines[i].trim());
		if (!match) {
			continue;
		}
		const completedItems: string[] = [];
		let j = i + 1;
		while (j < section.end && /^\s{2,}-\s+/.test(lines[j])) {
			completedItems.push(lines[j].replace(/^\s+-\s+/, '').trim());
			j++;
		}
		entries.push({
			id: Number(match[3]),
			date: match[1],
			time: match[2],
			timestamp: `${match[1]} ${match[2]}`,
			summary: match[4].trim(),
			completedItems,
		});
		i = j - 1;
	}
	return entries;
}

/** Returns the highest repeat ID present in `## Timeline`, or 0 if none exist. */
export function getHighestRepeatId(text: string): number {
	return getTimelineRepeats(text).reduce((max, entry) => Math.max(max, entry.id), 0);
}

/**
 * Logs a repeat completion entry (`repeat [N]: completed`) in `## Timeline`, records
 * any checked `## Checklist` items as sub-bullets beneath the entry, and resets all
 * checklist items to unchecked for the next run.
 */
export function logRepeatEntry(
	text: string,
	now: Date = new Date(),
): { text: string; repeatNumber: number; completedItems: string[]; timestamp: string } {
	const completedItems = getChecklistEntries(text)
		.filter((entry) => entry.done)
		.map((entry) => entry.text);
	const reset = resetChecklistItems(text);
	const repeatNumber = getHighestRepeatId(reset) + 1;
	const timestamp = localTimestamp(now);
	const lines = [`- ${timestamp} repeat [${repeatNumber}]: completed`];
	for (const item of completedItems) {
		lines.push(`  - ${item}`);
	}
	const updated = appendLinesToSection(reset, 'Timeline', lines);
	return { text: updated, repeatNumber, completedItems, timestamp };
}
