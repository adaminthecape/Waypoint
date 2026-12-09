import { reactive } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { localTimestamp } from '@core/utils/time.js';
import { getPipelineService } from '@/services/tauriApp.js';

export interface ScheduledReminderPayload {
	id: string;
	workspaceId: string;
	categoryId: string;
	instanceId: string;
	text: string;
	dueAt: string;
	status: string;
	snoozedUntil: string | null;
}

interface NotificationStateData {
	enabled: boolean;
	fireWhenClosed: boolean;
	loading: boolean;
	error: string | null;
	firedReminders: ScheduledReminderPayload[];
}

const state = reactive<NotificationStateData>({
	enabled: true,
	fireWhenClosed: true,
	loading: false,
	error: null,
	firedReminders: [],
});

let listenerRegistered = false;
let unlistenFired: UnlistenFn | null = null;

function isTauriRuntime(): boolean {
	return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function pushSettingsToRust(enabled: boolean, fireWhenClosed: boolean): Promise<void> {
	if (!isTauriRuntime()) {
		return;
	}
	await invoke('set_notification_settings', {
		settings: { enabled, fireWhenClosed },
	});
}

export async function loadNotificationSettings(): Promise<void> {
	state.loading = true;
	state.error = null;
	try {
		const service = await getPipelineService();
		const settings = await service.getNotificationSettings();
		state.enabled = settings.enabled;
		state.fireWhenClosed = settings.fireWhenClosed;
		await pushSettingsToRust(settings.enabled, settings.fireWhenClosed);
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	} finally {
		state.loading = false;
	}
}

export async function setNotificationsEnabled(enabled: boolean): Promise<void> {
	state.loading = true;
	state.error = null;
	try {
		const service = await getPipelineService();
		await service.setNotificationsEnabled(enabled);
		state.enabled = enabled;
		await pushSettingsToRust(state.enabled, state.fireWhenClosed);
		if (!enabled) {
			state.firedReminders = [];
		}
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	} finally {
		state.loading = false;
	}
}

export async function setFireWhenClosed(fireWhenClosed: boolean): Promise<void> {
	state.loading = true;
	state.error = null;
	try {
		const service = await getPipelineService();
		await service.setFireRemindersWhenClosed(fireWhenClosed);
		state.fireWhenClosed = fireWhenClosed;
		await pushSettingsToRust(state.enabled, state.fireWhenClosed);
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	} finally {
		state.loading = false;
	}
}

/** Collects active and snoozed reminders from all accessible workspaces and syncs them to Rust. */
export async function syncAllRemindersToBackend(): Promise<void> {
	if (!isTauriRuntime()) {
		return;
	}
	try {
		const service = await getPipelineService();
		const appConfig = await service.getAppConfig();
		if (!appConfig) {
			return;
		}
		const payload: ScheduledReminderPayload[] = [];
		for (const workspaceId of Object.keys(appConfig.workspaces)) {
			try {
				const categories = await service.listCategories(workspaceId);
				for (const category of categories) {
					const categoryId = category.name;
					if (!categoryId) continue;
					try {
						const reminders = await service.listCategoryReminders(categoryId, workspaceId);
						for (const reminder of reminders) {
							if (reminder.status === 'active' || reminder.status === 'snoozed') {
								payload.push({
									id: reminder.id,
									workspaceId,
									categoryId,
									instanceId: reminder.instance_id,
									text: reminder.text,
									dueAt: reminder.due_at,
									status: reminder.status,
									snoozedUntil: reminder.snoozed_until,
								});
							}
						}
					} catch {
						// Skip individual category read errors so other categories still sync.
					}
				}
			} catch {
				// Skip unreachable workspaces (e.g., disconnected cloud workspaces).
			}
		}
		await invoke('sync_reminders', { reminders: payload });
	} catch {
		// Non-fatal: background sync will retry on next action.
	}
}

function addFiredReminder(reminder: ScheduledReminderPayload): void {
	const exists = state.firedReminders.some(
		(item) =>
			item.workspaceId === reminder.workspaceId &&
			item.categoryId === reminder.categoryId &&
			item.id === reminder.id,
	);
	if (!exists) {
		state.firedReminders.push(reminder);
	}
}

function removeFiredReminderLocal(reminder: ScheduledReminderPayload): void {
	state.firedReminders = state.firedReminders.filter(
		(item) =>
			!(
				item.workspaceId === reminder.workspaceId &&
				item.categoryId === reminder.categoryId &&
				item.id === reminder.id
			),
	);
}

export async function dismissFiredReminder(reminder: ScheduledReminderPayload): Promise<void> {
	try {
		const service = await getPipelineService();
		await service.dismissCategoryReminder(
			reminder.categoryId,
			reminder.instanceId,
			reminder.id,
			reminder.workspaceId,
		);
		removeFiredReminderLocal(reminder);
		await syncAllRemindersToBackend();
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	}
}

export async function snoozeFiredReminder(
	reminder: ScheduledReminderPayload,
	minutes: number,
): Promise<void> {
	try {
		const service = await getPipelineService();
		const until = localTimestamp(new Date(Date.now() + minutes * 60_000));
		await service.snoozeCategoryReminder(
			reminder.categoryId,
			reminder.instanceId,
			reminder.id,
			until,
			reminder.workspaceId,
		);
		removeFiredReminderLocal(reminder);
		await syncAllRemindersToBackend();
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	}
}

export async function initReminderListeners(): Promise<void> {
	await loadNotificationSettings();
	await syncAllRemindersToBackend();

	if (!isTauriRuntime() || listenerRegistered) {
		return;
	}
	listenerRegistered = true;
	unlistenFired = await listen<ScheduledReminderPayload>('reminder:fired', (event) => {
		if (state.enabled) {
			addFiredReminder(event.payload);
		}
	});
}

export function disposeReminderListeners(): void {
	if (unlistenFired) {
		unlistenFired();
		unlistenFired = null;
	}
	listenerRegistered = false;
}

export function useNotificationState() {
	return {
		state,
		loadNotificationSettings,
		setNotificationsEnabled,
		setFireWhenClosed,
		syncAllRemindersToBackend,
		dismissFiredReminder,
		snoozeFiredReminder,
		initReminderListeners,
		disposeReminderListeners,
	};
}
