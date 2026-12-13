import { computed, ref, readonly } from 'vue';
import type { Reminder } from '@core/domain/ReminderService.js';
import type { ChecklistEntry, InstanceMeta, NoteEntry } from '@core/pipeline/instances/document-helpers.js';
import type { ChecklistAction, InstanceDetail, PipelineService } from '@core/service/pipeline-service.js';
import { resolveAllowedTransitions, resolveCategoryStagesWithRepeatable, type Stage } from '@core/pipeline/utils.js';
import { localTimestamp } from '@core/utils/time.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { createAsyncRunner, toErrorMessage } from '@/state/asyncState.js';
import { syncAllRemindersToBackend } from '@/state/notificationState.js';
import { loadCategoryInstances } from '@/state/sidebarState.js';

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
	reminders: Reminder[];
	metadata: InstanceMeta | null;
}

const task = ref<LoadedTask | null>(null);
const transitioning = ref(false);
const checklistBusy = ref(false);
const notesBusy = ref(false);
const remindersBusy = ref(false);
const deleting = ref(false);
const actionError = ref<string | null>(null);
const runner = createAsyncRunner();

function applyInstanceDetail(current: LoadedTask, detail: InstanceDetail): LoadedTask {
	return {
		...current,
		id: detail.id,
		stage: detail.stage,
		title: detail.title,
		text: detail.text,
		checklist: detail.checklist,
		notes: detail.notes,
		metadata: detail.metadata,
	};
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
	stage?: Stage,
): Promise<LoadedTask | null> {
	if (!workspaceId || !categoryId || !taskId) {
		clearTask();
		return null;
	}
	actionError.value = null;
	const result = await runner.run(async () => {
		const service = await getPipelineService();
		const [detail, categoryMeta, categoryReminders] = await Promise.all([
			service.getInstanceDetail({
				workspaceId,
				category: categoryId,
				id: taskId,
				...(stage ? { stage } : {}),
			}),
			service.getCategoryMetadata(categoryId, workspaceId),
			service.listCategoryReminders(categoryId, workspaceId),
		]);
		const stages = resolveCategoryStagesWithRepeatable(categoryMeta);
		const allowedTransitions = resolveAllowedTransitions(
			stages,
			detail.stage,
			categoryMeta?.transitions,
		);
		const loaded: LoadedTask = {
			workspaceId,
			categoryId,
			id: detail.id,
			stage: detail.stage,
			stages,
			allowedTransitions,
			stageColors: { ...(categoryMeta?.stageColors ?? {}) },
			title: detail.title,
			text: detail.text,
			checklist: detail.checklist,
			notes: detail.notes,
			reminders: categoryReminders.filter((reminder) => reminder.instance_id === detail.id),
			metadata: detail.metadata,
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
		const service = await getPipelineService();
		await service.transitionInstance(
			current.id,
			targetStage,
			{ category: current.categoryId },
		);
		const detail = await service.getInstanceDetail({
			workspaceId: current.workspaceId,
			category: current.categoryId,
			id: current.id,
		});
		const meta = await service.getCategoryMetadata(current.categoryId, current.workspaceId);
		const stages = resolveCategoryStagesWithRepeatable(meta);
		task.value = {
			...applyInstanceDetail(current, detail),
			stages,
			allowedTransitions: resolveAllowedTransitions(stages, detail.stage, meta?.transitions),
		};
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

async function mutateChecklist(action: ChecklistAction): Promise<boolean> {
	const current = task.value;
	if (!current || checklistBusy.value) {
		return false;
	}
	checklistBusy.value = true;
	actionError.value = null;
	try {
		const service = await getPipelineService();
		const detail = await service.updateInstanceChecklist({
			workspaceId: current.workspaceId,
			category: current.categoryId,
			stage: current.stage,
			id: current.id,
			action,
		});
		task.value = applyInstanceDetail(current, detail);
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
	return mutateChecklist({ type: 'set', itemText, done });
}

/** Appends a new unchecked item to the active task's Checklist section. */
export function addChecklistItem(itemText: string): Promise<boolean> {
	const trimmed = itemText.trim();
	if (!trimmed) {
		actionError.value = 'Checklist item cannot be empty.';
		return Promise.resolve(false);
	}
	return mutateChecklist({ type: 'add', itemText: trimmed });
}

/** Removes one item from the active task's Checklist section. */
export function removeChecklistItem(itemText: string): Promise<boolean> {
	return mutateChecklist({ type: 'remove', itemText });
}

/** Resets all checklist items on the active task to unchecked. */
export function resetChecklist(): Promise<boolean> {
	return mutateChecklist({ type: 'reset' });
}

async function mutateNotes(
	action: (current: LoadedTask, service: PipelineService) => Promise<void>,
): Promise<boolean> {
	const current = task.value;
	if (!current || notesBusy.value) {
		return false;
	}
	notesBusy.value = true;
	actionError.value = null;
	try {
		const service = await getPipelineService();
		await action(current, service);
		const detail = await service.getInstanceDetail({
			workspaceId: current.workspaceId,
			category: current.categoryId,
			stage: current.stage,
			id: current.id,
		});
		task.value = applyInstanceDetail(current, detail);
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
	return mutateNotes(async (current, service) => {
		await service.addInstanceNote({
			workspaceId: current.workspaceId,
			category: current.categoryId,
			stage: current.stage,
			id: current.id,
			text: trimmed,
		});
	});
}

/** Updates an existing note on the active task and records the update in Timeline. */
export function updateNote(noteId: number, noteText: string): Promise<boolean> {
	const trimmed = noteText.trim();
	if (!trimmed) {
		actionError.value = 'Note text cannot be empty.';
		return Promise.resolve(false);
	}
	return mutateNotes(async (current, service) => {
		await service.updateInstanceNote({
			workspaceId: current.workspaceId,
			category: current.categoryId,
			stage: current.stage,
			id: current.id,
			noteId,
			text: trimmed,
		});
	});
}

/** Runs a reminder mutation for the active task, reloads its reminders, and syncs Rust. */
async function mutateReminders(
	action: (service: PipelineService, current: LoadedTask) => Promise<void>,
): Promise<boolean> {
	const current = task.value;
	if (!current || remindersBusy.value) {
		return false;
	}
	remindersBusy.value = true;
	actionError.value = null;
	try {
		const service = await getPipelineService();
		await action(service, current);
		const categoryReminders = await service.listCategoryReminders(
			current.categoryId,
			current.workspaceId,
		);
		if (task.value && task.value.id === current.id) {
			task.value = {
				...task.value,
				reminders: categoryReminders.filter((reminder) => reminder.instance_id === current.id),
			};
		}
		void syncAllRemindersToBackend();
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		return false;
	} finally {
		remindersBusy.value = false;
	}
}

/** Creates a new reminder on the active task. */
export async function addTaskReminder(text: string, dueAt: string): Promise<boolean> {
	const trimmed = text.trim();
	if (!trimmed || !dueAt) {
		return false;
	}
	return mutateReminders(async (service, current) => {
		await service.addCategoryReminder(
			current.categoryId,
			current.id,
			{ text: trimmed, due_at: dueAt },
			current.workspaceId,
		);
	});
}

/** Snoozes a reminder on the active task by `minutes` from now. */
export async function snoozeTaskReminder(reminderId: string, minutes: number): Promise<boolean> {
	const until = localTimestamp(new Date(Date.now() + minutes * 60_000));
	return mutateReminders(async (service, current) => {
		await service.snoozeCategoryReminder(
			current.categoryId,
			current.id,
			reminderId,
			until,
			current.workspaceId,
		);
	});
}

/** Dismisses a reminder on the active task. */
export async function dismissTaskReminder(reminderId: string): Promise<boolean> {
	return mutateReminders(async (service, current) => {
		await service.dismissCategoryReminder(
			current.categoryId,
			current.id,
			reminderId,
			current.workspaceId,
		);
	});
}

/** Deletes a reminder on the active task. */
export async function removeTaskReminder(reminderId: string): Promise<boolean> {
	return mutateReminders(async (service, current) => {
		await service.removeCategoryReminder(
			current.categoryId,
			current.id,
			reminderId,
			current.workspaceId,
		);
	});
}

/** Deletes the active task instance from its category stage and clears local task state. */
export async function deleteTask(): Promise<boolean> {
	const current = task.value;
	if (!current || deleting.value) {
		return false;
	}
	deleting.value = true;
	actionError.value = null;
	try {
		const service = await getPipelineService();
		await service.removeInstance({
			workspaceId: current.workspaceId,
			category: current.categoryId,
			stage: current.stage,
			id: current.id,
		});
		task.value = null;
		void loadCategoryInstances(current.workspaceId, current.categoryId);
		void syncAllRemindersToBackend();
		return true;
	} catch (err) {
		actionError.value = toErrorMessage(err);
		return false;
	} finally {
		deleting.value = false;
	}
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
		remindersBusy: readonly(remindersBusy),
		deleting: readonly(deleting),
		loadTask,
		clearTask,
		transitionTask,
		toggleChecklistItem,
		addChecklistItem,
		removeChecklistItem,
		resetChecklist,
		addNote,
		updateNote,
		addTaskReminder,
		snoozeTaskReminder,
		dismissTaskReminder,
		removeTaskReminder,
		deleteTask,
	};
}
