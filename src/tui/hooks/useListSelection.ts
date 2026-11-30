import { useState } from 'react';
import { useInput } from 'ink';

// Handles up/down movement and Enter for a list of `count` items. Returns the selected index.
export function useListSelection(count: number, onActivate?: (index: number) => void): number {
	const [index, setIndex] = useState(0);
	const selected = Math.min(index, Math.max(0, count - 1));

	useInput((_input, key) => {
		if (count === 0) return;
		if (key.upArrow) {
			setIndex(Math.max(0, selected - 1));
		} else if (key.downArrow) {
			setIndex(Math.min(count - 1, selected + 1));
		} else if (key.return) {
			onActivate?.(selected);
		}
	});

	return selected;
}
