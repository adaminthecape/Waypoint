import React from 'react';
import { Box, Text } from 'ink';
import type { ChatRow } from '../utils.js';

interface MessageListProps {
	rows: ChatRow[];
	pending: boolean;
}

const LABELS = { user: 'You', agent: 'Agent', error: 'Error' } as const;

export const MessageList: React.FC<MessageListProps> = ({ rows, pending }) => (
	<Box flexDirection="column" flexGrow={1} justifyContent="flex-end" paddingX={1}>
		{rows.map((row, i) => {
			if (row.kind === 'label') {
				return (
					<Text key={i} bold color={row.role === 'error' ? 'red' : undefined}>
						{LABELS[row.role as keyof typeof LABELS]}
					</Text>
				);
			}
			if (row.kind === 'gap') return <Box key={i} height={1} />;
			if (row.role === 'tool' || row.role === 'tool-error' || row.role === 'reasoning') {
				return (
					<Text
						key={i}
						dimColor={row.role !== 'tool-error'}
						color={row.role === 'tool-error' ? 'red' : undefined}
					>
						{row.text || ' '}
					</Text>
				);
			}
			return (
				<Box key={i} paddingLeft={2}>
					<Text>{row.text || ' '}</Text>
				</Box>
			);
		})}
		{pending && (
			<Box marginBottom={1}>
				<Text dimColor>Agent is thinking…</Text>
			</Box>
		)}
	</Box>
);
