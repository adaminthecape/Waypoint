import React from 'react';
import { Text } from 'ink';

interface StatusBarProps {
	items: string[];
}

export const StatusBar: React.FC<StatusBarProps> = ({ items }) => (
	<Text wrap="truncate">{items.join(' · ')}</Text>
);
