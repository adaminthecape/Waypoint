import { useRef, useState } from 'react';
import { useInput } from 'ink';
import { reduceForm, type FormState } from '../form.js';

export interface FormView<K extends string> {
	values: Record<K, string>;
	focus: K;
}

export interface FormOptions<K extends string> {
	/** Fields where Enter inserts a newline. */
	multiline?: readonly K[];
	/** Starting values. Read once, when the form mounts. */
	initial?: Partial<Record<K, string>>;
}

// Keeps the latest state in a ref, so keystrokes that arrive in one read are not lost.
export function useForm<K extends string>(
	fields: readonly K[],
	onSubmit: (values: Record<K, string>) => void,
	enabled: boolean,
	options: FormOptions<K> = {},
): FormView<K> {
	const [state, setState] = useState<FormState>(() => ({
		values: fields.map((field) => options.initial?.[field] ?? ''),
		focus: 0,
	}));
	const latest = useRef(state);
	const multiline = fields.map((field) => options.multiline?.includes(field) ?? false);

	useInput((input, key) => {
		if (!enabled) return;
		const next = reduceForm(latest.current, input, key, multiline);
		if (next === 'submit') {
			onSubmit(toRecord(fields, latest.current.values));
			return;
		}
		latest.current = next;
		setState(next);
	});

	return {
		values: toRecord(fields, state.values),
		focus: fields[state.focus] ?? fields[0],
	};
}

function toRecord<K extends string>(fields: readonly K[], values: string[]): Record<K, string> {
	return Object.fromEntries(fields.map((field, i) => [field, values[i] ?? ''])) as Record<
		K,
		string
	>;
}
