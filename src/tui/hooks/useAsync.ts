import { useEffect, useState } from 'react';
import { messageOf } from '../utils.js';

export interface AsyncState<T> {
	data?: T;
	error?: string;
	loading: boolean;
	reload: () => void;
}

// Keeps the previous data while reloading, so the view does not flicker.
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
	const [version, setVersion] = useState(0);
	const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({
		loading: true,
	});

	useEffect(() => {
		let active = true;
		setState((prev) => ({ data: prev.data, loading: true }));
		load().then(
			(data) => {
				if (active) setState({ data, loading: false });
			},
			(err: unknown) => {
				if (active) setState({ error: messageOf(err), loading: false });
			},
		);
		return () => {
			active = false;
		};
	}, [...deps, version]);

	return { ...state, reload: () => setVersion((v) => v + 1) };
}
