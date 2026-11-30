import { bodyRows } from '../utils.js';
import { useTerminalSize } from './useTerminalSize.js';

// Rows left for content in the frame body after `reserved` rows of heading and chrome.
export function useBodyRows(reserved = 0): number {
	const { rows } = useTerminalSize();
	return Math.max(0, bodyRows(rows) - reserved);
}
