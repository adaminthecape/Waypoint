import { computed, reactive, readonly, ref, watch } from 'vue';
import type { CategoryMetadata } from '@core/file-api/CategoryFileApi.js';
import type { InstanceSummary } from '@core/pipeline/instances/types.js';
import { getPipelineService } from '@/services/tauriApp.js';
import { emptyAppConfig, saveAppSettings, useSettingsState } from '@/state/settingsState.js';

const DESKTOP_BREAKPOINT_QUERY = '(min-width: 768px)';

const isOpen = ref(false);
const isDesktopViewport = ref(getInitialDesktopViewport());
const expandedWorkspaceIds = ref<string[]>([]);
const expandedCategoryKeys = ref<string[]>([]);

const workspaceCategories = reactive<Record<string, CategoryMetadata[]>>({});
const loadingWorkspaces = reactive<Record<string, boolean>>({});
const categoryInstances = reactive<Record<string, InstanceSummary[]>>({});
const loadingCategories = reactive<Record<string, boolean>>({});

let listenersInitialized = false;

function getInitialDesktopViewport(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
		return true;
	}
	return window.matchMedia(DESKTOP_BREAKPOINT_QUERY).matches;
}

function ensureSidebarListeners(): void {
	if (listenersInitialized) {
		return;
	}
	listenersInitialized = true;

	if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
		const mql = window.matchMedia(DESKTOP_BREAKPOINT_QUERY);
		isDesktopViewport.value = mql.matches;
		const onChange = (event: MediaQueryListEvent) => {
			isDesktopViewport.value = event.matches;
		};
		mql.addEventListener('change', onChange);
	}

	const { settings } = useSettingsState();
	const persistentMode = computed(
		() => Boolean(settings.value?.persistent_sidebar) && isDesktopViewport.value,
	);

	watch(
		persistentMode,
		(nextPersistent, prevPersistent) => {
			if (nextPersistent && !prevPersistent) {
				isOpen.value = true;
			} else if (!nextPersistent && prevPersistent) {
				isOpen.value = false;
			}
		},
		{ immediate: true },
	);
}

export function categoryKey(workspaceId: string, categoryId: string): string {
	return `${workspaceId}:${categoryId}`;
}

/** Opens the left navigation sidebar. */
export function openSidebar(): void {
	isOpen.value = true;
}

/** Closes the left navigation sidebar. */
export function closeSidebar(): void {
	isOpen.value = false;
}

/** Toggles the left navigation sidebar open/closed. */
export function toggleSidebar(): void {
	isOpen.value = !isOpen.value;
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

/** Persists the top-level persistent_sidebar setting in AppConfig. */
export async function setPersistentSidebar(enabled: boolean): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value ?? emptyAppConfig();
	return saveAppSettings({
		...current,
		persistent_sidebar: enabled,
	});
}

/** Exposes reactive sidebar state and actions. */
export function useSidebarState() {
	ensureSidebarListeners();
	const { settings } = useSettingsState();
	const persistentSidebarSetting = computed(() => Boolean(settings.value?.persistent_sidebar));
	const isPersistentMode = computed(
		() => persistentSidebarSetting.value && isDesktopViewport.value,
	);

	return {
		isOpen: readonly(isOpen),
		isDesktopViewport: readonly(isDesktopViewport),
		persistentSidebarSetting,
		isPersistentMode,
		expandedWorkspaceIds: readonly(expandedWorkspaceIds),
		expandedCategoryKeys: readonly(expandedCategoryKeys),
		workspaceCategories: readonly(workspaceCategories),
		loadingWorkspaces: readonly(loadingWorkspaces),
		categoryInstances: readonly(categoryInstances),
		loadingCategories: readonly(loadingCategories),
		openSidebar,
		closeSidebar,
		toggleSidebar,
		setPersistentSidebar,
		toggleWorkspaceDropdown,
		toggleCategoryDropdown,
		loadWorkspaceCategories,
	};
}
