import React from 'react';
import { ActionStatus, Frame, TextAreaField } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useForm } from '../hooks/useForm.js';

interface NewNoteScreenProps {
	category: string;
}

const FIELDS = ['text'] as const;

// Creates an instance whose Content is the typed Markdown. On success the route is replaced, so Esc does not return here.
export const NewNoteScreen: React.FC<NewNoteScreenProps> = ({ category }) => {
	const { service, replace } = useAppContext();
	const action = useAction();

	const submit = (values: Record<(typeof FIELDS)[number], string>) => {
		void action.run(() => service.createNote({ category, text: values.text })).then((outcome) => {
			if (outcome) replace({ name: 'instance', category, id: outcome.result.id });
		});
	};
	const form = useForm(FIELDS, submit, !action.busy, { multiline: ['text'] });

	return (
		<Frame
			heading={`Categories / ${category} / new note`}
			shortcuts={{ 'ctrl+s': 'save', esc: 'cancel' }}
		>
			<TextAreaField
				label="Note"
				value={form.values.text}
				focused
				placeholder="Type or paste Markdown, then ctrl+s"
			/>
			<ActionStatus busy={action.busy} label="Creating note…" error={action.error} />
		</Frame>
	);
};
