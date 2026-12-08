import { computed, readonly, ref, watch } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceFile, InstanceListing } from '@core/pipeline/instances/types.js';
import {
	resolveAllowedTransitions,
	resolveCategoryStages,
	type Stage,
} from '@core/pipeline/utils.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { createAsyncRunner, toErrorMessage } from '@/state/asyncState.js';
import { loadCategoryInstances } from '@/state/sidebarState.js';

const RUNNING_POLL_INTERVAL_MS = 2000;

const activeWorkspaceId = ref('');
const activeCategoryId = ref('');
const metadata = ref<CategoryMetadata | null>(null);
const instances = ref<InstanceListing[]>([]);
const focusedTaskId = ref<string | null>(null);
const actionBusy = ref(false);
const actionError = ref<string | null>(null);
const runner = createAsyncRunner();
const createTaskRunner = createAsyncRunner();
let runningPollTimer: ReturnType<typeof setTimeout> | null = null;

const stages = computed<readonly Stage[]>(() => resolveCategoryStages(metadata.value));
const stageColors = computed<Record<string, string>>(() => ({
	...(metadata.value?.stageColors ?? {}),
}));
const starterContent = computed(() => metadata.value?.starterContent ?? '');
const focusedTask = computed<InstanceListing | null>(() => {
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
	stopRunningPoll();
	activeWorkspaceId.value = '';
	activeCategoryId.value = '';
	metadata.value = null;
	instances.value = [];
	focusedTaskId.value = null;
	actionError.value = null;
	runner.clearError();
}

/**
 * Lists the category's instances through the pipeline service, which includes the `running` flag
 * from the category's AI queue.
 */
async function fetchBoardInstances(categoryId: string, workspaceId?: string): Promise<InstanceListing[]> {
	const service = await getPipelineService();
	return service.listInstances({
		category: categoryId,
		...(workspaceId ? { workspaceId } : {}),
	});
}

function stopRunningPoll(): void {
	if (runningPollTimer) {
		clearTimeout(runningPollTimer);
		runningPollTimer = null;
	}
}

/** Re-fetches the board while any instance is queued or running, so its badge clears when the job ends. */
function scheduleRunningPoll(): void {
	stopRunningPoll();
	if (!instances.value.some((item) => item.running)) {
		return;
	}
	runningPollTimer = setTimeout(() => {
		runningPollTimer = null;
		void pollRunningBoard();
	}, RUNNING_POLL_INTERVAL_MS);
}

async function pollRunningBoard(): Promise<void> {
	const cid = activeCategoryId.value;
	if (!cid) {
		return;
	}
	try {
		const items = await fetchBoardInstances(cid, activeWorkspaceId.value || undefined);
		if (activeCategoryId.value === cid) {
			instances.value = items;
		}
	} catch {
		scheduleRunningPoll();
	}
}

watch(instances, scheduleRunningPoll);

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
		const service = await getPipelineService();
		const [meta, items] = await Promise.all([
			service.getCategoryMetadata(categoryId, workspaceId),
			fetchBoardInstances(categoryId, workspaceId),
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
		const service = await getPipelineService();
		const nextColors: Record<string, string> = { ...(metadata.value.stageColors ?? {}) };
		if (color) {
			nextColors[stage] = color;
		} else {
			delete nextColors[stage];
		}
		const updated = await service.updateCategoryMetadata(
			cid,
			{ stageColors: Object.keys(nextColors).length > 0 ? nextColors : undefined },
			wid,
		);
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
		const service = await getPipelineService();
		await service.transitionInstance(current.id, targetStage, { category: cid });
		instances.value = await fetchBoardInstances(cid, wid);
		void loadCategoryInstances(wid, cid);
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		try {
			instances.value = await fetchBoardInstances(cid, wid);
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
		const service = await getPipelineService();
		const trimmed = content?.trim() ?? '';
		const instance = trimmed
			? await service.createNote({ category: cid, text: content! })
			: await service.createInstance(cid);
		instances.value = await fetchBoardInstances(cid, wid);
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
		const service = await getPipelineService();
		await service.removeInstance({
			workspaceId: wid,
			category: cid,
			stage: current.stage,
			id: current.id,
		});
		focusedTaskId.value = null;
		instances.value = await fetchBoardInstances(cid, wid);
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
