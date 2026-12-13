import { readonly, ref } from 'vue';
import type { AppIconName } from '../services/icons.js';
import type { ActiveView, CategoryTarget, TaskTarget } from './navigationState.js';

export const MAX_NAVIGATION_HISTORY = 10;

export interface NavigationSnapshot {
	key: string;
	view: ActiveView;
	workspaceId: string | null;
	categoryTarget: CategoryTarget | null;
	taskTarget: TaskTarget | null;
	settingsWorkspaceId: string | null;
	settingsCategoryTarget: CategoryTarget | null;
}

export interface NavigationHistoryEntry {
	id: string;
	description: string;
	icon: AppIconName;
	snapshot: NavigationSnapshot;
}

export type NewNavigationLocation = Omit<NavigationHistoryEntry, 'id'>;

/** Builds a stable deduplication key for a navigation snapshot. */
export function createNavigationKey(
	snapshot: Omit<NavigationSnapshot, 'key'>,
): string {
	switch (snapshot.view) {
		case 'dashboard':
			return `dashboard:${snapshot.workspaceId ?? ''}`;
		case 'category-overview':
			return `category-overview:${snapshot.categoryTarget?.workspaceId ?? ''}:${snapshot.categoryTarget?.categoryId ?? ''}`;
		case 'task-overview':
			return `task-overview:${snapshot.taskTarget?.workspaceId ?? ''}:${snapshot.taskTarget?.categoryId ?? ''}:${snapshot.taskTarget?.taskId ?? ''}`;
		case 'workspace-settings':
			return `workspace-settings:${snapshot.settingsWorkspaceId ?? snapshot.workspaceId ?? ''}`;
		case 'category-settings':
			return `category-settings:${snapshot.settingsCategoryTarget?.workspaceId ?? ''}:${snapshot.settingsCategoryTarget?.categoryId ?? ''}`;
		case 'settings':
		case 'ai-queue':
		case 'focus':
		case 'daily-buckets':
		case 'completed-today':
		case 'voice-test':
			return snapshot.view;
	}
}

function cloneSnapshot(snapshot: NavigationSnapshot): NavigationSnapshot {
	return {
		key: snapshot.key,
		view: snapshot.view,
		workspaceId: snapshot.workspaceId,
		categoryTarget: snapshot.categoryTarget ? { ...snapshot.categoryTarget } : null,
		taskTarget: snapshot.taskTarget ? { ...snapshot.taskTarget } : null,
		settingsWorkspaceId: snapshot.settingsWorkspaceId,
		settingsCategoryTarget: snapshot.settingsCategoryTarget
			? { ...snapshot.settingsCategoryTarget }
			: null,
	};
}

/** Creates an isolated navigation history store capped at `maxEntries`. */
export function createNavigationHistoryStore(maxEntries = MAX_NAVIGATION_HISTORY) {
	const entries = ref<NavigationHistoryEntry[]>([]);
	let currentLocation: NewNavigationLocation | null = null;
	let nextId = 1;

	function recordLocation(location: NewNavigationLocation): void {
		const normalized: NewNavigationLocation = {
			description: location.description,
			icon: location.icon,
			snapshot: cloneSnapshot(location.snapshot),
		};

		if (!currentLocation) {
			currentLocation = normalized;
			return;
		}

		if (currentLocation.snapshot.key === normalized.snapshot.key) {
			currentLocation = normalized;
			return;
		}

		const previousEntry: NavigationHistoryEntry = {
			id: `nav-${nextId++}`,
			description: currentLocation.description,
			icon: currentLocation.icon,
			snapshot: cloneSnapshot(currentLocation.snapshot),
		};

		entries.value = [previousEntry, ...entries.value].slice(0, maxEntries);
		currentLocation = normalized;
	}

	function jumpToHistoryIndex(index: number): NavigationHistoryEntry | null {
		if (index < 0 || index >= entries.value.length) {
			return null;
		}
		const target = entries.value[index];
		entries.value = entries.value.slice(index + 1);
		currentLocation = {
			description: target.description,
			icon: target.icon,
			snapshot: cloneSnapshot(target.snapshot),
		};
		return {
			...target,
			snapshot: cloneSnapshot(target.snapshot),
		};
	}

	function popBack(): NavigationHistoryEntry | null {
		return jumpToHistoryIndex(0);
	}

	function clear(): void {
		entries.value = [];
		currentLocation = null;
	}

	return {
		entries: readonly(entries),
		recordLocation,
		popBack,
		jumpToHistoryIndex,
		clear,
	};
}

const defaultHistoryStore = createNavigationHistoryStore(MAX_NAVIGATION_HISTORY);

export function useNavigationHistory() {
	return defaultHistoryStore;
}
