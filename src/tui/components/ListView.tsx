import React from 'react';
import { Box, Text } from 'ink';
import { listWindow } from '../utils.js';

export interface ListItem {
	key: string;
	label: string;
	detail?: string;
}

interface ListViewProps {
	items: ListItem[];
	selected: number;
	maxRows?: number;
	emptyText?: string;
}

export const ListView: React.FC<ListViewProps> = ({
	items,
	selected,
	maxRows = items.length,
	emptyText = 'Nothing here yet.',
}) => {
	if (items.length === 0) {
		return <Text dimColor>{emptyText}</Text>;
	}

	const [start, end] = listWindow(items.length, selected, maxRows);

	return (
		<Box flexDirection="column">
			{items.slice(start, end).map((item, offset) => {
				const active = start + offset === selected;
				return (
					<Text key={item.key} wrap="truncate" color={active ? 'cyan' : undefined} bold={active}>
						{active ? '→ ' : '  '}
						{item.label}
						{item.detail && <Text dimColor>{`  ${item.detail}`}</Text>}
					</Text>
				);
			})}
		</Box>
	);
};
