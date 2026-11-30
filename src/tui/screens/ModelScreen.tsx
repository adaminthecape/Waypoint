import React from 'react';
import { Text } from 'ink';
import { ActionStatus, Frame, ListView } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useAsync } from '../hooks/useAsync.js';
import { useListSelection } from '../hooks/useListSelection.js';

export const ModelScreen: React.FC = () => {
	const { service, back } = useAppContext();
	const action = useAction();

	const { data, error, loading } = useAsync(() => service.modelChoices(), [service]);

	const models = data?.models ?? [];
	const selected = useListSelection(data && !action.busy ? models.length : 0, (index) => {
		const name = models[index];
		if (!name) return;
		void action
			.run(() => service.setModel(name))
			.then((outcome) => {
				if (outcome) back();
			});
	});

	return (
		<Frame heading="Settings / model" shortcuts={{ '↑↓': 'move', '⏎': 'select', esc: 'back' }}>
			{data ? (
				<>
					{data.reason && <Text color="yellow">{`Showing default models: ${data.reason}`}</Text>}
					<ListView
						items={models.map((name) => ({
							key: name,
							label: name,
							detail: name === data.current ? 'current' : undefined,
						}))}
						selected={selected}
					/>
				</>
			) : error ? (
				<Text color="red">{error}</Text>
			) : (
				<Text dimColor>{loading ? 'Loading models…' : ''}</Text>
			)}
			<ActionStatus busy={action.busy} label="Saving model…" error={action.error} />
		</Frame>
	);
};
