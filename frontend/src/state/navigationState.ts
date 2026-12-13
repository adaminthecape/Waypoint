import { ref, readonly } from 'vue';
import type { Stage } from '@core/pipeline/utils.js';

export type ActiveView =
	| 'dashboard'
	| 'category-overview'
	| 'task-overview'
	| 'daily-buckets'
	| 'completed-today'
	| 'focus'
	| 'voice-test'
	| 'settings'
	| 'workspace-settings'
	| 'category-settings'
	| 'ai-queue';

export interface CategoryTarget {
	workspaceId: string;
	categoryId: string;
}

export interface TaskTarget {
	workspaceId: string;
	categoryId: string;
	taskId: string;
	stage?: Stage;
}

const activeView = ref<ActiveView>('dashboard');
const activeCategoryTarget = ref<CategoryTarget | null>(null);
const activeTaskTarget = ref<TaskTarget | null>(null);
const settingsWorkspaceId = ref<string | null>(null);
const settingsCategoryTarget = ref<CategoryTarget | null>(null);

export function navigateTo(view: ActiveView): void {
	activeView.value = view;
}

export function openCategoryOverview(workspaceId: string, categoryId: string): void {
	activeCategoryTarget.value = { workspaceId, categoryId };
	activeView.value = 'category-overview';
}

export function openTaskOverview(
	workspaceId: string,
	categoryId: string,
	taskId: string,
	stage?: Stage,
): void {
	activeTaskTarget.value = { workspaceId, categoryId, taskId, ...(stage ? { stage } : {}) };
	activeView.value = 'task-overview';
}

export function openWorkspaceSettings(workspaceId: string): void {
	settingsWorkspaceId.value = workspaceId;
	activeView.value = 'workspace-settings';
}

export function openCategorySettings(workspaceId: string, categoryId: string): void {
	settingsCategoryTarget.value = { workspaceId, categoryId };
	activeView.value = 'category-settings';
}

export function openFocusMode(): void {
	activeView.value = 'focus';
}

export interface RestorableNavigationState {
	view: ActiveView;
	categoryTarget: CategoryTarget | null;
	taskTarget: TaskTarget | null;
	settingsWorkspaceId: string | null;
	settingsCategoryTarget: CategoryTarget | null;
}

export function restoreNavigationState(target: RestorableNavigationState): void {
	activeCategoryTarget.value = target.categoryTarget ? { ...target.categoryTarget } : null;
	activeTaskTarget.value = target.taskTarget ? { ...target.taskTarget } : null;
	settingsWorkspaceId.value = target.settingsWorkspaceId;
	settingsCategoryTarget.value = target.settingsCategoryTarget
		? { ...target.settingsCategoryTarget }
		: null;
	activeView.value = target.view;
}

export function useNavigationState() {
	return {
		activeView: readonly(activeView),
		activeCategoryTarget: readonly(activeCategoryTarget),
		activeTaskTarget: readonly(activeTaskTarget),
		settingsWorkspaceId: readonly(settingsWorkspaceId),
		settingsCategoryTarget: readonly(settingsCategoryTarget),
		navigateTo,
		openCategoryOverview,
		openTaskOverview,
		openWorkspaceSettings,
		openCategorySettings,
		openFocusMode,
		restoreNavigationState,
	};
}
