import React, { useState } from 'react';
import { Text, useInput } from 'ink';
import { Frame, MarkdownRows } from '../components/index.js';
import { useAppContext } from '../context.js';
import { useAsync } from '../hooks/useAsync.js';
import { useBodyRows } from '../hooks/useBodyRows.js';
import { useTerminalSize } from '../hooks/useTerminalSize.js';
import { HEADING_ROWS, markdownRows } from '../utils.js';

// Heading and the stage line under it.
const VIEW_FIXED_ROWS = HEADING_ROWS + 1;
// Horizontal space the file text loses to the frame padding.
const TEXT_INSET = 4;

interface InstanceScreenProps {
	category: string;
	id: string;
}

export const InstanceScreen: React.FC<InstanceScreenProps> = ({ category, id }) => {
	const { columns } = useTerminalSize();
	const { service, navigate } = useAppContext();
	const { data, error, loading } = useAsync(
		() => service.getInstanceFile({ category, id }),
		[service, category, id],
	);
	const bodyRows = useBodyRows(VIEW_FIXED_ROWS);
	// Index of the first file row on screen.
	const [top, setTop] = useState(0);
	const rows = data ? markdownRows(data.text, columns - TEXT_INSET) : [];
	const maxTop = Math.max(0, rows.length - bodyRows);
	const start = Math.min(top, maxTop);

	useInput((input, key) => {
		if (input === 'c') return navigate({ name: 'chat', category, id });
		if (input === 'm') return navigate({ name: 'transition', category, id });
		if (input === 'a') return navigate({ name: 'add-content', category, id });
		if (key.upArrow) return setTop(Math.max(0, start - 1));
		if (key.downArrow) return setTop(Math.min(maxTop, start + 1));
		if (key.pageUp) return setTop(Math.max(0, start - bodyRows));
		if (key.pageDown) return setTop(Math.min(maxTop, start + bodyRows));
		if (key.home) return setTop(0);
		if (key.end) return setTop(maxTop);
	});

	return (
		<Frame
			heading={`Categories / ${category} / ${id}`}
			shortcuts={{ '↑↓⇞⇟': 'scroll', a: 'add text', c: 'chat', m: 'move', esc: 'back' }}
		>
			{data ? (
				<>
					<Text wrap="truncate">{`Stage: ${data.stage}`}</Text>
					<MarkdownRows rows={rows.slice(start, start + bodyRows)} />
				</>
			) : error ? (
				<Text color="red">{error}</Text>
			) : (
				<Text dimColor>{loading ? 'Loading instance…' : ''}</Text>
			)}
		</Frame>
	);
};
