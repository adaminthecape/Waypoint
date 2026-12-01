import { ref, readonly } from 'vue';

export type ActiveView =
	| 'dashboard'
	| 'category-overview'
	| 'task-overview'
	| 'settings'
	| 'workspace-settings'
	| 'category-settings'
	| 'lan-transfer'
	| 'ai-queue';

export interface CategoryTarget {
	workspaceId: string;
	categoryId: string;
}

export interface TaskTarget {
	workspaceId: string;
	categoryId: string;
	taskId: string;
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

export function openTaskOverview(workspaceId: string, categoryId: string, taskId: string): void {
	activeTaskTarget.value = { workspaceId, categoryId, taskId };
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
	};
}
