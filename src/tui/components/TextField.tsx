import React from 'react';
import { Box, Text } from 'ink';

interface TextFieldProps {
	label: string;
	value: string;
	focused: boolean;
	placeholder?: string;
}

// Presentational only: keystrokes are handled by the form.
export const TextField: React.FC<TextFieldProps> = ({
	label,
	value,
	focused,
	placeholder = '',
}) => (
	<Box>
		<Text color={focused ? 'cyan' : undefined} bold={focused}>
			{label.padEnd(12)}
		</Text>
		<Text>{value}</Text>
		{focused && <Text inverse> </Text>}
		{!value && <Text dimColor>{placeholder}</Text>}
	</Box>
);
