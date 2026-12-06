import { computed, ref, readonly } from 'vue';
import type { ChecklistEntry, InstanceMeta, NoteEntry } from '@core/pipeline/instances/document-helpers.js';
import type { InstanceDocument } from '@core/pipeline/instances/instance-document.js';
import { resolveAllowedTransitions, resolveCategoryStages, type Stage } from '@core/pipeline/utils.js';
import { getCoreApp, getTauriApp } from '@/services/tauriApp.js';
import { createAsyncRunner, toErrorMessage } from '@/state/asyncState.js';

export interface LoadedTask {
	workspaceId: string;
	categoryId: string;
	id: string;
	stage: Stage;
	stages: readonly Stage[];
	allowedTransitions: readonly Stage[];
	stageColors: Readonly<Record<string, string>>;
	title: string;
	text: string;
	checklist: ChecklistEntry[];
	notes: NoteEntry[];
	metadata: InstanceMeta | null;
}

const task = ref<LoadedTask | null>(null);
const transitioning = ref(false);
const checklistBusy = ref(false);
const notesBusy = ref(false);
const actionError = ref<string | null>(null);
const runner = createAsyncRunner();

function parseMetadataSafely(doc: InstanceDocument): InstanceMeta | null {
	try {
		return doc.parseMetadata();
	} catch {
		return null;
	}
}

/** Clears the currently loaded task state. */
export function clearTask(): void {
	task.value = null;
	actionError.value = null;
	runner.clearError();
}

/** Loads a task instance document, its category stage rules, and its checklist. */
export async function loadTask(
	workspaceId: string,
	categoryId: string,
	taskId: string,
): Promise<LoadedTask | null> {
	if (!workspaceId || !categoryId || !taskId) {
		clearTask();
		return null;
	}
	actionError.value = null;
	const result = await runner.run(async () => {
		const app = await getCoreApp();
		const instances = app.instances();
		const [ref, categoryMeta] = await Promise.all([
			instances.findInstanceRef(workspaceId, categoryId, taskId),
			app.categories().loadCategoryMetadata(workspaceId, categoryId),
		]);
		const { doc } = await instances.loadInstance(workspaceId, categoryId, ref.stage, ref.id);
		const stages = resolveCategoryStages(categoryMeta);
		const allowedTransitions = resolveAllowedTransitions(
			stages,
			ref.stage,
			categoryMeta?.transitions,
		);
		const loaded: LoadedTask = {
			workspaceId,
			categoryId,
			id: ref.id,
			stage: ref.stage,
			stages,
			allowedTransitions,
			stageColors: { ...(categoryMeta?.stageColors ?? {}) },
			title: doc.extractHeadingTitle(),
			text: doc.getText(),
			checklist: doc.getChecklistEntries(),
			notes: doc.getNotes(),
			metadata: parseMetadataSafely(doc),
		};
		task.value = loaded;
		return loaded;
	});
	if (!result) {
		task.value = null;
	}
	return result ?? null;
}

/** Moves the active task to `targetStage` via PipelineService (running any stage agent) and reloads its state. */
export async function transitionTask(targetStage: Stage): Promise<boolean> {
	const current = task.value;
	if (!current || transitioning.value) {
		return false;
	}
	transitioning.value = true;
	actionError.value = null;
	try {
		const { service } = await getTauriApp();
		await service.transitionInstance(
			current.id,
			targetStage,
			{ category: current.categoryId },
		);
		await loadTask(current.workspaceId, current.categoryId, current.id);
		return true;
	} catch (err) {
		const message = toErrorMessage(err);
		// Reload in case the move succeeded before the stage agent failed.
		await loadTask(current.workspaceId, current.categoryId, current.id);
		actionError.value = message;
		return false;
	} finally {
		transitioning.value = false;
	}
}

