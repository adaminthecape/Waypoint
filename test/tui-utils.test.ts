import { describe, expect, it } from 'vitest';
import {
	chatRows,
	cycleValue,
	listWindow,
	markdownRows,
	visibleRows,
	wrapLines,
} from '../src/tui/utils.js';
import { reduceForm, type FormState } from '../src/tui/form.js';
import type { ChatMessage } from '../src/tui/types.js';

describe('wrapLines', () => {
	it('splits text into rows of the given width and honours newlines', () => {
		expect(wrapLines('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
		expect(wrapLines('ab\ncd', 10)).toEqual(['ab', 'cd']);
		expect(wrapLines('', 10)).toEqual(['']);
	});
});

describe('markdownRows', () => {
	it('drops the JSON header and classifies headings, checklist items, bullets, and code', () => {
		const file = [
			'```json',
			'{ "id": "x" }',
			'```',
			'# Water',
			'## Checklist',
			'- [x] Hose',
			'- [ ] Weed',
			'* Note',
			'```',
			'- not a bullet',
			'```',
		].join('\n');

		expect(markdownRows(file, 40)).toEqual([
			{ kind: 'title', text: 'Water' },
			{ kind: 'heading', text: 'Checklist' },
			{ kind: 'checked', text: '[x] Hose' },
			{ kind: 'unchecked', text: '[ ] Weed' },
			{ kind: 'bullet', text: '• Note' },
			{ kind: 'code', text: '- not a bullet' },
		]);
	});

	it('wraps long lines to the width', () => {
		expect(markdownRows('abcdef', 4)).toEqual([
			{ kind: 'text', text: 'abcd' },
			{ kind: 'text', text: 'ef' },
		]);
	});
});

describe('visibleRows', () => {
	const msg = (text: string): ChatMessage => ({ role: 'user', text });

	it('shows the newest rows, cutting a long message rather than dropping it', () => {
		const rows = chatRows([msg('one'), msg('a'.repeat(20))], 4);
		// The long message is a label, five text rows, and a gap. The last four rows are three text rows and the gap.
		const shown = visibleRows(rows, 4, 0);
		expect(shown.map((r) => r.kind)).toEqual(['text', 'text', 'text', 'gap']);
		expect(shown.filter((r) => r.kind === 'text').map((r) => r.text)).toEqual([
			'aaaa',
			'aaaa',
			'aaaa',
		]);
	});

	it('scrolls up by the offset and clamps it to the start of the list', () => {
		const rows = chatRows([msg('one'), msg('two'), msg('three')], 80);
		expect(visibleRows(rows, 3, 3).map((r) => r.text)).toEqual(['', 'two', '']);
		expect(visibleRows(rows, 3, 100).map((r) => r.text)).toEqual(['', 'one', '']);
	});
});

describe('listWindow', () => {
	it('keeps the selected row inside the window', () => {
		const [start, end] = listWindow(20, 15, 5);
		expect(start).toBeLessThanOrEqual(15);
		expect(end).toBeGreaterThan(15);
		expect(end - start).toBe(5);
	});

	it('clamps at both ends of the list', () => {
		expect(listWindow(20, 0, 5)).toEqual([0, 5]);
		expect(listWindow(20, 19, 5)).toEqual([15, 20]);
	});

	it('shows everything when the list fits', () => {
		expect(listWindow(3, 1, 10)).toEqual([0, 3]);
		expect(listWindow(0, 0, 10)).toEqual([0, 0]);
	});
});

describe('cycleValue', () => {
	it('wraps to the first option after the last', () => {
		expect(cycleValue(['a', 'b', 'c'], 'c')).toBe('a');
		expect(cycleValue(['a', 'b', 'c'], 'a')).toBe('b');
	});

	it('returns the first option when the current value is missing', () => {
		expect(cycleValue(['a', 'b'], undefined)).toBe('a');
		expect(cycleValue(['a', 'b'], 'z')).toBe('a');
	});

	it('returns undefined when there are no options', () => {
		expect(cycleValue([], 'a')).toBeUndefined();
	});
});

describe('reduceForm', () => {
	const form = (values: string[], focus = 0): FormState => ({ values, focus });
	const none = {};

	it('appends printable input to the focused field', () => {
		expect(reduceForm(form(['ab', '']), 'c', none)).toEqual(form(['abc', '']));
		expect(reduceForm(form(['', 'x'], 1), 'y', none)).toEqual(form(['', 'xy'], 1));
	});

	it('ignores control chords', () => {
		expect(reduceForm(form(['ab']), 'c', { ctrl: true })).toEqual(form(['ab']));
	});

	it('removes the last character on backspace or delete', () => {
		expect(reduceForm(form(['abc']), '', { backspace: true })).toEqual(form(['ab']));
		expect(reduceForm(form(['']), '', { delete: true })).toEqual(form(['']));
	});

	it('moves to the next field on enter and submits from the last field', () => {
		expect(reduceForm(form(['a', 'b']), '', { return: true })).toEqual(form(['a', 'b'], 1));
		expect(reduceForm(form(['a', 'b'], 1), '', { return: true })).toBe('submit');
	});

	it('wraps focus with tab and clamps it with the arrows', () => {
		expect(reduceForm(form(['a', 'b'], 1), '', { tab: true })).toEqual(form(['a', 'b'], 0));
		expect(reduceForm(form(['a', 'b'], 0), '', { upArrow: true })).toEqual(form(['a', 'b'], 0));
		expect(reduceForm(form(['a', 'b'], 1), '', { downArrow: true })).toEqual(form(['a', 'b'], 1));
	});

	it('inserts a newline in a multi-line field instead of moving or submitting', () => {
		const multiline = [false, true];
		expect(reduceForm(form(['a', 'b'], 1), '', { return: true }, multiline)).toEqual(
			form(['a', 'b\n'], 1),
		);
	});

	it('submits from any field on ctrl+s', () => {
		expect(reduceForm(form(['a', 'b']), 's', { ctrl: true }, [false, true])).toBe('submit');
	});
});
