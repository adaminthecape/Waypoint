import React from 'react';
import { Text } from 'ink';
import { ActionStatus, Frame, ListView } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useAsync } from '../hooks/useAsync.js';
import { useListSelection } from '../hooks/useListSelection.js';

export const ProviderScreen: React.FC = () => {
	const { service, back } = useAppContext();
	const action = useAction();
	const { data, error, loading } = useAsync(() => service.listProviders(), [service]);

	const current = data?.current ?? '';
	const providers = data?.providers ?? [];

	const selected = useListSelection(data && !action.busy ? providers.length : 0, (index) => {
		const name = providers[index];
		if (!name) return;
		void action
			.run(() => service.setProvider(name))
			.then((outcome) => {
				if (outcome) back();
			});
	});

	return (
		<Frame heading="Settings / provider" shortcuts={{ '↑↓': 'move', '⏎': 'select', esc: 'back' }}>
			{data ? (
				<ListView
					items={providers.map((name) => ({
						key: name,
						label: name,
						detail: name === current ? 'current' : undefined,
					}))}
					selected={selected}
				/>
			) : error ? (
				<Text color="red">{error}</Text>
			) : (
				<Text dimColor>{loading ? 'Loading settings…' : ''}</Text>
			)}
			<ActionStatus busy={action.busy} label="Switching provider…" error={action.error} />
		</Frame>
	);
};
