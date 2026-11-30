import React from 'react';
import { Box, Text } from 'ink';
import { Spinner } from './Spinner.js';

interface ActionStatusProps {
	busy: boolean;
	label: string;
	error?: string;
}

export const ActionStatus: React.FC<ActionStatusProps> = ({ busy, label, error }) => (
	<Box marginTop={1} flexDirection="column">
		{busy && <Spinner label={label} />}
		{error && <Text color="red">{error}</Text>}
	</Box>
);
