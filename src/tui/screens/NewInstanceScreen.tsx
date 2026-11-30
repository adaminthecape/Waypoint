import React, { useEffect } from 'react';
import { ActionStatus, Frame } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAction } from '../hooks/useAction.js';

interface NewInstanceScreenProps {
	category: string;
}

// Creates the instance once on mount. On success the route is replaced, so Esc does not return here and create another.
export const NewInstanceScreen: React.FC<NewInstanceScreenProps> = ({ category }) => {
	const { service, replace } = useAppContext();
	const action = useAction();

	useEffect(() => {
		void action
			.run(() => service.createInstance(category))
			.then((outcome) => {
				if (outcome) replace({ name: 'instance', category, id: outcome.result.id });
			});
	}, []);

	return (
		<Frame heading={`Categories / ${category} / new instance`} shortcuts={{ esc: 'back' }}>
			<ActionStatus busy={action.busy} label="Creating instance…" error={action.error} />
		</Frame>
	);
};
