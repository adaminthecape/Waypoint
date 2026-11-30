import React from 'react';
import { ActionStatus, Frame, ListView, TextField } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useForm } from '../hooks/useForm.js';

const FIELDS = ['name', 'path', 'description'] as const;

export const NewWorkspaceScreen: React.FC = () => {
	const { service, back } = useAppContext();
	const action = useAction();

	const submit = (values: Record<(typeof FIELDS)[number], string>) => {
		void action
			.run(() =>
				service.addWorkspace({
					name: values.name,
					path: values.path,
					description: values.description,
				}),
			)
			.then((outcome) => {
				if (outcome) back();
			});
	};
	const form = useForm(FIELDS, submit, !action.busy);

	return (
		<Frame
			heading="New workspace"
			shortcuts={{ '⏎': 'next / save', tab: 'next field', esc: 'cancel' }}
		>
			<TextField
				label="Name"
				value={form.values.name}
				focused={form.focus === 'name'}
				placeholder="e.g. notes"
			/>
			<TextField
				label="Path"
				value={form.values.path}
				focused={form.focus === 'path'}
				placeholder="e.g. C:\\work\\notes"
			/>
			<TextField
				label="Description"
				value={form.values.description}
				focused={form.focus === 'description'}
				placeholder="optional"
			/>
			<ActionStatus busy={action.busy} label="Saving workspace…" error={action.error} />
		</Frame>
	);
};
