import React, { useState } from 'react';
import { Text } from 'ink';
import { ActionStatus, Frame, ListView } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';
import { useAsync } from '../hooks/useAsync.js';
import { useListSelection } from '../hooks/useListSelection.js';
import { Stage, STAGES } from '../../core/pipeline/utils.js';

interface TransitionScreenProps {
	category: string;
	id: string;
}

export const TransitionScreen: React.FC<TransitionScreenProps> = ({ category, id }) => {
	const { service, back } = useAppContext();
	const action = useAction();
	const [notice, setNotice] = useState<string>();

	const { data, error, loading } = useAsync(async (): Promise<Stage> => {
		const instances = await service.listInstances({ category });
		const found = instances.find((instance) => instance.id === id);
		if (!found) throw new Error(`Instance "${id}" was not found in ${category}.`);
		return found.stage;
	}, [service, category, id]);

	const selected = useListSelection(data && !action.busy ? STAGES.length : 0, (index) => {
		const target = STAGES[index];
		if (target === data) {
			setNotice(`${id} is already ${target}.`);
			return;
		}
		setNotice(undefined);
		void action
			.run(() => service.transitionInstance(id, target, { category }))
			.then((outcome) => {
				if (outcome) back();
			});
	});

	return (
		<Frame
			heading={`Categories / ${category} / ${id} / move`}
			shortcuts={{ '↑↓': 'move', '⏎': 'move here', esc: 'back' }}
		>
			{data ? (
				<>
					<Text wrap="truncate">{`Current stage: ${data}`}</Text>
					<ListView
						items={STAGES.map((stage) => ({
							key: stage,
							label: stage,
							detail: stage === data ? 'current' : undefined,
						}))}
						selected={selected}
					/>
				</>
			) : error ? (
				<Text color="red">{error}</Text>
			) : (
				<Text dimColor>{loading ? 'Loading instance…' : ''}</Text>
			)}
			{notice && <Text color="yellow">{notice}</Text>}
			<ActionStatus busy={action.busy} label="Moving instance…" error={action.error} />
		</Frame>
	);
};
