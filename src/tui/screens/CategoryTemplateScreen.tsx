import React from 'react';
import { ActionStatus, Frame, TextAreaField } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useAsync } from '../hooks/useAsync.js';
import { useForm } from '../hooks/useForm.js';

interface CategoryTemplateScreenProps {
	category: string;
}

export const CategoryTemplateScreen: React.FC<CategoryTemplateScreenProps> = ({ category }) => {
	const { service } = useAppContext();
	const { data, error, loading } = useAsync(
		() => service.getCategoryTemplate(category),
		[service, category],
	);

	return (
		<Frame
			heading={`Categories / ${category} / template`}
			shortcuts={{ 'ctrl+s': 'save', esc: 'cancel' }}
		>
			{data !== undefined ? (
				<TemplateEditor category={category} initial={data} />
			) : (
				<ActionStatus busy={loading} label="Loading template…" error={error} />
			)}
		</Frame>
	);
};

const FIELDS = ['template'] as const;

interface TemplateEditorProps {
	category: string;
	initial: string;
}

// Mounted once the template has loaded, so the form starts with the saved text.
const TemplateEditor: React.FC<TemplateEditorProps> = ({ category, initial }) => {
	const { service, back } = useAppContext();
	const action = useAction();

	const submit = (values: Record<(typeof FIELDS)[number], string>) => {
		void action
			.run(() => service.updateCategoryTemplate(category, values.template))
			.then((outcome) => {
				if (outcome) back();
			});
	};
	const form = useForm(FIELDS, submit, !action.busy, {
		multiline: ['template'],
		initial: { template: initial },
	});

	return (
		<>
			<TextAreaField
				label="Template"
				value={form.values.template}
				focused
				placeholder="Markdown copied into each new task, e.g. a checklist"
			/>
			<ActionStatus busy={action.busy} label="Saving template…" error={action.error} />
		</>
	);
};
