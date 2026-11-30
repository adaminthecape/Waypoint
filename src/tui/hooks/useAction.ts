import { useCallback, useEffect, useRef, useState } from 'react';
import { messageOf } from '../utils.js';

export interface ActionState {
	busy: boolean;
	error?: string;
	/** Runs a task. Resolves to `{ result }` on success, or undefined on failure or if the screen was left first. */
	run: <T>(task: () => Promise<T>) => Promise<{ result: T } | undefined>;
}

// Tracks one user-triggered action. Screens navigate only when `run` resolves to a result, so leaving a screen mid-action does not navigate a second time.
export function useAction(): ActionState {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	const mounted = useRef(true);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const run = useCallback(async <T>(task: () => Promise<T>): Promise<{ result: T } | undefined> => {
		setBusy(true);
		setError(undefined);
		try {
			const result = await task();
			return mounted.current ? { result } : undefined;
		} catch (err) {
			if (mounted.current) setError(messageOf(err));
			return undefined;
		} finally {
			if (mounted.current) setBusy(false);
		}
	}, []);

	return { busy, error, run };
}
