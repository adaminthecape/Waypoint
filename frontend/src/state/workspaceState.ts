import { computed, ref, readonly } from 'vue';
import type { AppConfig, WorkspaceConfig } from '@core/config/app-config.js';
import { getCoreApp } from '@/services/tauriApp.js';
import {
	emptyAppConfig,
	ensureSettingsLoaded,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import { createAsyncRunner } from '@/state/asyncState.js';

export interface NewWorkspaceInput extends WorkspaceConfig {
	id: string;
	select?: boolean;
}

const activeWorkspaceId = ref<string | null>(null);
const runner = createAsyncRunner();

function resolvePreferredWorkspaceId(config: AppConfig | null): string | null {
	if (!config) {
		return null;
	}
	const ids = Object.keys(config.workspaces);
	if (activeWorkspaceId.value && ids.includes(activeWorkspaceId.value)) {
		return activeWorkspaceId.value;
	}
	if (config.selected_workspace && ids.includes(config.selected_workspace)) {
		return config.selected_workspace;
	}
	return ids[0] ?? null;
}

/** Ensures settings are loaded and resolves the active workspace ID. */
export async function initializeWorkspaceSelection(): Promise<string | null> {
	const loaded = await ensureSettingsLoaded();
	const preferred = resolvePreferredWorkspaceId(loaded);
	activeWorkspaceId.value = preferred;
	return preferred;
}

/** Switches the active workspace and persists the selection in app settings. */
export async function selectWorkspace(wid: string): Promise<boolean> {
	const ok = await runner.run(async () => {
		const { settings } = useSettingsState();
		if (settings.value && settings.value.selected_workspace !== wid) {
			const saved = await saveAppSettings({
				...settings.value,
				selected_workspace: wid,
			});
			if (!saved) {
				return false;
			}
		}
		activeWorkspaceId.value = wid;
		return true;
	});
	return ok ?? false;
}

/** Adds a workspace to app settings and optionally selects it. */
export async function addWorkspace(input: NewWorkspaceInput): Promise<boolean> {
	const id = input.id.trim();
	const name = input.name.trim();
	const path = input.path.trim();
	const description = input.description?.trim();

	if (!id || !name || !path) {
		runner.setError('Workspace ID, name, and folder path are required.');
		return false;
	}

	const { settings } = useSettingsState();
	const current = settings.value ?? emptyAppConfig();
	if (current.workspaces[id]) {
		runner.setError(`Workspace "${id}" already exists.`);
		return false;
	}

	const shouldSelect = input.select ?? !activeWorkspaceId.value;
	const updated: AppConfig = {
		...current,
		workspaces: {
			...current.workspaces,
			[id]: {
				name,
				path,
				...(description ? { description } : {}),
			},
		},
		selected_workspace: shouldSelect ? id : current.selected_workspace,
	};

	const ok = await runner.run(async () => {
		const saved = await saveAppSettings(updated);
		if (!saved) {
			return false;
		}
		try {
			const app = await getCoreApp();
			await app.provisionWorkspace(id);
		} catch (err) {
			await saveAppSettings(current).catch(() => {});
			throw err;
		}
		if (shouldSelect) {
			activeWorkspaceId.value = id;
		}
		return true;
	});
	return ok ?? false;
}

/** Updates a workspace's configuration in app settings. */
export async function updateWorkspace(
	wid: string,
	patch: Partial<WorkspaceConfig>,
): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.workspaces[wid]) {
		runner.setError(`Workspace "${wid}" not found.`);
		return false;
	}

	const existing = current.workspaces[wid];
	const name = (patch.name ?? existing.name).trim();
	const path = (patch.path ?? existing.path).trim();
	const rawDescription = patch.description !== undefined ? patch.description : existing.description;
	const description = rawDescription?.trim();

	if (!name || !path) {
		runner.setError('Workspace name and folder path are required.');
		return false;
	}

	const updatedWorkspace: WorkspaceConfig = {
		name,
		path,
		...(description ? { description } : {}),
	};

	return saveAppSettings({
		...current,
		workspaces: {
			...current.workspaces,
			[wid]: updatedWorkspace,
		},
	});
}

/** Removes a workspace from app settings and updates the active selection if needed. */
export async function removeWorkspace(wid: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.workspaces[wid]) {
		return false;
	}

	const { [wid]: _removed, ...remaining } = current.workspaces;
	const nextActive =
		activeWorkspaceId.value === wid ? Object.keys(remaining)[0] ?? null : activeWorkspaceId.value;

	const saved = await saveAppSettings({
		...current,
		workspaces: remaining,
		selected_workspace: nextActive ?? undefined,
	});
	if (saved) {
		activeWorkspaceId.value = nextActive;
	}
	return saved;
}

/** Exposes reactive workspace selection state and management actions. */
export function useWorkspaceState() {
	const { settings } = useSettingsState();
	const activeWorkspace = computed<WorkspaceConfig | null>(() => {
		const id = activeWorkspaceId.value;
		if (!id || !settings.value) {
			return null;
		}
		return settings.value.workspaces[id] ?? null;
	});

	return {
		activeWorkspaceId: readonly(activeWorkspaceId),
		activeWorkspace,
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		initializeWorkspaceSelection,
		selectWorkspace,
		addWorkspace,
		updateWorkspace,
		removeWorkspace,
	};
}
