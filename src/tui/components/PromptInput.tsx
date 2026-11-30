import React from 'react';
import { Box, Text } from 'ink';

interface PromptInputProps {
	value: string;
	placeholder?: string;
}

// Presentational only: keystrokes are handled by the parent.
export const PromptInput: React.FC<PromptInputProps> = ({ value, placeholder = '' }) => (
	<Box paddingX={1}>
		<Text>
			{'\u003E'} {value}
		</Text>
		<Text inverse> </Text>
		{!value && <Text dimColor>{placeholder}</Text>}
	</Box>
);
