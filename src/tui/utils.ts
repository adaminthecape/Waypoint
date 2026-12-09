import type { ChatMessage, Route } from './types.js';
import type { ThinkingLevel } from '../core/llm/thinking.js';
import type { ReasoningSummary } from '../core/llm/runner.js';

// Frame chrome// Frame chrome is header, two dividers, status bar, and footer. The spare row stops Ink from redrawing the whole screen.
export const SPARE_ROWS = 1;
export const FRAME_ROWS = 5 + SPARE_ROWS;
// The heading line and the gap after it.
export const HEADING_ROWS = 2;

export function bodyRows(terminalRows: number): number {
	return Math.max(0, terminalRows - FRAME_ROWS);
}

export function routeKey(route: Route): string {
	return JSON.stringify(route);
}

export function messageOf(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

// Returns the first `maxLines` lines of text, with an ellipsis when lines were dropped.
export function clipLines(text: string, maxLines: number): string {
	const lines = text.split('\n');
	const clipped = lines.slice(0, maxLines).join('\n');
	return lines.length > maxLines ? `${clipped}…` : clipped;
}

// Returns the [start, end) range of rows to show so the selected item stays visible.
export function listWindow(count: number, selected: number, maxRows: number): [number, number] {
	if (count <= 0 || maxRows <= 0) return [0, 0];
	if (count <= maxRows) return [0, count];
	const start = Math.max(0, Math.min(selected - Math.floor(maxRows / 2), count - maxRows));
	return [start, start + maxRows];
}

// Moves to the next option, wrapping at the end. Returns the first option when `current` is not in the list.
export function cycleValue<T>(options: readonly T[], current: T | undefined): T | undefined {
	if (options.length === 0) return undefined;
	const index = options.indexOf(current as T);
	return options[(index + 1) % options.length];
}

// Short label for the thinking level. `false` is shown as "off".
export function thinkingLabel(level: ThinkingLevel | false): string {
	return level === false ? 'off' : level;
}

// One dim line that shows how much the model reasoned. The provider's count is exact. Otherwise it is an estimate.
export function reasoningLabel(summary: ReasoningSummary): string {
	return summary.estimated
		? `reasoned ~${summary.tokens} tokens`
		: `reasoned ${summary.tokens} tokens`;
}

// Splits text into rows of at most `width` characters, honouring explicit newlines.
export function wrapLines(text: string, width: number): string[] {
	const safeWidth = Math.max(1, width);
	return text.split('\n').flatMap((line) => {
		const rows: string[] = [];
		for (let i = 0; i < line.length; i += safeWidth) rows.push(line.slice(i, i + safeWidth));
		return rows.length > 0 ? rows : [''];
	});
}

// One rendered row of the chat: a message's label, a line of its text, or the gap after it.
export interface ChatRow {
	role: ChatMessage['role'];
	kind: 'label' | 'text' | 'gap';
	text: string;
}

export function chatRows(messages: ChatMessage[], width: number): ChatRow[] {
	const rows: ChatRow[] = [];
	for (const msg of messages) {
		if (msg.role === 'tool' || msg.role === 'tool-error' || msg.role === 'reasoning') {
			for (const text of wrapLines(msg.text, width))
				rows.push({ role: msg.role, kind: 'text', text });
			continue;
		}
		rows.push({ role: msg.role, kind: 'label', text: '' });
		for (const text of wrapLines(msg.text, width))
			rows.push({ role: msg.role, kind: 'text', text });
		rows.push({ role: msg.role, kind: 'gap', text: '' });
	}
	return rows;
}

// Returns `maxRows` rows ending `offset` rows above the bottom. The offset is clamped so the window stays full.
export function visibleRows<T>(rows: T[], maxRows: number, offset: number): T[] {
	const back = Math.min(Math.max(0, offset), Math.max(0, rows.length - maxRows));
	const end = rows.length - back;
	return rows.slice(Math.max(0, end - maxRows), end);
}

export type MarkdownKind =
	| 'title'
	| 'heading'
	| 'subheading'
	| 'checked'
	| 'unchecked'
	| 'bullet'
	| 'code'
	| 'text'
	| 'blank';

export interface MarkdownRow {
	kind: MarkdownKind;
	text: string;
}

const INSTANCE_HEADER_PATTERN = /^```json\r?\n[\s\S]*?\r?\n```\r?\n?/;

// Turns an instance file into display rows of at most `width` characters. The JSON header block is left out.
export function markdownRows(markdown: string, width: number): MarkdownRow[] {
	const body = markdown.replace(INSTANCE_HEADER_PATTERN, '');
	const rows: MarkdownRow[] = [];
	let inCode = false;
	for (const raw of body.split(/\r?\n/)) {
		const line = raw.trimEnd();
		if (line.startsWith('```')) {
			inCode = !inCode;
			continue;
		}
		const [kind, text] = inCode ? (['code', line] as const) : classifyMarkdownLine(line);
		if (kind === 'blank') rows.push({ kind, text: '' });
		else for (const part of wrapLines(text, width)) rows.push({ kind, text: part });
	}
	return rows;
}

function classifyMarkdownLine(line: string): [MarkdownKind, string] {
	if (line === '') return ['blank', ''];
	if (line.startsWith('# ')) return ['title', line.slice(2)];
	if (line.startsWith('## ')) return ['heading', line.slice(3)];
	if (line.startsWith('### ')) return ['subheading', line.slice(4)];
	if (line.startsWith('- [x] ')) return ['checked', `[x] ${line.slice(6)}`];
	if (line.startsWith('- [ ] ')) return ['unchecked', `[ ] ${line.slice(6)}`];
	if (/^[-*] /.test(line)) return ['bullet', `• ${line.slice(2)}`];
	return ['text', line];
}
