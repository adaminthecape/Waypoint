import { computed, readonly, ref } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceFile, InstanceSummary } from '@core/pipeline/instances/types.js';
import {
	resolveAllowedTransitions,
	resolveCategoryStages,
	type Stage,
} from '@core/pipeline/utils.js';
import { getCoreApp, getTauriApp } from '@/services/tauriApp.js';
import { createAsyncRunner, toErrorMessage } from '@/state/asyncState.js';
import { loadCategoryInstances } from '@/state/sidebarState.js';

const activeWorkspaceId = ref('');
const activeCategoryId = ref('');
const metadata = ref<CategoryMetadata | null>(null);
const instances = ref<InstanceSummary[]>([]);
const focusedTaskId = ref<string | null>(null);
const actionBusy = ref(false);
const actionError = ref<string | null>(null);
const runner = createAsyncRunner();
const createTaskRunner = createAsyncRunner();

const stages = computed<readonly Stage[]>(() => resolveCategoryStages(metadata.value));
const stageColors = computed<Record<string, string>>(() => ({
	...(metadata.value?.stageColors ?? {}),
}));
const starterContent = computed(() => metadata.value?.starterContent ?? '');
const focusedTask = computed<InstanceSummary | null>(() => {
	if (!focusedTaskId.value) {
		return null;
	}
	return instances.value.find((item) => item.id === focusedTaskId.value) ?? null;
});
const focusedAllowedTransitions = computed<readonly Stage[]>(() => {
	if (!focusedTask.value) {
		return [];
	}
	return resolveAllowedTransitions(
		stages.value,
		focusedTask.value.stage,
		metadata.value?.transitions,
	);
});

/** Clears all loaded category overview state. */
export function clearCategoryOverview(): void {
	activeWorkspaceId.value = '';
	activeCategoryId.value = '';
	metadata.value = null;
	instances.value = [];
	focusedTaskId.value = null;
	actionError.value = null;
	runner.clearError();
}

/** Loads category metadata and all task instances for the category overview board. */
export async function loadCategoryOverview(workspaceId: string, categoryId: string): Promise<void> {
	if (!workspaceId || !categoryId) {
		clearCategoryOverview();
		return;
	}
	const targetChanged =
		activeWorkspaceId.value !== workspaceId || activeCategoryId.value !== categoryId;
	activeWorkspaceId.value = workspaceId;
	activeCategoryId.value = categoryId;
	if (targetChanged) {
		focusedTaskId.value = null;
	}
	actionError.value = null;

	await runner.run(async () => {
		const app = await getCoreApp();
		const [meta, items] = await Promise.all([
			app.categories().loadCategoryMetadata(workspaceId, categoryId),
			app.instances().listInstances(workspaceId, categoryId),
		]);
		metadata.value = meta;
		instances.value = items;
		if (focusedTaskId.value && !items.some((item) => item.id === focusedTaskId.value)) {
			focusedTaskId.value = null;
		}
	});
}

/** Focuses a task instance on the board, or clears focus when passed null. */
export function focusTask(taskId: string | null): void {
	focusedTaskId.value = taskId;
}

/** Updates or resets a stage column's custom hex color in category metadata. */
export async function updateStageColor(stage: Stage, color: string | null): Promise<boolean> {
	const wid = activeWorkspaceId.value;
	const cid = activeCategoryId.value;
	if (!wid || !cid || !metadata.value || actionBusy.value) {
		return false;
	}
	actionBusy.value = true;
	actionError.value = null;
	try {
		const app = await getCoreApp();
		const nextColors: Record<string, string> = { ...(metadata.value.stageColors ?? {}) };
		if (color) {
			nextColors[stage] = color;
		} else {
			delete nextColors[stage];
		}
		const updated = await app.categories().saveCategoryMetadata(wid, cid, {
			stageColors: Object.keys(nextColors).length > 0 ? nextColors : undefined,
		});
		metadata.value = updated;
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		return false;
	} finally {
		actionBusy.value = false;
	}
}

/** Moves the focused task instance to `targetStage` (running any stage agent) and refreshes the board. */
export async function transitionFocusedTask(targetStage: Stage): Promise<boolean> {
	const wid = activeWorkspaceId.value;
	const cid = activeCategoryId.value;
	const current = focusedTask.value;
	if (!wid || !cid || !current || actionBusy.value) {
		return false;
	}
	actionBusy.value = true;
	actionError.value = null;
	try {
		const { app, service } = await getTauriApp();
		await service.transitionInstance(current.id, targetStage, { category: cid });
		instances.value = await app.instances().listInstances(wid, cid);
		void loadCategoryInstances(wid, cid);
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		try {
			const app = await getCoreApp();
			instances.value = await app.instances().listInstances(wid, cid);
			void loadCategoryInstances(wid, cid);
		} catch {
			// Preserve the primary transition error.
		}
		return false;
	} finally {
		actionBusy.value = false;
	}
}

/** Creates a new task instance in the category's initial stage and refreshes the board. */
export async function createTask(content?: string): Promise<InstanceFile | null> {
	const wid = activeWorkspaceId.value;
	const cid = activeCategoryId.value;
	if (!wid || !cid) {
		createTaskRunner.setError('No active category selected.');
		return null;
	}
	const created = await createTaskRunner.run(async () => {
		const app = await getCoreApp();
		const trimmed = content?.trim() ?? '';
		const instance = trimmed
			? await app.categories().createNote(wid, cid, content!)
			: await app.categories().createInstance(wid, cid);
		instances.value = await app.instances().listInstances(wid, cid);
		focusedTaskId.value = instance.id;
		void loadCategoryInstances(wid, cid);
		return instance;
	});
	return created ?? null;
}

/** Deletes the currently focused task instance and refreshes the board. */
export async function deleteFocusedTask(): Promise<boolean> {
	const wid = activeWorkspaceId.value;
	const cid = activeCategoryId.value;
	const current = focusedTask.value;
	if (!wid || !cid || !current || actionBusy.value) {
		return false;
	}
	actionBusy.value = true;
	actionError.value = null;
	try {
		const app = await getCoreApp();
		await app.instances().removeInstance(wid, cid, current.stage, current.id);
		focusedTaskId.value = null;
		instances.value = await app.instances().listInstances(wid, cid);
		void loadCategoryInstances(wid, cid);
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		return false;
	} finally {
		actionBusy.value = false;
	}
}

/** Exposes reactive category overview state and kanban actions. */
export function useCategoryOverviewState() {
	return {
		metadata: readonly(metadata),
		instances: readonly(instances),
		stages,
		stageColors,
		starterContent,
		focusedTaskId: readonly(focusedTaskId),
		focusedTask,
		focusedAllowedTransitions,
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		actionBusy: readonly(actionBusy),
		actionError: readonly(actionError),
		creatingTask: computed(() => createTaskRunner.status.loading),
		createTaskError: computed(() => createTaskRunner.status.error),
		loadCategoryOverview,
		clearCategoryOverview,
		focusTask,
		updateStageColor,
		transitionFocusedTask,
		createTask,
		clearCreateTaskError: createTaskRunner.clearError,
		deleteFocusedTask,
	};
}
