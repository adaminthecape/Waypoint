import React from 'react';
import { Box } from 'ink';

// A box with only a top border: a full-width horizontal rule one row tall.
export const Divider: React.FC = () => (
	<Box
		width="100%"
		borderStyle="single"
		borderTop
		borderBottom={false}
		borderLeft={false}
		borderRight={false}
	/>
);
