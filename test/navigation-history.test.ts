import { describe, expect, it } from 'vitest';
import {
	createNavigationHistoryStore,
	createNavigationKey,
	MAX_NAVIGATION_HISTORY,
} from '../frontend/src/state/navigationHistory.js';

function makeDashboardLocation(workspaceId: string, label = workspaceId) {
	const base = {
		view: 'dashboard' as const,
		workspaceId,
		categoryTarget: null,
		taskTarget: null,
		settingsWorkspaceId: null,
		settingsCategoryTarget: null,
	};
	return {
		description: label,
		icon: 'workspace' as const,
		snapshot: {
			key: createNavigationKey(base),
			...base,
		},
	};
}

function makeCategoryLocation(workspaceId: string, categoryId: string, title = categoryId) {
	const base = {
		view: 'category-overview' as const,
		workspaceId,
		categoryTarget: { workspaceId, categoryId },
		taskTarget: null,
		settingsWorkspaceId: null,
		settingsCategoryTarget: null,
	};
	return {
		description: `${workspaceId} › ${title}`,
		icon: 'category' as const,
		snapshot: {
			key: createNavigationKey(base),
			...base,
		},
	};
}

function makeTaskLocation(
	workspaceId: string,
	categoryId: string,
	taskId: string,
	title = taskId,
) {
	const base = {
		view: 'task-overview' as const,
		workspaceId,
		categoryTarget: { workspaceId, categoryId },
		taskTarget: { workspaceId, categoryId, taskId },
		settingsWorkspaceId: null,
		settingsCategoryTarget: null,
	};
	return {
		description: `${workspaceId} › ${categoryId} › ${title}`,
		icon: 'task' as const,
		snapshot: {
			key: createNavigationKey(base),
			...base,
		},
	};
}

describe('navigationHistory', () => {
	it('records previous pages with descriptions and avoids pushing the initial page', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeDashboardLocation('ws1', 'Workspace 1'));
		expect(store.entries.value).toHaveLength(0);

		store.recordLocation(makeCategoryLocation('ws1', 'garden', 'Garden'));
		expect(store.entries.value).toHaveLength(1);
		expect(store.entries.value[0]?.description).toBe('Workspace 1');

		store.recordLocation(makeTaskLocation('ws1', 'garden', 't1', 'Water plants'));
		expect(store.entries.value).toHaveLength(2);
		expect(store.entries.value.map((e) => e.description)).toEqual([
			'ws1 › Garden',
			'Workspace 1',
		]);
	});

	it('updates the current location description in-place without duplicating history', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeTaskLocation('ws1', 'garden', 't1', 't1'));
		store.recordLocation(makeTaskLocation('ws1', 'garden', 't1', 'Water plants'));
		expect(store.entries.value).toHaveLength(0);

		store.recordLocation(makeDashboardLocation('ws1', 'Workspace 1'));
		expect(store.entries.value).toHaveLength(1);
		expect(store.entries.value[0]?.description).toBe('ws1 › garden › Water plants');
	});

	it('caps history at 10 items, keeping the most recent entries', () => {
		const store = createNavigationHistoryStore();
		for (let i = 0; i <= 12; i += 1) {
			store.recordLocation(makeTaskLocation('ws1', 'cat', `t${i}`, `Task ${i}`));
		}

		expect(store.entries.value).toHaveLength(MAX_NAVIGATION_HISTORY);
		expect(store.entries.value[0]?.description).toBe('ws1 › cat › Task 11');
		expect(store.entries.value[9]?.description).toBe('ws1 › cat › Task 2');
	});

	it('steps back one page at a time via popBack', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeDashboardLocation('ws1', 'Workspace 1'));
		store.recordLocation(makeCategoryLocation('ws1', 'garden', 'Garden'));
		store.recordLocation(makeTaskLocation('ws1', 'garden', 't1', 'Water plants'));

		const firstBack = store.popBack();
		expect(firstBack?.description).toBe('ws1 › Garden');
		expect(store.entries.value).toHaveLength(1);

		const secondBack = store.popBack();
		expect(secondBack?.description).toBe('Workspace 1');
		expect(store.entries.value).toHaveLength(0);

		expect(store.popBack()).toBeNull();
	});

	it('jumps directly to an older history entry and discards newer entries', () => {
		const store = createNavigationHistoryStore();
		store.recordLocation(makeDashboardLocation('ws1', 'Workspace 1'));
		store.recordLocation(makeCategoryLocation('ws1', 'garden', 'Garden'));
		store.recordLocation(makeTaskLocation('ws1', 'garden', 't1', 'Water plants'));
		store.recordLocation(makeTaskLocation('ws1', 'garden', 't2', 'Prune roses'));

		const jumped = store.jumpToHistoryIndex(1);
		expect(jumped?.description).toBe('ws1 › Garden');
		expect(store.entries.value).toHaveLength(1);
		expect(store.entries.value[0]?.description).toBe('Workspace 1');
	});
});
