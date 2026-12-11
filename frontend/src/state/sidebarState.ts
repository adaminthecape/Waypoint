import { reactive, readonly, ref } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import { getPipelineService } from '@/services/tauriApp.js';
import {
	closeSidebar,
	openSidebar,
	setPersistentSidebar,
	toggleSidebar,
	useSidebarShellState,
} from '@/state/sidebarShellState.js';

export { openSidebar, closeSidebar, toggleSidebar, setPersistentSidebar };

const expandedWorkspaceIds = ref<string[]>([]);
const expandedCategoryKeys = ref<string[]>([]);

const workspaceCategories = reactive<Record<string, CategoryMetadata[]>>({});
const loadingWorkspaces = reactive<Record<string, boolean>>({});
const categoryInstances = reactive<Record<string, InstanceSummary[]>>({});
const loadingCategories = reactive<Record<string, boolean>>({});

export function categoryKey(workspaceId: string, categoryId: string): string {
	return `${workspaceId}:${categoryId}`;
}

/** Loads categories for a given workspace ID for sidebar display. */
export async function loadWorkspaceCategories(workspaceId: string): Promise<void> {
	if (loadingWorkspaces[workspaceId]) {
		return;
	}
	loadingWorkspaces[workspaceId] = true;
	try {
		const service = await getPipelineService();
		workspaceCategories[workspaceId] = await service.listCategories(workspaceId);
	} catch {
		workspaceCategories[workspaceId] = workspaceCategories[workspaceId] ?? [];
	} finally {
		loadingWorkspaces[workspaceId] = false;
	}
}

/** Loads task instances for a given workspace and category for sidebar display. */
export async function loadCategoryInstances(
	workspaceId: string,
	categoryId: string,
): Promise<void> {
	const key = categoryKey(workspaceId, categoryId);
	if (loadingCategories[key]) {
		return;
	}
	loadingCategories[key] = true;
	try {
		const service = await getPipelineService();
		categoryInstances[key] = await service.listInstances({ workspaceId, category: categoryId });
	} catch {
		categoryInstances[key] = categoryInstances[key] ?? [];
	} finally {
		loadingCategories[key] = false;
	}
}

/** Toggles expansion of a workspace dropdown and loads its categories when opened. */
export async function toggleWorkspaceDropdown(workspaceId: string): Promise<void> {
	if (expandedWorkspaceIds.value.includes(workspaceId)) {
		expandedWorkspaceIds.value = expandedWorkspaceIds.value.filter((id) => id !== workspaceId);
		return;
	}
	expandedWorkspaceIds.value = [...expandedWorkspaceIds.value, workspaceId];
	await loadWorkspaceCategories(workspaceId);
}

/** Toggles expansion of a category dropdown and loads its instances when opened. */
export async function toggleCategoryDropdown(
	workspaceId: string,
	categoryId: string,
): Promise<void> {
	const key = categoryKey(workspaceId, categoryId);
	if (expandedCategoryKeys.value.includes(key)) {
		expandedCategoryKeys.value = expandedCategoryKeys.value.filter((k) => k !== key);
		return;
	}
	expandedCategoryKeys.value = [...expandedCategoryKeys.value, key];
	await loadCategoryInstances(workspaceId, categoryId);
}

/** Exposes reactive sidebar shell state alongside workspace tree state. */
export function useSidebarState() {
	const shell = useSidebarShellState();

	return {
		...shell,
		expandedWorkspaceIds: readonly(expandedWorkspaceIds),
		expandedCategoryKeys: readonly(expandedCategoryKeys),
		workspaceCategories: readonly(workspaceCategories),
		loadingWorkspaces: readonly(loadingWorkspaces),
		categoryInstances: readonly(categoryInstances),
		loadingCategories: readonly(loadingCategories),
		toggleWorkspaceDropdown,
		toggleCategoryDropdown,
		loadWorkspaceCategories,
	};
}
