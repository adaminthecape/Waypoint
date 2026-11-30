import { useCallback, useState } from 'react';
import type { Route } from '../types.js';

export interface Navigation {
	route: Route;
	navigate: (route: Route) => void;
	/** Swaps the current screen for another, so Esc does not return to it. */
	replace: (route: Route) => void;
	back: () => void;
	canGoBack: boolean;
}

export function useNavigation(initial: Route = { name: 'home' }): Navigation {
	const [stack, setStack] = useState<Route[]>([initial]);

	const navigate = useCallback((route: Route) => setStack((prev) => [...prev, route]), []);
	const replace = useCallback(
		(route: Route) => setStack((prev) => [...prev.slice(0, -1), route]),
		[],
	);
	const back = useCallback(
		() => setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)),
		[],
	);

	return {
		route: stack[stack.length - 1],
		navigate,
		replace,
		back,
		canGoBack: stack.length > 1,
	};
}