async function mutateChecklist(
	mutate: (doc: InstanceDocument) => void,
): Promise<boolean> {
	const current = task.value;
	if (!current || checklistBusy.value) {
		return false;
	}
	checklistBusy.value = true;
	actionError.value = null;
	try {
		const app = await getCoreApp();
		const instances = app.instances();
		const doc = await instances.getInstanceDocument(
			current.workspaceId,
			current.categoryId,
			current.stage,
			current.id,
		);
		mutate(doc);
		await instances.updateInstance(
			current.workspaceId,
			current.categoryId,
			current.stage,
			current.id,
			doc,
		);
		task.value = {
			...current,
			text: doc.getText(),
			checklist: doc.getChecklistEntries(),
			notes: doc.getNotes(),
			metadata: parseMetadataSafely(doc),
		};
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		return false;
	} finally {
		checklistBusy.value = false;
	}
}

/** Toggles one checklist item's done state on the active task. */
export function toggleChecklistItem(itemText: string, done: boolean): Promise<boolean> {
	return mutateChecklist((doc) => {
		doc.setChecklistItemState(itemText, done);
	});
}

/** Appends a new unchecked item to the active task's Checklist section. */
export function addChecklistItem(itemText: string): Promise<boolean> {
	const trimmed = itemText.trim();
	if (!trimmed) {
		actionError.value = 'Checklist item cannot be empty.';
		return Promise.resolve(false);
	}
	return mutateChecklist((doc) => {
		doc.appendLinesToSection('Checklist', [`- [ ] ${trimmed}`]);
	});
}

/** Removes one item from the active task's Checklist section. */
export function removeChecklistItem(itemText: string): Promise<boolean> {
	return mutateChecklist((doc) => {
		doc.removeChecklistItem(itemText);
	});
}

/** Resets all checklist items on the active task to unchecked. */
export function resetChecklist(): Promise<boolean> {
	return mutateChecklist((doc) => {
		doc.resetChecklist();
	});
}

async function mutateNotes(
	action: (current: LoadedTask, instances: ReturnType<Awaited<ReturnType<typeof getCoreApp>>['instances']>) => Promise<void>,
): Promise<boolean> {
	const current = task.value;
	if (!current || notesBusy.value) {
		return false;
	}
	notesBusy.value = true;
	actionError.value = null;
	try {
		const app = await getCoreApp();
		const instances = app.instances();
		await action(current, instances);
		const doc = await instances.getInstanceDocument(
			current.workspaceId,
			current.categoryId,
			current.stage,
			current.id,
		);
		task.value = {
			...current,
			text: doc.getText(),
			checklist: doc.getChecklistEntries(),
			notes: doc.getNotes(),
			metadata: parseMetadataSafely(doc),
		};
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		return false;
	} finally {
		notesBusy.value = false;
	}
}

/** Adds a new numbered note to the active task's Notes section and records it in Timeline. */
export function addNote(noteText: string): Promise<boolean> {
	const trimmed = noteText.trim();
	if (!trimmed) {
		actionError.value = 'Note text cannot be empty.';
		return Promise.resolve(false);
	}
	return mutateNotes(async (current, instances) => {
		await instances.addNote(current.workspaceId, current.categoryId, current.stage, current.id, trimmed);
	});
}

/** Updates an existing note on the active task and records the update in Timeline. */
export function updateNote(noteId: number, noteText: string): Promise<boolean> {
	const trimmed = noteText.trim();
	if (!trimmed) {
		actionError.value = 'Note text cannot be empty.';
		return Promise.resolve(false);
	}
	return mutateNotes(async (current, instances) => {
		await instances.updateNote(current.workspaceId, current.categoryId, current.stage, current.id, noteId, trimmed);
	});
}

/** Exposes reactive task document state, stage transitions, and checklist actions. */
export function useTaskState() {
	return {
		task: readonly(task),
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		actionError: readonly(actionError),
		transitioning: readonly(transitioning),
		checklistBusy: readonly(checklistBusy),
		notesBusy: readonly(notesBusy),
		loadTask,
		clearTask,
		transitionTask,
		toggleChecklistItem,
		addChecklistItem,
		removeChecklistItem,
		resetChecklist,
		addNote,
		updateNote,
	};
}
