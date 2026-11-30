import React from 'react';
import { Text } from 'ink';
import { Frame, ListView, type ListItem } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useListSelection } from '../hooks/useListSelection.js';

const MENU: ListItem[] = [
	{ key: 'categories', label: 'Categories', detail: 'Browse categories and task instances' },
	{ key: 'settings', label: 'Settings', detail: 'Workspace and AI model' },
	{ key: 'quit', label: 'Quit' },
];

export const HomeScreen: React.FC = () => {
	const { navigate, quit, status } = useAppContext();
	const selected = useListSelection(MENU.length, (index) => {
		const item = MENU[index];
		if (!item) return;
		if (item.key === 'categories') navigate({ name: 'categories' });
		else if (item.key === 'settings') navigate({ name: 'settings' });
		else quit();
	});

	return (
		<Frame heading="Home" shortcuts={{ '↑↓': 'move', '⏎': 'open', esc: 'quit' }}>
			<ListView items={MENU} selected={selected} />
			{status.error && <Text color="red">{status.error}</Text>}
		</Frame>
	);
};
