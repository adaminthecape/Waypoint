import { computed, reactive, readonly } from 'vue';
import type { InstanceFile, InstanceListing } from '@core/pipeline/instances/types.js';
import type { WorkspaceCategoryItem } from '@/types/dashboard.js';
import { getCoreApp, getTauriApp } from '@/services/tauriApp.js';
import { createAsyncRunner } from '@/state/asyncState.js';
import { initializeAppState, useAppState } from '@/state/appState.js';
import { refreshCategories, type NewCategoryInput } from '@/state/categoryState.js';
import { loadCategoryInstances, loadWorkspaceCategories } from '@/state/sidebarState.js';
import { useWorkspaceState } from '@/state/workspaceState.js';

export interface NewDashboardTaskInput {
	category: string;
	content?: string;
}

interface DashboardInternalState {
	tasks: InstanceListing[];
}

const state = reactive<DashboardInternalState>({
	tasks: [],
});

const runner = createAsyncRunner();
const createCategoryRunner = createAsyncRunner();
const createTaskRunner = createAsyncRunner();

const categories = computed<WorkspaceCategoryItem[]>(() => {
	const { state: appState } = useAppState();
	const countsByCategory = new Map<string, number>();
	for (const task of state.tasks) {
		countsByCategory.set(task.category, (countsByCategory.get(task.category) ?? 0) + 1);
	}
	return appState.categories.map((cat) => {
		const id = cat.name ?? cat.title;
		return {
			id,
			title: cat.title,
			taskCount: countsByCategory.get(id) ?? 0,
		};
	});
});

/**
 * Loads dashboard categories and all task instances across categories for the active workspace.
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
		if (!appState.activeWorkspaceId) {
			state.tasks = [];
			return;
		}
		const { service } = await getTauriApp();
		state.tasks = await service.listInstances();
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
		await loadWorkspaceCategories(wid);
		return true;
	});
	return ok ?? false;
}

/** Creates a new task instance in the selected category and refreshes dashboard and sidebar lists. */
export async function createDashboardTask(input: NewDashboardTaskInput): Promise<InstanceFile | null> {
	const { activeWorkspaceId } = useWorkspaceState();
	const wid = activeWorkspaceId.value;
	const cid = input.category.trim();
	if (!wid) {
		createTaskRunner.setError('No active workspace selected.');
		return null;
	}
	if (!cid) {
		createTaskRunner.setError('Please select a category.');
		return null;
	}
	const created = await createTaskRunner.run(async () => {
		const { service } = await getTauriApp();
		const trimmed = input.content?.trim() ?? '';
		const instance = trimmed
			? await service.createNote({ category: cid, text: input.content! })
			: await service.createInstance(cid);
		state.tasks = await service.listInstances();
		void loadCategoryInstances(wid, cid);
		return instance;
	});
	return created ?? null;
}

export function useDashboardState() {
	return {
		state: readonly(state),
		categories,
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		creatingCategory: computed(() => createCategoryRunner.status.loading),
		createCategoryError: computed(() => createCategoryRunner.status.error),
		clearCreateCategoryError: createCategoryRunner.clearError,
		creatingTask: computed(() => createTaskRunner.status.loading),
		createTaskError: computed(() => createTaskRunner.status.error),
		clearCreateTaskError: createTaskRunner.clearError,
		loadDashboard,
		createCategory: createDashboardCategory,
		createTask: createDashboardTask,
	};
}
