import { computed, reactive } from 'vue';
import type { CategoryDocuments } from '@core/pipeline/types.js';
import {
	loadAppSettings,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import {
	addWorkspace as addWorkspaceEntry,
	initializeWorkspaceSelection,
	removeWorkspace as removeWorkspaceEntry,
	selectWorkspace as selectWorkspaceEntry,
	updateWorkspace as updateWorkspaceEntry,
	useWorkspaceState,
	type NewWorkspaceInput,
} from '@/state/workspaceState.js';
import {
	addCategory,
	refreshCategories,
	useCategoryState,
} from '@/state/categoryState.js';
import {
	addIntegration,
	refreshIntegrationSecrets,
	refreshModels,
	removeIntegration,
	selectIntegration,
	setIntegrationModel,
	updateIntegration,
	useIntegrationState,
	type IntegrationPayload,
	type NewIntegrationInput,
} from '@/state/integrationState.js';
import { useModelLoadState } from '@/state/modelLoadState.js';

export type { IntegrationPayload, NewIntegrationInput, NewWorkspaceInput };

let inflightInit: Promise<void> | null = null;

/** Loads app settings, selects the preferred workspace, and loads its categories. */
export async function initializeAppState(): Promise<void> {
	if (!inflightInit) {
		inflightInit = (async () => {
			await initializeWorkspaceSelection();
			await refreshCategories();
		})().finally(() => {
			inflightInit = null;
		});
	}
	return inflightInit;
}

/** Adds a workspace and refreshes categories if it becomes active. */
export async function addWorkspace(input: NewWorkspaceInput): Promise<boolean> {
	const ok = await addWorkspaceEntry(input);
	if (ok) {
		await refreshCategories();
	}
	return ok;
}

/** Removes a workspace and refreshes categories for the remaining selection. */
export async function removeWorkspace(wid: string): Promise<boolean> {
	const ok = await removeWorkspaceEntry(wid);
	if (ok) {
		await refreshCategories();
	}
	return ok;
}

/** Switches the active workspace and loads its categories. */
export async function selectWorkspace(wid: string): Promise<void> {
	const ok = await selectWorkspaceEntry(wid);
	if (ok) {
		await refreshCategories();
	}
}

/**
 * Facade composing settings, workspace, and category state for container views.
 */
export function useAppState() {
	const settingsState = useSettingsState();
	const workspaceState = useWorkspaceState();
	const categoryState = useCategoryState();
	const integrationState = useIntegrationState();
	const modelLoadState = useModelLoadState();

	const state = reactive({
		initialized: settingsState.initialized,
		loading: computed(
			() =>
				settingsState.loading.value ||
				workspaceState.loading.value ||
				categoryState.loading.value ||
				integrationState.loading.value,
		),
		error: computed(
			() =>
				settingsState.error.value ??
				workspaceState.error.value ??
				categoryState.error.value ??
				integrationState.error.value ??
				null,
		),
		settings: settingsState.settings,
		activeWorkspaceId: workspaceState.activeWorkspaceId,
		activeWorkspace: workspaceState.activeWorkspace,
		categories: categoryState.categories,
		integrations: integrationState.integrations,
		selectedIntegrationId: integrationState.selectedIntegrationId,
		selectedModel: integrationState.selectedModel,
		availableModels: integrationState.availableModels,
		modelsLoading: integrationState.modelsLoading,
		modelsFallbackReason: integrationState.modelsFallbackReason,
		configuredSecrets: integrationState.configuredSecrets,
		modelLoad: modelLoadState.status,
	});

	return {
		state,
		initializeAppState,
		loadAppSettings,
		saveAppSettings,
		addWorkspace,
		updateWorkspace: updateWorkspaceEntry,
		removeWorkspace,
		selectWorkspace,
		refreshCategories,
		addCategory: (cid: string, documents?: Partial<CategoryDocuments>) =>
			addCategory(cid, documents),
		selectIntegration,
		setIntegrationModel,
		refreshModels,
		addIntegration,
		updateIntegration,
		removeIntegration,
		refreshIntegrationSecrets,
	};
}
