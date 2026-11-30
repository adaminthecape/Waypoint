/** The subset of Ink's key object that form editing uses. */
export interface FormKey {
	upArrow?: boolean;
	downArrow?: boolean;
	tab?: boolean;
	return?: boolean;
	backspace?: boolean;
	delete?: boolean;
	ctrl?: boolean;
	meta?: boolean;
}

export interface FormState {
	values: string[];
	focus: number;
}

/**
 * Applies one keystroke to a form. Enter moves to the next field, and on the last field it
 * returns 'submit'. In a multi-line field, Enter inserts a newline instead. Ctrl+S submits from
 * any field. Tab moves forward and wraps; the arrows move without wrapping.
 */
export function reduceForm(
	state: FormState,
	input: string,
	key: FormKey,
	multiline: readonly boolean[] = [],
): FormState | 'submit' {
	const last = state.values.length - 1;

	if (key.ctrl && input === 's') {
		return 'submit';
	}
	if (key.return) {
		if (multiline[state.focus]) {
			return insertText(state, '\n');
		}
		return state.focus >= last ? 'submit' : { ...state, focus: state.focus + 1 };
	}
	if (key.tab) {
		return { ...state, focus: (state.focus + 1) % state.values.length };
	}
	if (key.upArrow) {
		return { ...state, focus: Math.max(0, state.focus - 1) };
	}
	if (key.downArrow) {
		return { ...state, focus: Math.min(last, state.focus + 1) };
	}

	if (key.backspace || key.delete) {
		const values = [...state.values];
		values[state.focus] = (values[state.focus] ?? '').slice(0, -1);
		return { ...state, values };
	}
	if (input && !key.ctrl && !key.meta) {
		return insertText(state, input);
	}
	return state;
}

function insertText(state: FormState, text: string): FormState {
	const values = [...state.values];
	values[state.focus] = (values[state.focus] ?? '') + text;
	return { ...state, values };
}
