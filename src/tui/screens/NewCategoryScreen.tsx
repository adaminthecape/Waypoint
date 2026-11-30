import React from 'react';
import { ActionStatus, Frame, TextAreaField, TextField } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useForm } from '../hooks/useForm.js';

const FIELDS = ['name', 'title', 'template'] as const;

export const NewCategoryScreen: React.FC = () => {
	const { service, back } = useAppContext();
	const action = useAction();

	const submit = (values: Record<(typeof FIELDS)[number], string>) => {
		void action
			.run(() => service.createCategory(values.name, values.title, values.template))
			.then((outcome) => {
				if (outcome) back();
			});
	};
	const form = useForm(FIELDS, submit, !action.busy, { multiline: ['template'] });

	return (
		<Frame
			heading="New category"
			shortcuts={{ '⏎': 'next / newline', tab: 'next field', 'ctrl+s': 'save', esc: 'cancel' }}
		>
			<TextField
				label="Name"
				value={form.values.name}
				focused={form.focus === 'name'}
				placeholder="e.g. health"
			/>
			<TextField
				label="Title"
				value={form.values.title}
				focused={form.focus === 'title'}
				placeholder="e.g. Health and fitness"
			/>
			<TextAreaField
				label="Template"
				value={form.values.template}
				focused={form.focus === 'template'}
				placeholder="Markdown copied into each new task, e.g. a checklist"
			/>
			<ActionStatus busy={action.busy} label="Creating category…" error={action.error} />
		</Frame>
	);
};
