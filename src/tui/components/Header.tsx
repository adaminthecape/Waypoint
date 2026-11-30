import React from 'react';
import { Box, Text } from 'ink';

interface HeaderProps {
	title: string;
	version?: string;
}

export const Header: React.FC<HeaderProps> = ({ title, version }) => {
	const headerText = version ? `${title} v${version}` : title;

	return (
		<Box justifyContent="center" width="100%">
			<Text bold>{headerText}</Text>
		</Box>
	);
};
