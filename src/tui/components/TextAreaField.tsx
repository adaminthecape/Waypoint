import React from 'react';
import { Box, Text } from 'ink';

interface TextAreaFieldProps {
	label: string;
	value: string;
	focused: boolean;
	placeholder?: string;
}

// Presentational only: keystrokes are handled by the form. Each line is shown on its own row.
export const TextAreaField: React.FC<TextAreaFieldProps> = ({
	label,
	value,
	focused,
	placeholder = '',
}) => {
	const lines = value ? value.split('\n') : [''];
	return (
		<Box>
			<Text color={focused ? 'cyan' : undefined} bold={focused}>
				{label.padEnd(12)}
			</Text>
			<Box flexDirection="column" flexGrow={1}>
				{lines.map((line, index) => {
					const last = index === lines.length - 1;
					const showPlaceholder = !value && index === 0;
					return (
						<Text key={index}>
							{line}
							{focused && last ? <Text inverse> </Text> : null}
							{showPlaceholder ? <Text dimColor>{placeholder}</Text> : null}
						</Text>
					);
				})}
			</Box>
		</Box>
	);
};
