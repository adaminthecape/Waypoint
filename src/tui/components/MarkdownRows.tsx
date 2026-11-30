import React from 'react';
import { Text } from 'ink';
import type { MarkdownKind, MarkdownRow } from '../utils.js';

const ROW_STYLES: Record<MarkdownKind, { bold?: boolean; color?: string; dimColor?: boolean }> = {
	title: { bold: true },
	heading: { bold: true, color: 'cyan' },
	subheading: { bold: true },
	checked: { color: 'green' },
	unchecked: {},
	bullet: {},
	code: { dimColor: true },
	text: {},
	blank: {},
};

interface MarkdownRowsProps {
	rows: MarkdownRow[];
}

// Renders rows from `markdownRows`, one line each, styled by kind.
export const MarkdownRows: React.FC<MarkdownRowsProps> = ({ rows }) => (
	<>
		{rows.map((row, i) => (
			<Text key={i} {...ROW_STYLES[row.kind]}>
				{row.text || ' '}
			</Text>
		))}
	</>
);
