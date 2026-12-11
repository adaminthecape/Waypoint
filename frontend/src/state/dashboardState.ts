import { computed, reactive, readonly } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceFile, InstanceSummary } from '@core/pipeline/instances/types.js';
import type { WorkspaceCategoryItem } from '@/types/dashboard.js';
import { getPipelineService } from '@/services/tauriApp.js';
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
	loadedWorkspaceId: string | null;
	categories: CategoryMetadata[];
	tasks: InstanceSummary[];
	selectedTaskDocumentText: string;
}

const state = reactive<DashboardInternalState>({
	loadedWorkspaceId: null,
	categories: [],
	tasks: [],
	selectedTaskDocumentText: '',
});

const runner = createAsyncRunner();
const createCategoryRunner = createAsyncRunner();
const createTaskRunner = createAsyncRunner();
const taskDocumentRunner = createAsyncRunner();
let loadGeneration = 0;
let taskDocumentGeneration = 0;
let inflightLoad: { wid: string | null; promise: Promise<void> } | null = null;

const categories = computed<WorkspaceCategoryItem[]>(() => {
	const { state: appState } = useAppState();
	const countsByCategory = new Map<string, number>();
	for (const task of state.tasks) {
		countsByCategory.set(task.category, (countsByCategory.get(task.category) ?? 0) + 1);
	}
	const sourceCategories =
		state.loadedWorkspaceId && state.loadedWorkspaceId === appState.activeWorkspaceId
			? state.categories
			: appState.categories;
	return sourceCategories.map((cat) => {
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
export async function loadDashboard(options?: { force?: boolean }): Promise<void> {
	const { state: appState } = useAppState();
	const targetWid = appState.activeWorkspaceId ?? null;
	if (!options?.force && inflightLoad && inflightLoad.wid === targetWid) {
		return inflightLoad.promise;
	}
	const generation = ++loadGeneration;
	const promise = runner.run(async () => {
		if (!appState.initialized) {
			await initializeAppState();
		}
		if (generation !== loadGeneration) {
			return;
		}
		if (appState.error) {
			runner.setError(appState.error);
		}
		const wid = appState.activeWorkspaceId;
		if (!wid) {
			state.loadedWorkspaceId = null;
			state.categories = [];
			state.tasks = [];
			return;
		}
		if (state.loadedWorkspaceId !== wid) {
			state.categories = [];
			state.tasks = [];
			state.loadedWorkspaceId = null;
		}
		const service = await getPipelineService();
		const dashboard = await service.getWorkspaceDashboard(wid);
		if (generation !== loadGeneration) {
			return;
		}
		state.loadedWorkspaceId = wid;
		state.categories = dashboard.categories;
		state.tasks = dashboard.instances;
	}).then(() => {});
	inflightLoad = { wid: targetWid, promise };
	try {
		await promise;
	} finally {
		if (inflightLoad?.promise === promise) {
			inflightLoad = null;
		}
	}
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
		const service = await getPipelineService();
		await service.createCategory(input.name.trim(), input.title.trim(), input.template ?? '', {
			workspaceId: wid,
		});
		await refreshCategories();
		const dashboard = await service.getWorkspaceDashboard(wid);
		state.loadedWorkspaceId = wid;
		state.categories = dashboard.categories;
		state.tasks = dashboard.instances;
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
		const service = await getPipelineService();
		const trimmed = input.content?.trim() ?? '';
		const instance = trimmed
			? await service.createNote({ category: cid, text: input.content! })
			: await service.createInstance(cid);
		const dashboard = await service.getWorkspaceDashboard(wid);
		state.categories = dashboard.categories;
		state.tasks = dashboard.instances;
		state.loadedWorkspaceId = wid;
		void loadCategoryInstances(wid, cid);
		return instance;
	});
	return created ?? null;
}

/** Clears the currently loaded task document text and error state. */
export function clearTaskDocument(): void {
	taskDocumentGeneration++;
	state.selectedTaskDocumentText = '';
	taskDocumentRunner.clearError();
}

/** Loads the full raw markdown document text for a task instance from disk. */
export async function loadTaskDocument(task: InstanceSummary): Promise<void> {
	const { state: appState } = useAppState();
	const wid = appState.activeWorkspaceId;
	const generation = ++taskDocumentGeneration;
	state.selectedTaskDocumentText = '';
	if (!wid) {
		taskDocumentRunner.setError('No active workspace selected.');
		return;
	}
	await taskDocumentRunner.run(async () => {
		const service = await getPipelineService();
		const file = await service.getInstanceFile({
			workspaceId: wid,
			category: task.category,
			stage: task.stage,
			id: task.id,
		});
		if (generation !== taskDocumentGeneration) {
			return;
		}
		state.selectedTaskDocumentText = file.text;
	});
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
		taskDocumentLoading: computed(() => taskDocumentRunner.status.loading),
		taskDocumentError: computed(() => taskDocumentRunner.status.error),
		loadDashboard,
		createCategory: createDashboardCategory,
		createTask: createDashboardTask,
		loadTaskDocument,
		clearTaskDocument,
	};
}
