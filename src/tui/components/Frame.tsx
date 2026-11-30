import React from 'react';
import { Box, Text } from 'ink';
import { useAppContext } from '../context.js';
import { Divider } from './Divider.js';
import { Footer } from './Footer.js';
import { Header } from './Header.js';
import { StatusBar } from './StatusBar.js';

interface FrameProps {
	heading?: string;
	shortcuts: Record<string, string>;
	children: React.ReactNode;
}

// Shared chrome for every screen: header, body, status bar, and footer.
export const Frame: React.FC<FrameProps> = ({ heading, shortcuts, children }) => {
	const { status } = useAppContext();

	return (
		<Box flexDirection="column" flexGrow={1}>
			<Header title="agent-pipeline" />
			<Divider />

			<Box flexDirection="column" flexGrow={1} paddingX={1}>
				{heading && (
					<Box marginBottom={1}>
						<Text bold wrap="truncate">
							{heading}
						</Text>
					</Box>
				)}
				{children}
			</Box>

			<Divider />
			<StatusBar items={status.items} />
			<Footer shortcuts={shortcuts} />
		</Box>
	);
};
