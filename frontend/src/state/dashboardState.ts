import { computed, reactive, readonly } from 'vue';
import type {
	CategoryCardItem,
	DashboardCounts,
	ForgottenTask,
	RecentlyDoneTask,
} from '@/types/dashboard.js';
import { getCoreApp } from '@/services/tauriApp.js';
import { createAsyncRunner } from '@/state/asyncState.js';
import { initializeAppState, useAppState } from '@/state/appState.js';
import { refreshCategories, type NewCategoryInput } from '@/state/categoryState.js';
import { loadWorkspaceCategories } from '@/state/sidebarState.js';
import { useWorkspaceState } from '@/state/workspaceState.js';

interface DashboardInternalState {
	forgotten: ForgottenTask[];
	recentlyDone: RecentlyDoneTask[];
	categories: CategoryCardItem[];
	expandedCategoryIds: string[];
	selectedCategoryForKanban: string | null;
}

const state = reactive<DashboardInternalState>({
	forgotten: [],
	recentlyDone: [],
	categories: [],
	expandedCategoryIds: [],
	selectedCategoryForKanban: null,
});

const runner = createAsyncRunner();
const createCategoryRunner = createAsyncRunner();

function syncCategoriesFromAppState(): void {
	const { state: appState } = useAppState();
	state.categories = appState.categories.map((cat) => {
		const id = cat.name ?? cat.title;
		return {
			id,
			title: cat.title,
			inProgress: 0,
			done: 0,
			isMisc: id.toLowerCase() === 'misc',
			tasks: [],
		};
	});
}

const counts = computed<DashboardCounts>(() => {
	const inProgress = state.categories.reduce((sum, c) => sum + c.inProgress, 0);
	const done = state.categories.reduce((sum, c) => sum + c.done, 0);
	return {
		inProgress,
		done,
		forgotten: state.forgotten.length,
	};
});

/**
 * Loads dashboard data from composed app, workspace, and category state.
 */
export async function loadDashboard(): Promise<void> {
	await runner.run(async () => {
		const { state: appState } = useAppState();
		if (!appState.initialized) {
			await initializeAppState();
		} else {
			await refreshCategories();
		}
		if (appState.error) {
			runner.setError(appState.error);
		}

		syncCategoriesFromAppState();
	});
}

/** Creates a new category in the active workspace and refreshes dashboard and sidebar lists. */
export async function createDashboardCategory(input: NewCategoryInput): Promise<boolean> {
	const { activeWorkspaceId } = useWorkspaceState();
	const wid = activeWorkspaceId.value;
	if (!wid) {
		createCategoryRunner.setError('No active workspace selected.');
		return false;
	}
	const ok = await createCategoryRunner.run(async () => {
		const app = await getCoreApp();
		await app
			.categories()
			.createCategory(wid, input.name.trim(), input.title.trim(), input.template ?? '');
		await refreshCategories();
		syncCategoriesFromAppState();
		await loadWorkspaceCategories(wid);
		return true;
	});
	return ok ?? false;
}

/** Snoozes a forgotten task (default 3 days). */
export function snoozeTask(taskId: string): void {
	state.forgotten = state.forgotten.filter((item) => item.id !== taskId);
}

/** Toggles expansion of a category card to preview its tasks. */
export function toggleCategoryExpanded(categoryId: string): void {
	if (state.expandedCategoryIds.includes(categoryId)) {
		state.expandedCategoryIds = state.expandedCategoryIds.filter((id) => id !== categoryId);
	} else {
		state.expandedCategoryIds = [...state.expandedCategoryIds, categoryId];
	}
}

/** Opens the kanban view for the selected category. */
export function openCategoryKanban(categoryId: string): void {
	state.selectedCategoryForKanban = categoryId;
}

export function useDashboardState() {
	return {
		state: readonly(state),
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		creatingCategory: computed(() => createCategoryRunner.status.loading),
		createCategoryError: computed(() => createCategoryRunner.status.error),
		counts,
		loadDashboard,
		createCategory: createDashboardCategory,
		clearCreateCategoryError: createCategoryRunner.clearError,
		snoozeTask,
		toggleCategoryExpanded,
		openCategoryKanban,
	};
}
