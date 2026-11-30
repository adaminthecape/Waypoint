import React from 'react';
import { ActionStatus, Frame, TextAreaField } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useForm } from '../hooks/useForm.js';

interface AddContentScreenProps {
	category: string;
	id: string;
}

const FIELDS = ['text'] as const;

// Appends typed Markdown to the instance's Content. On success the screen goes back to the instance.
export const AddContentScreen: React.FC<AddContentScreenProps> = ({ category, id }) => {
	const { service, back } = useAppContext();
	const action = useAction();

	const submit = (values: Record<(typeof FIELDS)[number], string>) => {
		void action.run(() => service.appendToInstance({ category, id, text: values.text })).then((outcome) => {
			if (outcome) back();
		});
	};
	const form = useForm(FIELDS, submit, !action.busy, { multiline: ['text'] });

	return (
		<Frame
			heading={`Categories / ${category} / ${id} / add content`}
			shortcuts={{ 'ctrl+s': 'save', esc: 'cancel' }}
		>
			<TextAreaField
				label="Content"
				value={form.values.text}
				focused
				placeholder="Type or paste Markdown to add to the end of Content, then ctrl+s"
			/>
			<ActionStatus busy={action.busy} label="Adding content…" error={action.error} />
		</Frame>
	);
};
