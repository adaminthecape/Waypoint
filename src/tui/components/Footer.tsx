import React from 'react';
import { Text } from 'ink';

interface FooterProps {
	shortcuts?: Record<string, string>;
}

export const Footer: React.FC<FooterProps> = ({ shortcuts }) => {
	const parts = Object.entries(shortcuts ?? {}).map(([key, desc]) => `${key} ${desc}`);

	return <Text wrap="truncate">{parts.join('  │  ')}</Text>;
};
